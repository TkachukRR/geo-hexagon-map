# AGENTS.md: rules for coding agents

These rules apply to every AI coding agent in this repository. If a rule conflicts with a request, stop and ask the owner. The primary agent is Claude Code; Kilo Code and GitHub Copilot are secondary, read-only reviewers by default (section 7). **One writer per branch:** no two agents change the same branch at the same time.

## 1. Project

A single-page Angular 22 demo: live USGS earthquakes (with sample GeoJSON regions as the fallback) rendered as an H3 hexagon grid on a Leaflet map, with a zoom-dependent resolution, a filter and a description panel. Live demo on Netlify (`netlify.toml`, publish dir `dist/geo-hexagon-map/browser`). Read [README.md](README.md) first.

- `src/app/workers/`: Web Worker that streams the first data source that answers (sources and fallback order in `constants/data-sources.constant.ts`), converts points or regions to H3 cells per resolution and caches region cells in IndexedDB. The logic is in `hexagon-engine.ts` (streaming, fallback) and `quake-handler.ts` / `region-handler.ts` (one per kind of data), testable without a worker. Bump `CELL_CACHE_VERSION` in `cell-cache.ts` when the conversion changes.
- `src/app/geo/`: pure geometry helpers (stream splitting, reprojection, simplification, H3 conversion).
- `src/app/services/hexagon.service.ts`: main-thread side of the worker.
- `src/app/components/map/`: the page (`map.component.ts`: loading, resolution per zoom level, visible/total counter, URL state) and everything done with Leaflet (`hexagon-map.ts`).
- `src/app/components/color-filter/`: the color filter panel.
- `src/app/components/info-panel/`, `quake-list/`: the description panel and the strongest earthquakes inside it.

## 2. Scope

- Work only on the task you were given. No unrequested features, refactors or dependencies.
- Do not add a backend, a state-management library, a UI framework, analytics or third-party scripts without the owner's approval.
- Keep the Netlify demo working: do not change the build output path or `netlify.toml` without a reason stated in the PR.

## 3. Workflow

1. Restate the task and its acceptance criteria.
2. Propose a plan and wait for approval before adding dependencies, changing configuration or CI, or making architectural decisions.
3. Small, atomic changes on your own branch; open a PR to `master`. The owner reviews and merges. Never push to `master` directly (the `pre-push` hook blocks it).
4. Commits and PR text are in English and follow Conventional Commits (`feat:`, `fix:`, `docs:`, `chore:`, `refactor:`, `test:`, `build:`, `ci:`); commitlint checks them.
5. Report: what was done, files changed, commands run and their results, open questions.

## 4. Coding principles

- TypeScript strict; no `any` without a written reason.
- Standalone components, zoneless change detection, `OnPush`, signals (`signal()`, `input()`, `output()`, `computed()`, `linkedSignal()`), `inject()`, built-in control flow (`@if`, `@for`).
- Templates in `.html`, styles in `.scss`; BEM class names (`block__element--modifier`).
- Semantic HTML first; interactive elements are `<button type="button">`, with an accessible name.
- The simplest solution that meets the acceptance criteria.

## 5. Checks

Run for every code change and report the results:

```bash
npm run lint
npm run format:check
npm test -- --watch=false      # add --coverage to see the coverage report
npm run build                  # fails above the size budget in angular.json
```

Add or update tests for changed behavior. Never disable, skip or weaken a test or CI check to make it pass; if a check looks wrong, report it.

## 6. Security

- Never commit secrets, tokens or `.env` files (CI runs gitleaks). The frontend is public: nothing in it is secret.
- Do not add dependencies without stating the reason, license and maintenance status.

## 7. Agent roles

- **Claude Code (primary):** plans, implements and opens PRs on `claude/<topic>` branches.
- **Kilo Code and GitHub Copilot (secondary):** read-only audits of a PR or of the whole repository through `scripts/agents/agent-audit.sh` ([scripts/agents/README.md](scripts/agents/README.md)). They change files only for a small task the owner assigns, on `kilo/<topic>` or `copilot/<topic>`.
- The author of a change does not review it. Reviewers report findings; they do not implement them unless asked. Every finding is verified before it is acted on: free models produce false positives.
- Free plans and free models only. When a free limit is reached, stop and tell the owner.
