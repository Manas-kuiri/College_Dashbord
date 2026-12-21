import { ApiError } from "./security";

export async function boundedForm(request: Request) {
  const reader = request.body?.getReader();
  if (!reader) throw new ApiError("Choose a file to upload.");
  const chunks: Uint8Array[] = [];
  let length = 0;
  while (true) {
    const r = await reader.read();
    if (r.done) break;
    length += r.value.length;
    if (length > 6 * 1024 * 1024) {
      await reader.cancel();
      throw new ApiError(
        "The upload is too large. Photos/signatures: 2 MB; documents: 5 MB.",
        413,
      );
    }
    chunks.push(r.value);
  }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const c of chunks) {
    bytes.set(c, offset);
    offset += c.length;
  }
  return new Response(bytes, {
    headers: { "Content-Type": request.headers.get("content-type") || "" },
  }).formData();
}
export function detectFileMime(bytes: Uint8Array) {
  if (
    bytes.length > 8 &&
    [137, 80, 78, 71, 13, 10, 26, 10].every((b, i) => bytes[i] === b)
  )
    return "image/png";
  if (
    bytes.length > 3 &&
    bytes[0] === 255 &&
    bytes[1] === 216 &&
    bytes[2] === 255
  )
    return "image/jpeg";
  const head = new TextDecoder().decode(bytes.slice(0, 12));
  if (head.startsWith("RIFF") && head.slice(8) === "WEBP") return "image/webp";
  if (head.startsWith("%PDF-")) return "application/pdf";
  throw new ApiError("Use a JPEG, PNG, WebP image or a PDF document.");
}
