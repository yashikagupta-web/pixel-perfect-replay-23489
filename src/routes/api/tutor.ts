import { createFileRoute } from "@tanstack/react-router";
import { readPlaygroundJson, safeFailure } from "@/lib/playground-request.server";
import { streamTutor, tutorInputSchema } from "@/lib/tutor.server";

export const Route = createFileRoute("/api/tutor")({ server: { handlers: { POST: async ({ request }) => {
  try {
    const input = tutorInputSchema.safeParse(await readPlaygroundJson(request));
    if (!input.success) return Response.json({ message: "Enter Java code and valid diagnostic evidence within the submission limits." }, { status: 400 });
    return streamTutor(input.data);
  } catch (error) { return safeFailure(error); }
} } } });