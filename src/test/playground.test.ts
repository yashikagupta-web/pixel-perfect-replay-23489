import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { parseCompilerDiagnostics, parseRuntimeDiagnostics } from "@/lib/diagnostics";
import { algorithmSchema, submissionSchema, validateGuidance } from "@/lib/playground-contracts";
import { executeJava } from "@/lib/jdoodle.server";
import { readSubmission } from "@/lib/playground-request.server";

// These fixture responses were captured from live JDoodle and Lovable AI calls.
const fixtures = z.record(z.object({ source: z.string(), result: z.object({
  status: z.string(), compilationOutput: z.string(), runtimeOutput: z.string(),
}) })).parse(JSON.parse(readFileSync(new URL("./fixtures/jdoodle-real.json", import.meta.url), "utf8")));
function sample(name: string) { const value = fixtures[name]; if (!value) throw new Error(`Missing real fixture ${name}`); return value; }
function compiled(name: string) { const f = sample(name); return parseCompilerDiagnostics(f.result.compilationOutput, f.source); }
function runtime(name: string) { const f = sample(name); return parseRuntimeDiagnostics(f.result.runtimeOutput, f.source); }

describe("Evidence-based compiler diagnostics", () => {
  it("preserves blank lines and detects the compiler's exact semicolon location", () => {
    expect(compiled("syntax")[0]).toMatchObject({ errorType: "Syntax error", line: 4, column: 30 });
  });
  it("retains symbol detail and its location", () => {
    expect(compiled("symbol")[0]).toMatchObject({ errorType: "Symbol resolution error", line: 3, column: 22 });
    expect(compiled("symbol")[0]?.rawMessage).toContain("variable missing");
  });
  it("identifies type mismatch separately from syntax", () => {
    expect(compiled("types")[0]).toMatchObject({ errorType: "Type error", line: 3, column: 15 });
  });
  it("maps tabs and comments back to Monaco character coordinates", () => {
    expect(compiled("tabs")[0]).toMatchObject({ line: 5, column: 29 });
  });
  it("retains multiple independent diagnostics", () => {
    expect(compiled("multiple").map((d) => d.line)).toEqual([3, 4]);
  });
  it("never clamps an invalid compiler line into the submitted source", () => {
    const f = sample("syntax");
    expect(parseCompilerDiagnostics(f.result.compilationOutput.replace("Main.java:4:", "Main.java:999:"), f.source)[0]).toMatchObject({ line: null, column: null });
  });
  it("never maps another file's compiler location into Main.java", () => {
    const f = sample("syntax");
    expect(parseCompilerDiagnostics(f.result.compilationOutput.replace("Main.java:", "Helper.java:"), f.source)[0]).toMatchObject({ file: "Helper.java", line: null, column: null });
  });
  it("leaves the column unavailable when the caret is absent", () => {
    const f = sample("syntax");
    expect(parseCompilerDiagnostics(f.result.compilationOutput.replace(/^\s*\^\s*$/m, ""), f.source)[0]?.column).toBeNull();
  });
  it("does not detect preview limitations as actual compiler errors", () => {
    expect(parseCompilerDiagnostics("Unsupported expression in preview runner: foo", sample("syntax").source)).toEqual([]);
  });
  it("does not report working multiline statements or loops as syntax errors", () => {
    expect(sample("multiline").result.status).toBe("success");
    expect(compiled("multiline")).toEqual([]);
  });
});

describe("Evidence-based runtime diagnostics", () => {
  it("detects ArithmeticException at the exact submitted line, without an invented column", () => {
    expect(runtime("runtime")[0]).toMatchObject({ errorType: "java.lang.ArithmeticException", line: 5, column: null });
  });
  it("detects null dereference at the source frame", () => {
    expect(runtime("null")[0]).toMatchObject({ errorType: "java.lang.NullPointerException", line: 4, column: null });
  });
  it("detects out-of-bounds access separately", () => {
    expect(runtime("bounds")[0]).toMatchObject({ errorType: "java.lang.ArrayIndexOutOfBoundsException", line: 4 });
  });
  it("does not borrow a library frame's line number", () => {
    const f = sample("runtime");
    expect(parseRuntimeDiagnostics(f.result.runtimeOutput.replace("Main.java:5", "Integer.java:5"), f.source)[0]?.line).toBeNull();
  });
});

describe("Structured tutoring and submission guards", () => {
  it("validates a real streamed algorithm and nullable uncertainty fields", () => {
    const events = z.array(z.object({ type: z.string(), data: z.unknown().optional() })).parse(JSON.parse(readFileSync(new URL("./fixtures/algorithm-real.json", import.meta.url), "utf8")));
    const data = algorithmSchema.parse(events.find((e) => e.type === "result")?.data);
    expect(data.steps.length).toBeGreaterThan(1);
    expect(algorithmSchema.parse({ ...data, timeComplexity: null, spaceComplexity: null }).timeComplexity).toBeNull();
    expect(algorithmSchema.safeParse({ ...data, steps: [] }).success).toBe(false);
  });
  it("validates real error guidance without allowing fabricated diagnostic references", () => {
    const events = z.array(z.object({ type: z.string(), data: z.unknown().optional() })).parse(JSON.parse(readFileSync(new URL("./fixtures/guidance-real.json", import.meta.url), "utf8")));
    const items = validateGuidance({ items: events.find((e) => e.type === "result")?.data }, 1);
    expect(items[0]?.diagnosticIndex).toBe(0);
    expect(() => validateGuidance({ items: items.map((i) => ({ ...i, diagnosticIndex: 99 })) }, 1)).toThrow();
    expect(() => validateGuidance({ items: [...items, ...items] }, 2)).toThrow();
  });
  it("bounds code and input without silently rewriting source", () => {
    const code = sample("tabs").source;
    expect(submissionSchema.parse({ code }).code).toBe(code);
    expect(submissionSchema.safeParse({ code: "x".repeat(30001) }).success).toBe(false);
    expect(submissionSchema.safeParse({ code, stdin: "x".repeat(10001) }).success).toBe(false);
  });
  it("refuses cross-origin service requests", async () => {
    await expect(readSubmission(new Request("https://codecraft.test/api/java", { method: "POST", headers: { Origin: "https://other.test", "Content-Type": "application/json" }, body: JSON.stringify({ code: sample("correct").source }) }))).rejects.toMatchObject({ status: 403 });
  });
  it("refuses oversized bodies even without a declared content length", async () => {
    await expect(readSubmission(new Request("https://codecraft.test/api/java", { method: "POST", headers: { Origin: "https://codecraft.test", "Content-Type": "application/json" }, body: "x".repeat(150001) }))).rejects.toMatchObject({ status: 413 });
  });
  it("reports missing credentials without running the preview or inventing results", async () => {
    const id = process.env["JDOODLE_CLIENT_ID"];
    const secret = process.env["JDOODLE_CLIENT_SECRET"];
    delete process.env["JDOODLE_CLIENT_ID"]; delete process.env["JDOODLE_CLIENT_SECRET"];
    try { await expect(executeJava(sample("correct").source, "")).rejects.toMatchObject({ status: 503 }); }
    finally { if (id !== undefined) process.env["JDOODLE_CLIENT_ID"] = id; if (secret !== undefined) process.env["JDOODLE_CLIENT_SECRET"] = secret; }
  });
});
