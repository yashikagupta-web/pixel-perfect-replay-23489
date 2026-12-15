/** Evidence-based Java diagnostics. Source is never trimmed or rewritten. */
export interface CodeDiagnostic {
  stage: "compilation" | "runtime";
  errorType: string;
  file: string | null;
  line: number | null;
  column: number | null;
  rawMessage: string;
}

function sourceLine(file: string | null, value: string | undefined, source: string): number | null {
  const n = Number(value);
  return file === "Main.java" && Number.isInteger(n) && n > 0 && n <= source.split(/\r?\n/).length ? n : null;
}

// javac expands tabs to eight-column stops when rendering a caret.
function caretColumn(source: string, snippet: string | undefined, pointer: string | undefined): number | null {
  if (!snippet || !pointer || !/^\s*\^\s*$/.test(pointer)) return null;
  const expanded = (text: string) => {
    let result = "";
    for (const ch of text) result += ch === "\t" ? " ".repeat(8 - (result.length % 8)) : ch;
    return result;
  };
  if (expanded(snippet).trimEnd() !== expanded(source).trimEnd()) return null;
  const target = expanded(pointer.slice(0, pointer.indexOf("^"))).length;
  let width = 0;
  for (let i = 0; i <= source.length; i++) {
    if (width === target) return i + 1;
    const ch = source[i];
    if (ch === undefined) break;
    width += ch === "\t" ? 8 - (width % 8) : 1;
  }
  return null;
}

export function parseCompilerDiagnostics(output: string, source: string): CodeDiagnostic[] {
  const lines = output.replace(/\r\n/g, "\n").split("\n");
  const diagnostics: CodeDiagnostic[] = [];
  for (let i = 0; i < lines.length; i++) {
    const match = lines[i]?.match(/^(?:.*[/\\])?([^/\\:]+\.java):(\d+)(?::(\d+))?:\s*error:\s*(.*)$/);
    if (!match) continue;
    const file = match[1] ?? null;
    const line = sourceLine(file, match[2], source);
    let end = i + 1;
    while (end < lines.length && !/^(?:.*[/\\])?[^/\\:]+\.java:\d+(?::\d+)?:\s*(?:error|warning):/.test(lines[end] ?? "") && !/^\d+\s+errors?$/.test(lines[end] ?? "")) end++;
    const rawMessage = lines.slice(i, end).join("\n").trimEnd();
    const explicitColumn = Number(match[3]);
    const original = line === null ? undefined : source.split(/\r?\n/)[line - 1];
    const column = original === undefined ? null : match[3]
      ? (explicitColumn > 0 && explicitColumn <= original.length + 1 ? explicitColumn : null)
      : caretColumn(original, lines[i + 1], lines[i + 2]);
    const message = match[4] ?? "";
    const errorType = /cannot find symbol|package .* does not exist/.test(message) ? "Symbol resolution error"
      : /incompatible types|cannot be converted|bad operand types/.test(message) ? "Type error"
      : /expected|illegal start|unclosed|reached end of file|not a statement/.test(message) ? "Syntax error"
      : "Compilation error";
    diagnostics.push({ stage: "compilation", errorType, file, line, column, rawMessage });
  }
  if (!diagnostics.length && /^error:/m.test(output)) diagnostics.push({ stage: "compilation", errorType: "Compilation error", file: null, line: null, column: null, rawMessage: output });
  return diagnostics;
}

export function parseRuntimeDiagnostics(output: string, source: string): CodeDiagnostic[] {
  const lines = output.replace(/\r\n/g, "\n").split("\n");
  const result: CodeDiagnostic[] = [];
  for (let i = 0; i < lines.length; i++) {
    const match = lines[i]?.match(/^(?:Exception in thread "[^"]+"\s+|Caused by:\s*|\s*Suppressed:\s*)?([\w.$]+(?:Exception|Error))(?::\s*.*)?$/);
    if (!match) continue;
    let end = i + 1;
    while (end < lines.length && /^(?:\s+at\s|\s*\.\.\. \d+ more|\s*$)/.test(lines[end] ?? "")) end++;
    const block = lines.slice(i, end).join("\n").trimEnd();
    // The first frame in OUR source, not a library frame or a guessed line.
    const frame = block.match(/\bat\s+[^\n]+\((Main\.java):(\d+)\)/);
    result.push({ stage: "runtime", errorType: match[1] ?? "Runtime exception", file: frame?.[1] ?? null,
      line: sourceLine(frame?.[1] ?? null, frame?.[2], source), column: null, rawMessage: block });
  }
  return result;
}