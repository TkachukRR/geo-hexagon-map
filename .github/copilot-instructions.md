# GitHub Copilot instructions

`AGENTS.md` is the source of truth; read it before any work.

## Your role

- Claude Code is the primary agent. You are a secondary tool: inline completions and chat for the owner, and read-only review of a branch, a PR or the whole repository when asked.
- Change files only for a small task the owner assigns, on your own branch (`copilot/<topic>`), and only in the files the task names. Never push to another agent's branch.
- Do not implement your own review suggestions unless asked. Free plan only; if a limit is reached, stop and say so.

## Project constraints

- Angular 22, TypeScript 6 strict, standalone components, zoneless change detection, `OnPush`.
- Use `inject()`, signals (`input()`, `output()`, `computed()`, `linkedSignal()`) and built-in control flow.
- Leaflet for the map, h3-js for hexagon boundaries in the app; proj4 and geojson2h3 only in the build-time script `scripts/data/build-hexagons.mjs`.
- No new dependencies or third-party scripts without owner approval. Never commit secrets.
- Commits and PRs: English, Conventional Commits.

## Review checklist

Report each miss as a finding with file, line, severity (high/medium/low) and a one-line fix:

- Bugs in the build-time H3 conversion, the per-resolution cache, zoom-to-resolution mapping or color filtering.
- Change detection: state shown in a template is a signal; no `ChangeDetectorRef` workarounds; subscriptions and map listeners are cleaned up.
- Accessibility: interactive elements are buttons with an accessible name and visible focus; color is not the only cue.
- Tests cover changed behavior; no test or CI check was disabled or weakened.
- README updated when behavior, commands or the stack changed.

## Checks

Run what applies and report the exact results; never claim a command passed if you did not run it:

`npm run lint` · `npm run format:check` · `npm test -- --watch=false` · `npm run build`
