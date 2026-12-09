# Independent audits with Kilo Code and GitHub Copilot

`agent-audit.sh` runs a free secondary tool as a read-only reviewer: Kilo CLI or GitHub Copilot CLI. They tend to report different findings, so running both gives a real second opinion. Free models also report false positives: verify every finding before acting on it.

## Usage

Run from the repository root on your machine:

```bash
scripts/agents/agent-audit.sh kilo 12        # audit pull request #12
scripts/agents/agent-audit.sh copilot 12
scripts/agents/agent-audit.sh kilo all       # audit the whole repository at origin/master
scripts/agents/agent-audit.sh copilot all
```

The script checks the code out into a temporary detached worktree, runs the tool without write or shell access, saves the report to `.local/reports/` (ignored by Git) and removes the worktree. Each run stops after `AGENT_TIMEOUT` seconds (default 900).

## Setup (once per machine)

The CLIs and their sign-ins are global, not tied to this repository. If they are already set up for another project, only step 2 is new.

1. Kilo CLI: `npm i -g @kilocode/cli`, then `kilo auth login` (choose Kilo Gateway).
2. Copy the read-only Kilo agent: `cp scripts/agents/kilo/*.md ~/.config/kilo/agent/`.
3. Copilot CLI: `brew install copilot-cli`, then sign in by running `copilot` once (needs GitHub Copilot Free enabled on your account).
4. `gh auth login` for PR access.

## Models

- Kilo: `kilo/kilo-auto/free` by default; override with `KILO_MODEL` (see `kilo models kilo` and pick a `:free` model).
- Copilot: the free plan chooses the model; set `COPILOT_MODEL` only if the plan allows it. Free monthly limits apply.
