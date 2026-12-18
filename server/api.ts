import { database, transaction } from "@/db";
import { ApiError, failure } from "./security";
import * as auth from "./routes/auth";
import * as security from "./routes/security";
import * as staff from "./routes/staff";
import * as staffFiles from "./routes/staff-files";
import * as accounts from "./routes/accounts";
import * as school from "./routes/school";
import * as college from "./routes/college";
import * as studentFiles from "./routes/student-files";
import * as staffAttendance from "./routes/staff-attendance";
import * as staffAttendanceReport from "./routes/staff-attendance-report";
import * as work from "./routes/work";
import * as documents from "./routes/documents";
import * as gatewayWebhook from "./routes/gateway-webhook";
import * as publicCampus from "./routes/public-campus";

type Handler = (request: Request) => Promise<Response>;
const routes: Record<string, Partial<Record<string, Handler>>> = {
  "/api/work": work,
  "/api/document-pdf": documents,
  "/api/document-verify": documents,
  "/api/gateway-webhook": gatewayWebhook,
  "/api/public-campus": publicCampus,
  "/api/auth": auth,
  "/api/security": security,
  "/api/staff": staff,
  "/api/staff-files": staffFiles,
  "/api/accounts": accounts,
  "/api/school": school,
  "/api/college": college,
  "/api/student-files": studentFiles,
  "/api/staff-attendance": staffAttendance,
  "/api/staff-attendance/report": staffAttendanceReport,
};
class RollbackResponse extends Error {
  constructor(public response: Response) {
    super("Request validation failed; transaction rolled back");
  }
}
function validateJSON(value: unknown, depth = 0): void {
  if (depth > 20)
    throw new ApiError("The submitted data is too deeply nested.");
  if (!value || typeof value !== "object") return;
  for (const [key, child] of Object.entries(value)) {
    if (
      key.startsWith("$") ||
      key.includes(".") ||
      ["__proto__", "constructor", "prototype"].includes(key)
    )
      throw new ApiError("Invalid field name.");
    validateJSON(child, depth + 1);
  }
}
/** Shared Web Request API entry point. Also used by isolated integration tests. */
export async function dispatchRequest(request: Request): Promise<Response> {
  try {
    const path = new URL(request.url).pathname;
    const handler = routes[path]?.[request.method];
    if (!handler) throw new ApiError("API route or method not found.", 404);
    const mutating = !["GET", "HEAD"].includes(request.method);
    let body: Record<string, unknown> | undefined;
    if (
      mutating &&
      request.headers.get("content-type")?.includes("application/json")
    ) {
      try {
        body = await request.clone().json();
      } catch {
        throw new ApiError("Send valid JSON.");
      }
      if (!body || typeof body !== "object" || Array.isArray(body))
        throw new ApiError("Send a JSON object.");
      validateJSON(body);
    }
    const execute = async () => {
      if (mutating) {
        const maintenance = await database().first("system", {
          key: "backup-maintenance",
        });
        if (maintenance?.expires_at > Date.now())
          throw new ApiError(
            "A college backup is in progress. Please retry in a few minutes; no changes were saved.",
            503,
          );
      }
      const response = await handler(request.clone());
      // Failed logins retain their rate-limit counter. Other errors roll back.
      if (
        mutating &&
        response.status >= 400 &&
        !(
          ["/api/auth", "/api/security"].includes(path) &&
          response.status === 401
        )
      )
        throw new RollbackResponse(response);
      return response;
    };
    return mutating ? await transaction(execute) : await execute();
  } catch (error) {
    if (error instanceof RollbackResponse) return error.response;
    // The transaction driver has exhausted any transient-error retries here.
    return failure(error, false);
  }
}
