import { z } from "zod";

const eventSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("progress"), characters: z.number() }),
  z.object({ type: z.literal("result"), data: z.unknown() }),
  z.object({ type: z.literal("error"), message: z.string() }),
]);

export async function requestTutor(input: unknown, onProgress: (characters: number) => void): Promise<unknown> {
  const response = await fetch("/api/tutor", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input) });
  if (!response.ok) {
    const text = await response.text();
    let message = "The AI tutor is unavailable.";
    try { const data: unknown = JSON.parse(text); const error = z.object({ message: z.string() }).safeParse(data); if (error.success) message = error.data.message; }
    catch { if (text && text.length < 300 && !text.includes("<")) message = text; }
    throw new Error(message);
  }
  const reader = response.body?.getReader();
  if (!reader) throw new Error("The AI tutor returned an empty response.");
  const decoder = new TextDecoder();
  let buffer = "";
  let result: unknown;
  let completed = false;
  let failure: string | null = null;
  const consume = (line: string) => {
    if (!line.trim()) return;
    const event = eventSchema.parse(JSON.parse(line));
    if (event.type === "progress") onProgress(event.characters);
    if (event.type === "result") { result = event.data; completed = true; }
    if (event.type === "error") failure = event.message;
  };
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let index: number;
    while ((index = buffer.indexOf("\n")) !== -1) { consume(buffer.slice(0, index)); buffer = buffer.slice(index + 1); }
  }
  buffer += decoder.decode();
  consume(buffer);
  if (failure) throw new Error(failure);
  if (!completed) throw new Error("The AI response ended before completion. No automatic retry was made.");
  return result;
}