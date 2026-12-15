import { createFileRoute } from "@tanstack/react-router";
import { Copy, Loader2, Play, RotateCcw, Sparkles, Terminal, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { CodeEditor } from "@/components/codecraft/CodeEditor";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { algorithmSchema, validateGuidance, type AlgorithmBreakdown, type DiagnosticGuidance, type ExecutionResult } from "@/lib/playground-contracts";
import { useActiveTimeTracker } from "@/lib/progress";
import { DEFAULT_CODE, useStore } from "@/lib/store";
import { requestTutor } from "@/lib/tutor-stream";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/playground")({
  validateSearch: (search: Record<string, unknown>): { tab?: string } => typeof search["tab"] === "string" ? { tab: search["tab"] } : {},
  head: () => ({ meta: [
    { title: "Coding Playground — CodeCraft" },
    { name: "description", content: "Run real Java code, inspect compiler and runtime diagnostics, and understand your algorithm with CodeCraft." },
    { property: "og:title", content: "Coding Playground — CodeCraft" },
    { property: "og:description", content: "A focused Java editor with real execution and beginner-friendly AI explanations." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" },
  ] }),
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
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const requestedTab = search.tab ?? "console";
  const tab = ["console", "algorithm", "diagnostics"].includes(requestedTab) ? requestedTab : "console";
  const changeTab = (tab: string) => { void navigate({ search: (prev) => ({ ...prev, tab }), replace: true }); };
  const [result, setResult] = useState<{ source: string; input: string; data: ExecutionResult } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [stdin, setStdin] = useState("");
  const [running, setRunning] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [explaining, setExplaining] = useState(false);
  const [algorithm, setAlgorithm] = useState<{ source: string; data: AlgorithmBreakdown } | null>(null);
  const [algorithmError, setAlgorithmError] = useState<string | null>(null);
  const [guidance, setGuidance] = useState<DiagnosticGuidance[]>([]);
  const [guidanceError, setGuidanceError] = useState<string | null>(null);
  const [algorithmProgress, setAlgorithmProgress] = useState(0);
  const [guidanceProgress, setGuidanceProgress] = useState(0);
  const busy = running || generating || explaining;
  const stale = result !== null && (result.source !== code || result.input !== stdin);

  const generate = async (source: string) => {
    setGenerating(true); setAlgorithmError(null); setAlgorithmProgress(0); setAlgorithm(null);
    try { setAlgorithm({ source, data: algorithmSchema.parse(await requestTutor({ task: "algorithm", code: source }, setAlgorithmProgress)) }); }
    catch (e) { setAlgorithmError(e instanceof Error ? e.message : "Algorithm generation is unavailable."); }
    finally { setGenerating(false); }
  };
  const explain = async (source: string, data: ExecutionResult) => {
    setExplaining(true); setGuidanceError(null); setGuidanceProgress(0); setGuidance([]);
    try {
      const items = await requestTutor({ task: "diagnostics", code: source,
        stage: data.status === "compilation-error" ? "compilation" : "runtime",
        rawOutput: data.status === "compilation-error" ? data.compilationOutput : data.runtimeOutput,
      }, setGuidanceProgress);
      setGuidance(validateGuidance({ items }, Math.min(data.diagnostics.length, 20)));
    } catch (e) { setGuidanceError(e instanceof Error ? e.message : "Error explanations are unavailable."); }
    finally { setExplaining(false); }
  };
  const run = async () => {
    setRunning(true); setError(null); setResult(null); setGuidance([]); setGuidanceError(null); setAlgorithm(null); setAlgorithmError(null);
    changeTab("console");
    const source = code;
    const input = stdin;
    try {
      const response = await fetch("/api/java", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code: source, stdin: input }) });
      if (!response.ok) {
        const text = await response.text();
        try { const body = JSON.parse(text); setError(typeof body.message === "string" ? body.message : "Java execution is unavailable."); }
        catch { setError(text && text.length < 300 && !text.includes("<") ? text : "Java execution is unavailable."); }
        return;
      }
      const data: ExecutionResult = await response.json();
      setResult({ source, input, data });
      setRunning(false);
      if (data.diagnostics.length) await explain(source, data);
      await generate(source);
    } catch { setError("Unable to reach Java execution. Your code is unchanged."); }
    finally { setRunning(false); }
  };
  const clear = () => { setResult(null); setError(null); setGuidance([]); setGuidanceError(null); };

  return (
    <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
      <section className="flex min-h-[480px] min-w-0 flex-1 flex-col border-b border-border lg:border-b-0 lg:border-r">
        <div className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-3 sm:px-6">
          <span className="rounded-chip bg-secondary px-2.5 py-1 font-mono text-xs text-muted-foreground">Main.java</span>
          <Select onValueChange={(v) => setCode(templates[v] ?? DEFAULT_CODE)}>
            <SelectTrigger className="h-8 w-36 rounded-btn border-border bg-card text-xs" aria-label="Load a template"><SelectValue placeholder="Templates" /></SelectTrigger>
            <SelectContent className="rounded-card border-border bg-popover">
              <SelectItem value="hello">Hello World</SelectItem><SelectItem value="variables">Variables</SelectItem><SelectItem value="strings">Strings</SelectItem>
            </SelectContent>
          </Select>
          <div className="ml-auto flex gap-1.5">
            <Button variant="ghost" size="icon-sm" aria-label="Copy code" onClick={() => { void navigator.clipboard.writeText(code).then(() => toast("Code copied")).catch(() => toast.error("Could not copy code")); }}><Copy /></Button>
            <Button variant="ghost" size="icon-sm" aria-label="Reset code" onClick={() => setCode(DEFAULT_CODE)}><RotateCcw /></Button>
            <Button size="sm" onClick={run} disabled={busy || !code.trim()}>{running ? <Loader2 className="animate-spin" /> : <Play fill="currentColor" />} Run</Button>
          </div>
        </div>
        <div className="min-h-[380px] min-w-0 flex-1 bg-canvas">
          <CodeEditor value={code} onChange={setCode} fontSize={fontSize} diagnostics={result?.source === code ? result.data.diagnostics : []} />
        </div>
        <label className="border-t border-border px-4 py-3 text-xs text-muted-foreground">Standard input (optional)
          <textarea aria-label="Standard input" value={stdin} onChange={(e) => setStdin(e.target.value)} maxLength={10000} className="mt-2 w-full rounded-btn border border-border bg-canvas p-2 font-mono text-foreground" rows={2} placeholder="Input for Scanner / System.in" />
        </label>
      </section>

      <section className="flex min-h-[360px] min-w-0 flex-col lg:w-[43%] lg:max-w-[560px]">
        <Tabs value={tab} onValueChange={changeTab} className="flex min-h-0 flex-1 flex-col">
          <div className="overflow-x-auto border-b border-border p-3">
            <TabsList aria-label="Playground results" className="h-auto w-full justify-start bg-transparent p-0">
              <TabsTrigger value="console" className="px-2 text-xs">Console</TabsTrigger>
              <TabsTrigger value="algorithm" className="px-2 text-xs">Algorithm Breakdown</TabsTrigger>
              <TabsTrigger value="diagnostics" className="px-2 text-xs">Error Diagnostics</TabsTrigger>
            </TabsList>
          </div>
          <TabsContent value="console" className="m-0 flex-1 overflow-auto bg-canvas">
            <div className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-3">
              <Terminal className="size-4 text-primary" />
              {result && <span className={cn("text-xs", result.data.status === "success" ? "text-success" : "text-destructive")}>
                {result.data.status === "success" ? "Execution finished" : result.data.status === "compilation-error" ? "Compilation failed" : result.data.status === "runtime-error" ? "Runtime exception" : "Execution failed"}
              </span>}
              <Button variant="ghost" size="icon-sm" className="ml-auto" aria-label="Clear console" onClick={clear} disabled={busy}><Trash2 /></Button>
            </div>
            <div className="p-4 font-mono text-[13px] leading-relaxed sm:p-6" aria-live="polite">
              {!result && !running && !error && <p className="text-subtle">Press Run to execute Main.java. Output appears here.</p>}
              {error && <p role="alert" className="text-destructive">{error}</p>}
              {running && <p className="text-subtle">Compiling and executing with JDoodle…</p>}
              {result && !running && <>
                {stale && <p className="mb-3 text-warning">Results are for the previous submission. Run again after editing.</p>}
                {result.data.compilationOutput.trim() && <><p className="mb-2 text-subtle">Compilation output</p><pre className="mb-4 whitespace-pre-wrap break-words text-destructive">{result.data.compilationOutput}</pre></>}
                {result.data.runtimeOutput && <><p className="mb-2 text-subtle">Runtime output (combined stdout / stderr)</p><pre className="whitespace-pre-wrap break-words">{result.data.runtimeOutput}</pre></>}
                {result.data.message && <p className="text-destructive">{result.data.message}</p>}
                {result.data.status === "success" && !result.data.runtimeOutput.trim() && <p className="text-subtle">(no output)</p>}
                {result.data.cpuTime !== null && <p className="mt-4 text-xs text-subtle">CPU time: {result.data.cpuTime}s</p>}
              </>}
            </div>
          </TabsContent>
          <TabsContent value="algorithm" className="m-0 flex-1 overflow-auto p-4 sm:p-6">
            <div className="mb-5 flex flex-wrap items-center gap-3"><Sparkles className="size-4 text-primary" /><h2 className="text-sm font-semibold">Understand your code</h2>
              <Button size="sm" variant="secondary" className="ml-auto" disabled={busy || !code.trim()} onClick={() => generate(code)}>Generate algorithm</Button>
            </div>
            <p className="mb-4 text-xs leading-relaxed text-muted-foreground">Generated automatically after each Run from the submitted code. AI explanations are suggestions, not execution results.</p>
            {generating && <p role="status" className="text-sm text-muted-foreground">{algorithmProgress ? `Receiving algorithm explanation (${algorithmProgress} characters)…` : "Analyzing submitted code…"}</p>}
            {algorithmError && <p role="alert" className="text-sm text-destructive">{algorithmError}</p>}
            {!algorithm && !generating && !algorithmError && <p className="text-sm text-subtle">Run your program or generate an algorithm to see a step-by-step breakdown.</p>}
            {algorithm && <>
              {algorithm.source !== code && <p className="mb-3 text-xs text-warning">This algorithm describes the previous submission. Generate again after editing.</p>}
              <h3 className="mb-2 font-semibold">{algorithm.data.title}</h3><p className="mb-5 text-sm leading-relaxed text-muted-foreground">{algorithm.data.summary}</p>
              <ol className="space-y-3">{algorithm.data.steps.map((step, i) => <li key={i} className="flex gap-3 rounded-card border border-border bg-card p-3"><span className="flex size-6 shrink-0 items-center justify-center rounded-chip bg-primary/10 text-xs font-semibold text-primary">{i + 1}</span><p className="text-sm leading-relaxed">{step.explanation}</p></li>)}</ol>
              {(algorithm.data.timeComplexity || algorithm.data.spaceComplexity) && <div className="mt-5 rounded-card border border-border p-3 text-xs leading-relaxed">{algorithm.data.timeComplexity && <p>Time: {algorithm.data.timeComplexity}</p>}{algorithm.data.spaceComplexity && <p className="mt-1">Space: {algorithm.data.spaceComplexity}</p>}</div>}
              {algorithm.data.limitations && <p className="mt-4 text-xs leading-relaxed text-warning">{algorithm.data.limitations}</p>}
            </>}
          </TabsContent>
          <TabsContent value="diagnostics" className="m-0 flex-1 overflow-auto p-4 sm:p-6">
            <h2 className="mb-2 text-sm font-semibold">Compiler & runtime evidence</h2>
            <p className="mb-5 text-xs leading-relaxed text-muted-foreground">Locations come from Java compiler output or stack traces. AI explains the evidence but cannot change its line numbers.</p>
            {stale && <p className="mb-3 text-xs text-warning">Diagnostics are for the previous submission. Run again after editing.</p>}
            {!result && <p className="text-sm text-subtle">Run your code to check for compiler errors and runtime exceptions.</p>}
            {result && !result.data.diagnostics.length && <p className="text-sm text-subtle">{result.data.status === "success" ? "No compiler errors or uncaught runtime exceptions reported." : "No exact source diagnostic was available. Review Console output; no location was guessed."}</p>}
            {explaining && <p role="status" className="mb-4 text-sm text-muted-foreground">{guidanceProgress ? `Receiving error explanations (${guidanceProgress} characters)…` : "Explaining diagnostic evidence…"}</p>}
            {guidanceError && <div className="mb-4"><p role="alert" className="text-sm text-destructive">{guidanceError}</p>{result && <Button size="sm" variant="secondary" className="mt-3" disabled={busy} onClick={() => explain(result.source, result.data)}>Explain errors</Button>}</div>}
            <div className="space-y-4">{result?.data.diagnostics.map((d, i) => {
              const advice = guidance.find((x) => x.diagnosticIndex === i);
              return <article key={i} className="rounded-card border border-destructive/30 bg-card p-4">
                <h3 className="mb-2 text-sm font-semibold text-destructive">{d.errorType}</h3>
                <p className="mb-3 text-xs text-primary">{d.line === null ? "Source location unavailable" : `Line ${d.line}${d.column ? `, column ${d.column}` : ""}`}</p>
                <pre className="whitespace-pre-wrap break-words font-mono text-xs leading-relaxed text-muted-foreground">{d.rawMessage}</pre>
                {advice && <div className="mt-4 space-y-3 text-sm leading-relaxed"><p><strong>Explanation: </strong>{advice.explanation}</p><p><strong>Cause: </strong>{advice.cause}</p><p><strong>Suggested correction: </strong>{advice.correction}</p></div>}
                {!advice && !explaining && <p className="mt-3 text-xs text-subtle">{i >= 20 ? "AI explanations cover the first 20 diagnostics. Fix these and run again." : "AI explanation unavailable. The raw diagnostic above remains authoritative."}</p>}
              </article>;
            })}</div>
          </TabsContent>
        </Tabs>
        <p className="border-t border-border px-4 py-3 text-[11px] leading-relaxed text-subtle">JDoodle · Java 21. Each Run compiles first, then executes if valid. Code is sent to JDoodle; explanations use Lovable AI.</p>
      </section>
    </div>
  );
}
