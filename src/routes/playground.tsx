import { createFileRoute } from "@tanstack/react-router";
import { Copy, Loader2, Play, RotateCcw, Terminal, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { CodeEditor } from "@/components/codecraft/CodeEditor";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { ExecutionResult } from "@/lib/playground-contracts";
import { useActiveTimeTracker } from "@/lib/progress";
import { DEFAULT_CODE, useStore } from "@/lib/store";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/playground")({
  head: () => ({
    meta: [
      { title: "Coding Playground — CodeCraft" },
      { name: "description", content: "Write and run Java snippets in a full-screen editor with instant console output." },
      { property: "og:title", content: "Coding Playground — CodeCraft" },
      { property: "og:description", content: "A focused Java editor with syntax highlighting and a live console." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Playground,
});

const templates: Record<string, string> = {
  hello: DEFAULT_CODE,
  variables: `public class Main {
    public static void main(String[] args) {
        int apples = 12;
        int friends = 4;
        double each = 12.0 / 4;
        System.out.println("Apples: " + apples);
        System.out.println("Each friend gets " + each);
    }
}`,
  strings: `public class Main {
    public static void main(String[] args) {
        String language = "Java";
        String shout = language.toUpperCase();
        System.out.println(shout + " has " + language.length() + " letters");
    }
}`,
};

function Playground() {
  const code = useStore((s) => s.playgroundCode);
  const setCode = useStore((s) => s.setPlaygroundCode);
  const fontSize = useStore((s) => s.settings.editorFontSize);
  useActiveTimeTracker();
  const [result, setResult] = useState<{ source: string; data: ExecutionResult } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [stdin, setStdin] = useState("");
  const [running, setRunning] = useState(false);

  const run = async () => {
    setRunning(true);
    setError(null);
    setResult(null);
    const source = code;
    try {
      const response = await fetch("/api/java", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code: source, stdin }) });
      if (!response.ok) {
        const text = await response.text();
        try { const body = JSON.parse(text); setError(typeof body.message === "string" ? body.message : "Java execution is unavailable."); }
        catch { setError(text || "Java execution is unavailable."); }
        return;
      }
      const data: ExecutionResult = await response.json();
      setResult({ source, data });
    } catch { setError("Unable to reach Java execution. Your code is unchanged."); }
    finally { setRunning(false); }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
      <section className="flex min-h-[420px] flex-1 flex-col border-b border-border lg:border-b-0 lg:border-r">
        <div className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-3 sm:px-6">
          <span className="rounded-chip bg-secondary px-2.5 py-1 font-mono text-xs text-muted-foreground">Main.java</span>
          <Select onValueChange={(v) => setCode(templates[v] ?? DEFAULT_CODE)}>
            <SelectTrigger className="h-8 w-40 rounded-btn border-border bg-card text-xs" aria-label="Load a template">
              <SelectValue placeholder="Templates" />
            </SelectTrigger>
            <SelectContent className="rounded-card border-border bg-popover">
              <SelectItem value="hello">Hello World</SelectItem>
              <SelectItem value="variables">Variables</SelectItem>
              <SelectItem value="strings">Strings</SelectItem>
            </SelectContent>
          </Select>
          <div className="ml-auto flex gap-1.5">
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Copy code"
              onClick={() => {
                void navigator.clipboard.writeText(code);
                toast("Code copied");
              }}
            >
              <Copy />
            </Button>
            <Button variant="ghost" size="icon-sm" aria-label="Reset code" onClick={() => setCode(DEFAULT_CODE)}>
              <RotateCcw />
            </Button>
            <Button size="sm" onClick={run} disabled={running}>
              {running ? <Loader2 className="animate-spin" /> : <Play fill="currentColor" />} Run
            </Button>
          </div>
        </div>
        <div className="min-h-0 flex-1 bg-canvas">
          <CodeEditor value={code} onChange={setCode} fontSize={fontSize} diagnostics={result?.source === code ? result.data.diagnostics : []} />
        </div>
      </section>

      <section className="flex min-h-[260px] flex-col lg:w-[38%] lg:max-w-[520px]">
        <div className="flex items-center gap-2 border-b border-border px-4 py-3 sm:px-6">
          <Terminal className="size-4 text-primary" />
          <span className="text-sm font-semibold">Console</span>
          {result && (
            <span className={cn("ml-2 text-xs", result.data.status === "success" ? "text-success" : "text-destructive")}>
              {result.data.status === "success" ? "Execution finished" : result.data.status === "compilation-error" ? "Compilation failed" : result.data.status === "runtime-error" ? "Runtime exception" : "Execution failed"}
            </span>
          )}
          <Button variant="ghost" size="icon-sm" className="ml-auto" aria-label="Clear console" onClick={() => setResult(null)}>
            <Trash2 />
          </Button>
        </div>
        <div className="flex-1 overflow-auto bg-canvas p-4 font-mono text-[13px] leading-relaxed sm:p-6" aria-live="polite">
          {!result && !running && !error && <p className="text-subtle">Press Run to execute Main.java. Output appears here.</p>}
          {error && <p role="alert" className="text-destructive">{error}</p>}
          {running && <p className="text-subtle">Compiling and executing with JDoodle…</p>}
          {result && !running && (
            <>
              {result.source !== code && <p className="mb-2 text-warning">Results are for the previous submission. Run again after editing.</p>}
              {result.data.compilationOutput.trim() && <><p className="text-subtle">Compilation output</p><pre className="whitespace-pre-wrap text-destructive">{result.data.compilationOutput}</pre></>}
              {result.data.runtimeOutput && <><p className="text-subtle">Runtime output (combined stdout / stderr)</p><pre className="whitespace-pre-wrap">{result.data.runtimeOutput}</pre></>}
              {result.data.message && <p className="text-destructive">{result.data.message}</p>}
              {result.data.status === "success" && !result.data.runtimeOutput.trim() && <p className="text-subtle">(no output)</p>}
              {result.data.diagnostics.map((d, i) => <p key={i} className="mt-3 text-destructive">{d.errorType} · {d.line === null ? "Source location unavailable" : `Line ${d.line}${d.column ? `, column ${d.column}` : ""}`}</p>)}
            </>
          )}
        </div>
        <p className="border-t border-border px-4 py-2.5 text-[11px] text-subtle sm:px-6">
          JDoodle · Java 21. Output may combine standard output and standard error.
        </p>
        <label className="border-t border-border px-4 py-3 text-xs text-muted-foreground">Standard input (optional)
          <textarea aria-label="Standard input" value={stdin} onChange={(e) => setStdin(e.target.value)} maxLength={10000} className="mt-2 w-full rounded-btn border border-border bg-canvas p-2 font-mono text-foreground" rows={3} placeholder="Input for Scanner / System.in" />
        </label>
      </section>
    </div>
  );
}
