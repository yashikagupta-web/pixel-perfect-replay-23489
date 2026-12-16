import { z } from "zod";
import { parseCompilerDiagnostics, parseRuntimeDiagnostics } from "./diagnostics";
import type { ExecutionResult } from "./playground-contracts";

const providerSchema = z.object({
  output: z.string(), statusCode: z.number(),
  cpuTime: z.union([z.string(), z.number()]).nullable().optional(), memory: z.union([z.string(), z.number()]).nullable().optional(),
  compilationStatus: z.number().nullable().optional(), isCompiled: z.boolean().nullable().optional(), isExecutionSuccess: z.boolean().nullable().optional(),
  error: z.string().nullable().optional(),
});

export async function executeJava(code: string, stdin: string): Promise<ExecutionResult> {
  const clientId = process.env["JDOODLE_CLIENT_ID"];
  const clientSecret = process.env["JDOODLE_CLIENT_SECRET"];
  if (!clientId || !clientSecret) throw Response.json({ message: "Java execution is unavailable. Configure JDOODLE_CLIENT_ID and JDOODLE_CLIENT_SECRET in Project Settings → Secrets." }, { status: 503 });
  const call = async (compileOnly: boolean) => {
    let response: Response;
    try {
      response = await fetch("https://api.jdoodle.com/v1/execute", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clientId, clientSecret, script: code, stdin, language: "java", versionIndex: "5", compileOnly }),
        signal: AbortSignal.timeout(45000),
      });
    } catch { throw Response.json({ message: "JDoodle did not respond. Execution may have started; no automatic retry was made." }, { status: 504 }); }
    if (!response.ok) throw Response.json({ message: response.status === 401 || response.status === 403 ? "JDoodle rejected the configured credentials." : response.status === 429 ? "JDoodle usage limit reached. Check your JDoodle account." : "JDoodle could not process this execution." }, { status: 502 });
    const value = providerSchema.safeParse(await response.json());
    if (!value.success) throw Response.json({ message: "JDoodle returned an unexpected response. No execution result was inferred." }, { status: 502 });
    if (value.data.statusCode !== 200) throw Response.json({ message: value.data.statusCode === 429 ? "JDoodle usage limit reached. Check your JDoodle account." : value.data.statusCode === 401 ? "JDoodle rejected the configured credentials." : "JDoodle reported an execution service failure." }, { status: 502 });
    return value.data;
  };
  // A separate compile-only call gives reliable stage evidence. HTTP 200 alone is NOT Java success.
  const compilation = await call(true);
  const compilerDiagnostics = parseCompilerDiagnostics(compilation.output, code);
  const compiled = compilation.compilationStatus === 0 || compilation.isCompiled === true;
  if (compilation.compilationStatus === 1 || compilation.isCompiled === false || compilerDiagnostics.length) {
    return { status: "compilation-error", compilationOutput: compilation.output, runtimeOutput: "", diagnostics: compilerDiagnostics, cpuTime: null, memory: null, message: null };
  }
  if (!compiled) throw Response.json({ message: "JDoodle did not confirm compilation. The program was not run." }, { status: 502 });
  const execution = await call(false);
  const success = execution.isExecutionSuccess;
  const diagnostics = success === true ? [] : parseRuntimeDiagnostics(execution.output, code);
  const timeout = success !== true && /(?:execution|program)\s+(?:timed out|time limit exceeded)|CPU time limit exceeded/i.test(execution.output);
  const status = diagnostics.length ? "runtime-error" : success === false || execution.error || timeout ? "execution-error" : success === true ? "success" : "execution-error";
  return { status, compilationOutput: compilation.output, runtimeOutput: execution.output, diagnostics,
    cpuTime: execution.cpuTime == null ? null : String(execution.cpuTime), memory: execution.memory == null ? null : String(execution.memory),
    message: status === "execution-error" ? "JDoodle did not confirm successful execution. Review the raw output below; no error location was inferred." : null };
}