import { submissionSchema } from "./playground-contracts";

/** Same-origin, JSON-only app endpoints. No keys, model selection or URLs from callers. */
export async function readPlaygroundJson(request: Request): Promise<unknown> {
  const origin = request.headers.get("origin");
  if (!origin || origin !== new URL(request.url).origin || request.headers.get("sec-fetch-site") === "cross-site") {
    throw new Response("Only same-origin playground requests are allowed.", { status: 403 });
  }
  if (!request.headers.get("content-type")?.startsWith("application/json")) throw new Response("JSON required", { status: 415 });
  if (Number(request.headers.get("content-length") ?? 0) > 150000) throw new Response("Submission too large", { status: 413 });
  // Bound the body even when Content-Length is absent or false.
  const reader = request.body?.getReader();
  if (!reader) throw new Response("Submission required", { status: 400 });
  let length = 0;
  const decoder = new TextDecoder();
  let text = "";
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > 150000) { await reader.cancel(); throw new Response("Submission too large", { status: 413 }); }
    text += decoder.decode(value, { stream: true });
  }
  text += decoder.decode();
  try { return JSON.parse(text); }
  catch { throw new Response("Invalid JSON submission.", { status: 400 }); }
}

export async function readSubmission(request: Request) {
  const parsed = submissionSchema.safeParse(await readPlaygroundJson(request));
  if (!parsed.success) throw new Response("Enter Java code (up to 30,000 characters) and input (up to 10,000 characters).", { status: 400 });
  return parsed.data;
}

export function safeFailure(error: unknown): Response {
  return error instanceof Response ? error : Response.json({ message: "The service could not complete this request. Your code is unchanged." }, { status: 502 });
}