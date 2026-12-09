#!/usr/bin/env bash
# Read-only audit by a free external coding agent.
#
# Usage: scripts/agents/agent-audit.sh <kilo|copilot> <pr-number|all>
#
#   <pr-number>  audits that pull request (its head and its diff)
#   all          audits the whole repository at origin/master
#
# The code is checked out into a temporary detached worktree, the agent
# reviews it without write or shell access, and the report is saved to
# .local/reports/ (ignored by Git). The temporary worktree is always removed.
#
# Env: KILO_MODEL (default kilo/kilo-auto/free), KILO_AGENT (default
#      readonly-auditor), COPILOT_MODEL (optional),
#      AGENT_TIMEOUT in seconds (default 900).
# Kilo needs the agent from scripts/agents/kilo/readonly-auditor.md
# installed in ~/.config/kilo/agent/.
set -euo pipefail
# shellcheck source=lib.sh
source "$(dirname "$0")/lib.sh"

tool="${1:-}"
pr="${2:-}"
if [[ ! "$tool" =~ ^(kilo|copilot)$ || ! "$pr" =~ ^([0-9]+|all)$ ]]; then
  echo "Usage: $0 <kilo|copilot> <pr-number|all>" >&2
  exit 2
fi

root="$(git rev-parse --show-toplevel)"
out_dir="$root/.local/reports"
mkdir -p "$out_dir"
if [[ "$pr" == all ]]; then label="repo"; else label="pr${pr}"; fi
report="$out_dir/${tool}-audit-${label}-$(date +%Y%m%d-%H%M%S).md"

wt="$(mktemp -d "${TMPDIR:-/tmp}/agent-audit-${label}-XXXXXX")"
cleanup() {
  git -C "$root" worktree remove --force "$wt" >/dev/null 2>&1 || rm -rf "$wt"
  git -C "$root" worktree prune >/dev/null 2>&1 || true
}
trap cleanup EXIT

checks="Check for: bugs (H3 conversion, reprojection, the per-resolution cache, the
zoom-to-resolution mapping, color filtering), change detection problems (state shown in
templates must be signals; listeners and subscriptions cleaned up), memory leaks,
accessibility (WCAG 2.2 AA: buttons with accessible names, keyboard, focus, contrast),
security, missing or weak tests, violations of AGENTS.md, and a README that no longer
matches the code. Report at most 10 findings, most severe first. For each finding give:
file and line, severity (high/medium/low), the problem, and a one-line fix. If there
are no real problems, say so. This is read-only: do not modify any file and do not run
commands."

if [[ "$pr" == all ]]; then
  git -C "$root" fetch --quiet origin master
  git -C "$root" worktree add --quiet --detach "$wt" FETCH_HEAD
  title="whole repository at origin/master"
  prompt="You are auditing the whole source code of this repository (src/, configuration,
CI, README). The working directory is origin/master. Follow AGENTS.md. ${checks}"
else
  git -C "$root" fetch --quiet origin "pull/${pr}/head"
  git -C "$root" worktree add --quiet --detach "$wt" FETCH_HEAD
  gh pr diff "$pr" > "$wt/.pr-${pr}.diff"
  title="PR #${pr}: $(gh pr view "$pr" --json title -q .title)"
  prompt="You are auditing pull request #${pr} of this repository.
The working directory is the PR head. The full PR diff is in the file .pr-${pr}.diff.
Follow AGENTS.md. Focus on the changed files. ${checks}"
fi

{
  echo "# ${tool} audit: ${title}"
  echo
  echo "- Date: $(date '+%Y-%m-%d %H:%M %Z')"
  echo "- Head: $(git -C "$wt" rev-parse --short HEAD)"
  echo
} > "$report"

rc=0
case "$tool" in
  kilo)
    run_with_timeout "$AGENT_TIMEOUT" kilo run "$prompt" \
      --agent "${KILO_AGENT:-readonly-auditor}" \
      --model "${KILO_MODEL:-kilo/kilo-auto/free}" \
      --dir "$wt" >> "$report" || rc=$?
    ;;
  copilot)
    model_args=()
    [[ -n "${COPILOT_MODEL:-}" ]] && model_args=(--model "$COPILOT_MODEL")
    (cd "$wt" && run_with_timeout "$AGENT_TIMEOUT" copilot -p "$prompt" --silent "${model_args[@]+"${model_args[@]}"}" \
      --deny-tool write --deny-tool shell --no-ask-user) >> "$report" || rc=$?
    ;;
esac

[[ "$rc" -eq 124 ]] && printf '\n**Stopped: time limit of %ss reached.**\n' "$AGENT_TIMEOUT" >> "$report"
echo "Report: $report"
exit "$rc"
