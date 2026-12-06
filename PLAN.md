# ghcc — Remaining Work Plan

Status: 2026-12-06. Everything from the consolidated plan is implemented except the
deferred local worktree bridge. The UX review slices 3–6, notification backlog, deep
links, team reviewers, agent prompts, the JSONL flight recorder, and Zen triage are
shipped in code with tests.

## Deferred: local git and worktree bridge (Group 4)

Map open PR branches to local checkouts and worktrees in a configured workspace root.
Show local dirty status and offer one-click IDE open, worktree creation, or local
rebase.

Deferred by decision: the feature depends on each machine's workspace layout and IDE.
Revisit with:

- `GHCC_WORKSPACE_ROOTS` — colon-separated directories to scan.
- `GHCC_IDE_COMMAND` — command used to open a checkout (for example `code`).

Original scope: read-only local status first, then explicit write actions (create
worktree, rebase) gated by the header read-only toggle.

## Scope notes

- Agent dispatch is intentionally prompt-only: ghcc builds the PR context prompt and
  copies it to the clipboard. It never spawns a local process.
- Flight recorder retention is 7 days in `.cache/metrics.jsonl`.
