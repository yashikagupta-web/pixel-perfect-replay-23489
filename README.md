# CodeCraft

Implement exactly the screenshot and nothing else

This project was built with [Lovable](https://lovable.dev).

**Live app**: https://pixel-perfect-replay-23489.lovable.app

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/4315b59b-9eba-4eeb-9cca-024ba56bb01b).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

## Playground services

The playground uses JDoodle via `/api/java`, with server-only `JDOODLE_CLIENT_ID` and `JDOODLE_CLIENT_SECRET` configured in Project Settings → Secrets. No credential is bundled in the browser. Java 21 is pinned to JDoodle version index 5. Each Run makes a compile-only request, then an execution request if compilation succeeds. JDoodle provides combined output rather than guaranteed independent stdout/stderr streams; the Console labels this honestly.

`/api/tutor` uses the managed Lovable AI Gateway with `openai/gpt-6.1-sol`. Algorithms generate after Run or with Generate algorithm; error guidance explains parsed compiler/runtime evidence without inventing source locations. Server checks require same-origin JSON requests and bounded input; these checks are not account authentication or durable per-user rate limiting. No new accounts or database were added.

Service failures preserve code and raw execution diagnostics without fabricated fallback results. New secrets are available in preview; publish to apply them to the published app. Parser tests use captured real JDoodle results, not mock execution in the app.

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
