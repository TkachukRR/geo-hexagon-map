#!/usr/bin/env bash
# Shared helpers for scripts/agents/*.sh. Source it; do not run it.

# Default time limit for one agent run, in seconds (override with AGENT_TIMEOUT).
AGENT_TIMEOUT="${AGENT_TIMEOUT:-900}"

# run_with_timeout <seconds> <command...>
# Runs the command and stops it when the limit is reached (exit code 124).
# macOS has no `timeout` binary by default, so this uses a watchdog.
run_with_timeout() {
  local limit="$1"
  shift
  "$@" &
  local pid=$!
  (
    sleep "$limit"
    touch "${TMPDIR:-/tmp}/agent-timeout-$pid"
    kill -TERM "$pid" 2>/dev/null && sleep 5 && kill -KILL "$pid" 2>/dev/null
  ) >/dev/null 2>&1 &
  local watchdog=$!
  local rc=0
  wait "$pid" || rc=$?
  kill "$watchdog" 2>/dev/null || true
  wait "$watchdog" 2>/dev/null || true
  if [[ -e "${TMPDIR:-/tmp}/agent-timeout-$pid" ]]; then
    rm -f "${TMPDIR:-/tmp}/agent-timeout-$pid"
    return 124
  fi
  return "$rc"
}
