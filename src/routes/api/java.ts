import { createFileRoute } from "@tanstack/react-router";
import { executeJava } from "@/lib/jdoodle.server";
import { readSubmission, safeFailure } from "@/lib/playground-request.server";

export const Route = createFileRoute("/api/java")({
  server: { handlers: { POST: async ({ request }) => {
    try {
      const { code, stdin } = await readSubmission(request);
      return Response.json(await executeJava(code, stdin), { headers: { "Cache-Control": "no-store" } });
    } catch (error) { return safeFailure(error); }
  } } },
});