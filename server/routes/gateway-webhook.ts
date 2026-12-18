import { gatewayWebhook } from "../work/gateway";
import { failure } from "../security";
export async function POST(request: Request) {
  try {
    return Response.json(await gatewayWebhook(request));
  } catch (e) {
    return failure(e);
  }
}
