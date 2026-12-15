<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Project rules

- Learner progress lives in one persisted Zustand store (`src/lib/store.ts`, `skipHydration` + rehydrate in `__root`) so SSR output never mismatches; playground services do not replace this progress store.
- Course content (modules, lessons, challenges, projects) is static typed data under `src/data/`; pages read from it, never hardcode lists, so search and progress stay in sync.
- The app shell (sidebar, top bar, right panel) is rendered once in `__root.tsx` via `AppShell`; the right panel's route list lives in `AppShell` so pages don't toggle it themselves.
- Monaco is loaded only in the browser through `CodeEditor` (ClientOnly + lazy) because it touches `window` during import.
- Playground execution goes through `src/routes/api/java.ts` and `src/lib/jdoodle.server.ts`; compile-only then execute preserves failure stages, and credentials remain server-only. The legacy preview interpreter is not the playground engine.
- Java diagnostics in `src/lib/diagnostics.ts` preserve original source coordinates and derive locations only from compiler/stack evidence; AI guidance never overrides these locations.
- Playground tutoring uses a bounded, same-origin streaming app API and the AI Gateway SDK in `tutor.server.ts`; validate structured results and never automatically replay generation failures.
