<!-- English only. Conventional Commits title, e.g. "feat: show region names in tooltips". -->

## Purpose

<!-- Why this change? Link the issue if there is one. -->

## Author

<!-- Tool and branch: Claude Code (claude/<topic>), Kilo Code (kilo/<topic>), Copilot (copilot/<topic>) or the owner. -->

## Changes

-

## Validation

<!-- Commands run and results. CI runs gitleaks, commitlint, lint, format, tests with coverage and the production build. -->

- [ ] `npm run lint`
- [ ] `npm run format:check`
- [ ] `npm test -- --watch=false`
- [ ] `npm run build`
- [ ] Checked on the Netlify deploy preview (map loads, filter and zoom work)

## Screenshots

<!-- Visual changes only. Delete if not applicable. -->

## Independent review (optional)

<!-- Run on the owner's machine, see scripts/agents/README.md. -->

- [ ] `scripts/agents/agent-audit.sh kilo <pr>`: verdict and findings posted in a PR comment.
- [ ] `scripts/agents/agent-audit.sh copilot <pr>`: verdict and findings posted in a PR comment.

## Checklist

- [ ] Tests added or updated for changed behavior.
- [ ] Accessibility considered (keyboard, focus, contrast, semantics).
- [ ] No new dependency, or the reason, license and maintenance status are stated above.
- [ ] No secrets.
- [ ] README updated if behavior, commands or the stack changed.
