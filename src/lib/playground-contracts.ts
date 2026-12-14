import { z } from "zod";
import type { CodeDiagnostic } from "./diagnostics";

export const submissionSchema = z.object({ code: z.string().min(1).max(30000), stdin: z.string().max(10000).default("") }).strict();
export interface ExecutionResult {
  status: "success" | "compilation-error" | "runtime-error" | "execution-error";
  compilationOutput: string;
  runtimeOutput: string;
  diagnostics: CodeDiagnostic[];
  cpuTime: string | null;
  memory: string | null;
  message: string | null;
}
export const algorithmSchema = z.object({
  title: z.string().min(1), summary: z.string().min(1),
  steps: z.array(z.object({ explanation: z.string().min(1) }).strict()).min(1).max(30),
  timeComplexity: z.string().nullable(), spaceComplexity: z.string().nullable(),
  limitations: z.string().nullable(),
}).strict();
export type AlgorithmBreakdown = z.infer<typeof algorithmSchema>;
export const guidanceSchema = z.object({ items: z.array(z.object({
  diagnosticIndex: z.number().int().nonnegative(), explanation: z.string().min(1), cause: z.string().min(1), correction: z.string().min(1),
}).strict()) }).strict();
export type DiagnosticGuidance = z.infer<typeof guidanceSchema>["items"][number];

export function validateGuidance(value: unknown, count: number): DiagnosticGuidance[] {
  const items = guidanceSchema.parse(value).items;
  if (items.length !== count || new Set(items.map((x) => x.diagnosticIndex)).size !== count || items.some((x) => x.diagnosticIndex >= count)) throw new Error("Invalid diagnostic references");
  return items;
}