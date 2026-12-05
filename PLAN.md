# ghcc — local pull request dashboard

> **Status: historical v1 design document.** It records the original read-only,
> local-only plan. The shipped app now supports git write actions (gated by the
> header read-only toggle), notifications, PWA install, and CI log excerpts.
> See `README.md` and `UX_PLAN.md` for current behavior.

A local-only web dashboard for the pull requests you own and the ones awaiting your
review, across every repository `gh` can already reach.

Scope is deliberately narrow:

- **Authored + review-requested only.** No firehose of all PRs in accessible repos.
- **Write-capable with a read-only default.** Git write actions are disabled by the
  header read-only toggle until explicitly enabled.
- **Local.** Binds to loopback, single user, no app auth, no deployment.

Measured baseline at planning time: 13 open authored PRs, 3 awaiting review, 62
accessible repos across `deepneuronlab`, `vampaz`, and external orgs.

## 1. Decisions already made

| Decision | Choice | Why |
| --- | --- | --- |
| Data source | GitHub GraphQL via a local Node server | One round trip per section; PR state is deeply nested |
| Credentials | `gh auth token` read once at boot, held in server memory | Reuses the keyring; no PAT in the browser or on disk |
| Runtime | Astro SSR (`@astrojs/node`) + single root Vue 3 island | Matches existing workspace conventions without cross-island plumbing |
| Hosting | `127.0.0.1` only | Loopback + no auth is safe; anything else is not |
| History / metrics | Not in v1 | Adds storage and a schema for no triage value yet |

## 2. Non-goals

Written down so they stay out of the implementation:

- CI log rendering. Link to `detailsUrl` instead.
- Notifications, tray icons, desktop alerts.
- ~~Writing to GitHub: merge, approve, comment, rerun, rebase.~~ Shipped after v1;
  write actions are gated by the read-only toggle.
- Multiple GitHub accounts or org switching.
- Mobile layout beyond "does not break at 390px".
- A database. A JSON cache file is enough for a few dozen PRs.

## 3. The two traps this design must absorb

Both are visible in the real data today.

**`mergeable` is usually `UNKNOWN`.** 5 of 13 PRs returned `UNKNOWN` on first fetch
because GitHub computes mergeability lazily. A naive dashboard looks broken on load.

**`reviewDecision` is not an approval count.** It is `null` on 5 of the 13 (all
personal or unprotected branches), so it is absent exactly where reviews may still
exist. It reflects branch protection, not the review state.

Corollary: the dashboard must never present a bare badge it cannot justify. Every
signal carries where it came from and how old it is.

## 4. Architecture

```
browser (single root Vue island)
   │  GET /api/snapshot  (poll 120s default, 60s floor, If-None-Match)
   ▼
Astro SSR route (Node)
   ├── snapshot cache  ── in memory, TTL 90s, single-flight
   ├── state file      ── .cache/state.json  (atomic writes; mergeability by headRefOid, ETags)
   └── github client   ── fetch + in-memory token
          ├── GraphQL: viewer.pullRequests, search(review-requested)
          └── REST:    /repos/{o}/{r}/pulls/{n}  (mergeable probe + detail)
```

The process holds one token string. It is never logged, never serialized into a
response, and never sent to the client.

### Why not spawn `gh api` per request

Spawning `gh` costs ~100ms and hides HTTP status and rate-limit headers. Reading
`gh auth token` once gives the same credential with a normal `fetch` client that is
trivial to mock in tests. Keep `gh` as the credential boundary, not the transport.

Boot sequence, and its failure output:

```ts
// 1. gh auth status  → not logged in? exit with "run: gh auth login"
// 2. gh auth token   → keep in memory, verify with a cheap GraphQL query
// 3. fail closed      → exit on boot if token is invalid; at runtime, 401 enters auth-error
```

Use `execFile('gh', ['auth', 'token'])`, never a shell string.

## 5. Data collection

Two queries per refresh, merged and deduplicated by PR `id`. A PR that is both authored
by you and awaiting your review keeps both `sources`, so the `mine` / `review` filters
stay honest.

```graphql
query Snapshot($cursor: String) {
  viewer {
    login
    pullRequests(states: OPEN, first: 50, after: $cursor,
                 orderBy: { field: UPDATED_AT, direction: DESC }) {
      pageInfo { hasNextPage endCursor }
      nodes { ...PrFields }
    }
  }
  rateLimit { limit cost remaining resetAt }
}

query ReviewQueue {
  search(query: "is:pr is:open review-requested:@me", type: ISSUE, first: 50) {
    nodes { ... on PullRequest { ...PrFields } }
  }
}
```

Fragment contents, chosen for triage only:

```graphql
fragment PrFields on PullRequest {
  id number title url isDraft
  createdAt updatedAt
  baseRefName headRefName headRefOid
  additions deletions changedFiles
  reviewDecision
  mergeable mergeStateStatus
  autoMergeRequest { enabledAt mergeMethod }
  mergeQueueEntry { position state estimatedTimeToMerge }
  repository { nameWithOwner }
  latestReviews(first: 20) {
    nodes { state submittedAt author { login } }
  }
  reviewRequests(first: 20) {
    nodes { asCodeOwner requestedReviewer { ... on User { login } ... on Team { slug } } }
  }
  commits(last: 1) {
    nodes {
      commit {
        committedDate
        statusCheckRollup {
          state
          contexts(first: 100) {
            totalCount
            nodes {
              __typename
              ... on CheckRun   { name status conclusion detailsUrl startedAt completedAt }
              ... on StatusContext { context state targetUrl description }
            }
          }
        }
      }
    }
  }
}
```

Cost and error notes:

- ~13 PRs × up to 100 contexts costs roughly 1–5 GraphQL points per refresh. A 120s default poll
  (60s floor) stays well under the 5,000/hour budget.
- `search` is rate-limited separately at 30/min. One request per refresh is fine, and the
  review section keeps a 90s TTL floor so manual refreshes cannot starve it. Note that
  `review-requested:@me` matches both direct user requests and team requests; `PrFields`
  already fetches `Team { slug }` so the derive layer tags them separately.
- REST mergeability probes draw from the **core** bucket (5,000/hour), which is a
  separate budget from GraphQL. Both are surfaced by the header gauge.
- Cap `contexts` at 100 and surface `totalCount` as "showing 100 of N checks" so
  failing checks past the cap are never misreported as passing.
- **Current workflow run only.** `src/server/derive/checks.ts` groups CheckRuns by
  workflow and keeps one winning run per workflow per commit. `compareWorkflowRunRank` /
  `workflowRunTier` rank active (in-progress or queued) runs above completed runs, and
  completed above cancelled, then break ties by `updatedAt`, `createdAt`, `runNumber`,
  and `runId`. `deriveCiInfo` counts only those current-run checks within
  `CONTEXT_CAP = 100`, reports `hiddenCount` from `totalCount`, and consults
  `statusCheckRollup.state` only when `hiddenCount > 0`.
- GraphQL can return HTTP `200` with both `data` and an `errors` array (for example,
  `FORBIDDEN` on one SAML/SSO-protected org while other orgs succeed) plus an
  `X-GitHub-SSO` header. Always parse `errors` alongside `data`, surface actionable
  messages in `warnings`, and enter `degraded` instead of crashing or silently dropping
  PRs.
- This dashboard shares both budgets with interactive `gh` work. That is why the poll
  defaults to 120s with a 60s floor and the rate gauge is on screen.

### Mergeability resolution

Persisted entries in `.cache/state.json` are keyed by `headRefOid` and written atomically
(temp file + `rename`) so `Ctrl+C` cannot corrupt them. Pushing a new commit changes
`headRefOid`, invalidates the cached mergeability for that PR, and resets its probe cap.

Resolution rules:

1. GraphQL `mergeable` when not `UNKNOWN` → persist under `headRefOid`, return
   `source: 'fresh'`.
2. GraphQL `UNKNOWN` with a fresh cached value for the current `headRefOid` (`≤ 15m`) →
   return `source: 'cached'` with `checkedAt` (no REST probe).
3. GraphQL `UNKNOWN` when the cache is missing, for an older `headRefOid`, or older than
   15m → probe `GET /repos/{o}/{r}/pulls/{n}` (at most 5 PRs per refresh, capped at 2
   attempts per PR per hour per `headRefOid`). If REST returns a non-null `mergeable`,
   persist it and return `source: 'probe'`. REST also returns `null` while computing —
   confirmed against the live API — so a probe can fail benignly: fall back to any cached
   value for the current `headRefOid` (or `unknown`) and retry on the next cycle.
4. Otherwise → `state: 'unknown'`, rendered as `merge ?`, never as a spinner.

REST probes use `If-None-Match` with the stored ETag (`304` does not consume quota), but
only store an ETag from responses where `mergeable` was non-null.

## 6. Normalized model

Raw GraphQL never reaches a component. One pure function owns the translation:

```ts
type Bucket = 'needs-me' | 'ready' | 'waiting' | 'draft'

type BlockerCode =
  | 'ci-failing' | 'ci-pending' | 'review-required' | 'changes-requested'
  | 'conflict' | 'behind-base' | 'draft' | 'blocked-unknown' | 'queue-waiting'

interface PrView {
  key: string                 // owner/repo#number
  title: string
  url: string
  sources: ('authored' | 'review-requested')[]   // drives the view filter
  bucket: Bucket
  myAction: 'review' | 'merge' | 'fix-ci' | 'rebase' | 'ping' | 'none'
  ci: {
    state: 'passing' | 'failing' | 'pending' | 'none'
    passing: number
    failing: { name: string; url: string }[]
    pending: number
    hiddenCount: number       // contexts beyond the cap
  }
  review: {
    decision: 'approved' | 'changes-requested' | 'required' | 'none'
    requestKind?: 'direct' | 'team'
    approvals: string[]
    changesRequested: string[]
    pending: string[]
  }
  merge: {
    state: 'clean' | 'behind' | 'conflicting' | 'blocked' | 'queued' | 'draft' | 'unknown'
    source: 'fresh' | 'cached' | 'probe' | 'unknown'
    checkedAt?: string
  }
  autoMerge: boolean
  size: { additions: number; deletions: number; files: number }
  ageDays: number
  idleDays: number            // since last committedDate, not updatedAt
  blockerSummary: string      // the one sentence
}
```

`blockerSummary` is the product. Ordered by severity, one line, no badge-soup:

```
CI 2 failing · conflict with base · blocked by review
Approved ✓ · waiting on @ana · 4d since update
CI passing ✓ · mergeable (auto-merge on)
Draft · CI passing ✓ · no review requested
```

Only signals the queries actually return appear here. There is no commit-count-behind
and no per-reviewer requested timestamp in GraphQL, so the sentence says "conflict with
base" and uses the last update time rather than inventing precision.

`CheckRun` normalization: `status !== 'COMPLETED'` → pending; conclusions `FAILURE`,
`TIMED_OUT`, `ACTION_REQUIRED`, `STARTUP_FAILURE`, `CANCELLED` → failing; `SUCCESS`,
`NEUTRAL`, `SKIPPED`, `STALE` → non-blocking/passing. If `statusCheckRollup.state` is
`FAILURE` or `ERROR` while `ci.failing` is empty because of the 100-context cap
(`hiddenCount > 0`), `ci.state` remains `'failing'` and `blockerSummary` renders
`CI failing (see details)`.

Bucketing rules, evaluated in order:

| Bucket | Condition |
| --- | --- |
| `draft` | `isDraft`, unless `review.decision === 'changes-requested'` or `review.changesRequested.length > 0` (WIP red CI/conflicts stay in `draft`) |
| `needs-me` | changes requested on your PR, CI failing on your PR, conflict on your PR, or your review requested (tagged `review` for direct, `team review` for team-only) |
| `ready` | authored by you, `ci.state` is `'passing' \| 'none'`, `mergeStateStatus` is `CLEAN`, auto-merge off |
| `waiting` | everything else (including auto-merge enabled and merge-queue entries), sorted by `idleDays` desc |

`draft` sits first in evaluation but renders last, collapsed. Merge-queue entries and
auto-merge PRs in `waiting` surface their status directly in `blockerSummary` (e.g.
`In merge queue (#2)` or `CI passing ✓ · auto-merge on`).

## 7. State machines

Explicit machines on each side of the boundary. No `isLoading && !error && hasData`
inference.

**Server snapshot lifecycle** (boot fails closed and exits if `gh` is unauthenticated;
`auth-error` handles runtime token revocation/expiry):

| From | Event | To |
| --- | --- | --- |
| `idle` | first snapshot request | `loading` |
| `loading` | snapshot ok | `ready` |
| `loading` | snapshot ok, a section or org failed | `degraded` |
| `loading` | `401` unauthorized | `auth-error` |
| `loading` | error, no cached data | `fatal` |
| `ready` / `degraded` | timer or manual refresh | `refreshing` |
| `refreshing` | ok | `ready` |
| `refreshing` | partial failure (incl. GraphQL `200` with `errors`) | `degraded` |
| `refreshing` | `401` unauthorized | `auth-error` |
| `refreshing` | `403`/`429`, cached data exists | `rate-limited` |
| `refreshing` | `403`/`429`, no cached data | `fatal` |
| `rate-limited` | `resetAt` reached | `refreshing` |
| `auth-error` | manual retry (re-reads `gh auth token`) | `loading` |
| `fatal` | manual retry | `loading` |

`degraded` is a first-class state: some section failed, an org returned an SSO error, or
mergeability is cached. The dashboard shows real data with a warning strip. Never a
full-page error for a partial failure.

**Client UI lifecycle**: `initializing → live ⇄ refreshing`, with `offline` when the
local server is unreachable (retaining the last rendered snapshot). The client renders
the server's `state` (`ready`, `degraded`, `rate-limited`, `auth-error`, `fatal`)
without duplicating server fetch states.

Freshness is **not** a state. It is derived from `now - fetchedAt` against the active
poll interval (`> 2.5× pollInterval`, i.e., 5m at the 120s default), so there is no
`loading`×`stale` cross product: `ready` renders dimmed past that threshold, and the
header says so.

**Refresh scheduler** (server): `idle ⇄ scheduled → in-flight → idle | backing-off`,
where `backing-off` re-enters `scheduled` at `resetAt + 5s` after a `403`/`429`.
Single-flight: a second request joins the in-flight promise rather than starting a
second fetch. `POST /api/refresh` bypasses the 90s cache TTL but not single-flight, and
is rate-limited to once per 10s.

## 8. API surface

| Route | Behavior |
| --- | --- |
| `GET /api/snapshot` | Full normalized snapshot; `ETag` = content hash; `304` when unchanged |
| `GET /api/health` | `{ gh: 'ok', login, tokenSource: 'gh-cli' }` |
| `POST /api/refresh` | Force refresh (same-origin check), returns the same snapshot shape |
| `GET /api/pull/{owner}/{repo}/{number}` | Detail: last 5 timeline items, all checks, reviewers |

Snapshot envelope:

```json
{
  "fetchedAt": "2026-11-24T08:40:00.000Z",
  "viewer": { "login": "vampaz" },
  "state": "ready",
  "counts": { "needsMe": 4, "ready": 1, "waiting": 5, "draft": 6 },
  "pullRequests": [],
  "rateLimit": {
    "graphql": { "remaining": 4959, "limit": 5000, "resetAt": "..." },
    "core": { "remaining": 4998, "limit": 5000, "resetAt": "..." }
  },
  "warnings": []
}
```

`rateLimit.core` is `null` until the first REST call runs. `warnings` carries partial
failures: `{ code: 'review-queue-failed', message }` or `{ code: 'sso-required', message }`.
No stack traces, no tokens.

Owner/repo path segments validate against `/^[\w.-]+$/` before any REST call. The
detail route must not accept arbitrary URLs — no forwarding endpoint.

## 9. UI — Command-center dashboard

A real triage dashboard, **not** another flat GitHub PR list. Every widget is computed
from the existing snapshot (zero extra API calls, no database).

```
┌ ghcc ─────────────────────────── ● vampaz · updated 12s ago · 4959/5000 · ⟳ ┐
│ ┌─ NEEDS YOU ────┐ ┌─ READY ────────┐ ┌─ WAITING ──────┐ ┌─ CI HEALTH ────┐ │
│ │ 4  (2 CI · 2 ✎)│ │ 1  merge now   │ │ 5  oldest 6d   │ │ ▓▓▓▓▓▓▓▓░░ 72% │ │
│ └────────────────┘ └────────────────┘ └────────────────┘ └────────────────┘ │
│ [ all ] [ mine ] [ to review ]   repo: all ▾   / search   [ ] drafts        │
├──────────────────────────────────────────────┬──────────────────────────────┤
│ ACTION QUEUE (NEEDS YOU · READY)             │ WAITING ON OTHERS  5         │
│                                              │  • repo#102  @ana   6d idle  │
│  ┃ deepneuronlab/annex-reader-frontend#5668  │  • repo#88   queue #2  1h    │
│  ┃ test: stabilize paired …                  │  • …                         │
│  ┃ CI failing (2) · review required          │                              │
│  ┃ ▓▓▓▓▓░░░  +412 −87 ▓░  6f  2h idle        │ BY REPOSITORY                │
│                                              │  annex-reader  ▓▓▓▓▓  6  ●!  │
│  ┃ deepneuronlab/api#412  [review]           │  ghcc-tools    ▓▓▓    4  ●✓  │
│  ┃ fix: webhook retry backoff                │  other (3)     ▓▓     3  ●⏳ │
│  ┃ Your review requested · CI passing ✓      │                              │
│  ┃ ▓▓▓▓▓▓▓▓  +64 −12 ▓░   3f  4h idle        │ DRAFTS  6           (expand) │
└──────────────────────────────────────────────┴──────────────────────────────┘
```

### Spatial layout & widgets

- **Top KPI strip (4 interactive tiles)**: `Needs You` (split into action counts: CI/conflicts vs. reviews), `Ready to Merge`, `Waiting on Others` (with oldest idle age), and `CI Health` (segmented pass/fail/pending bar across open PRs). Clicking any tile filters or focuses that slice.
- **Desktop 2-column dashboard (~65% / ~35%)**:
  - **Left — Action Queue**: `NEEDS YOU` and `READY TO MERGE` cards with colored priority edge accents (red = CI failing / conflict, amber = review / changes requested, emerald = ready to merge), one-sentence `blockerSummary`, segmented CI check bar, proportional diff bar (`+`/`-`), and staleness tint when idle >3d / >7d.
  - **Right — Context Rail**: compact `Waiting on Others` watchlist (sorted by `idleDays` desc, showing who you're waiting on or merge-queue position), `By Repository` horizontal bar breakdown with health indicator dots (click a repo to filter the dashboard), and a collapsed `Drafts` card at the bottom.
- **Responsive collapse**: stacks cleanly to a single column at `1024px` and `390px` with no horizontal overflow.
- **Detail Inspector**: clicking or pressing `enter` on a PR opens a slide-over inspector drawer on desktop (inline expansion on narrow screens) and lazy-loads `/api/pull/...` without shifting the dashboard layout.

### Signal discipline & ergonomics

- **No GitHub noise**: no avatars, no label rainbows, no comment counts—only signals that change a decision.
- **Keyboard**: `j`/`k` move across the active queue, `enter` opens the inspector, `o` opens on GitHub, `r` refreshes, `/` focuses search, `esc` closes inspector or clears filters.
- **URL state**: `?view=all|mine|review&bucket=&q=&repo=&drafts=1`, so any filtered dashboard state is bookmarkable.
- **Stale is visible**: "updated 5m ago" turns amber past `2.5× pollInterval`.
- **Unknown mergeability** renders `merge ?` with a tooltip explaining lazy computation. Never an indefinite spinner.
- **Empty and error states** are defined per widget/panel, not as a blank page.
- **`prefers-color-scheme`** plus a manual toggle; tabular numerals, mono for numbers and PR keys only.

Mounted as a single root Vue island (`DashboardApp`, `client:load`) so global keyboard
navigation, cross-widget filtering, and URL state live in one reactive tree. Internal Vue
components: `AppHeader`, `KpiStrip`, `FilterBar`, `ActionQueue`, `PrCard`,
`WaitingPanel`, `RepoBreakdown`, `DraftsPanel`, `PrInspector`, `WarningStrip`.

## 10. Security

- Bind `127.0.0.1`. Not `0.0.0.0`, not `host: true`.
- Token lives in server memory only. No browser storage, no cookie, no log line.
- Redact the token from any error object before it is logged or serialized.
- `execFile` with an argument array; no shell interpolation, ever.
- Reject cross-origin `POST /api/refresh` requests by checking `Sec-Fetch-Site: same-origin`
  (or a matching loopback `Origin` header).
- No generic proxy route. The only outbound calls are to fixed API paths built from
  validated path segments.
- Server-side HTML escaping is automatic in Astro; no `set:html` anywhere.
- Write `.cache/state.json` atomically (temp file + `rename`) to avoid corruption on exit.

## 11. Testing

The derive layer is the part with real logic, so it gets the real tests.

- **Fixture-driven unit tests** for `derive/`, built from recorded GraphQL responses.
  Mandatory fixtures, taken from today's PRs where one matches and hand-built otherwise:
  - `mergeable: UNKNOWN` with a cached previous value (same `headRefOid` vs. changed `headRefOid`)
  - `statusCheckRollup: null` (no CI at all — verifies `ready` is still reachable)
  - `statusCheckRollup.state: FAILURE` with `hiddenCount > 0` and 0 failing checks in the first 100
  - `reviewDecision: null` with two approvals
  - `mergeStateStatus: BLOCKED` + `reviewDecision: REVIEW_REQUIRED`
  - direct vs. team-only review request
  - auto-merge enabled
  - merge-queue entry
  - conflicting draft vs. draft with changes requested
- **Table tests** for `blockerSummary`, `CheckRun` conclusion mapping, and bucketing
  order — one row per rule, not per scenario, so precedence stays pinned.
- **API tests** with a mocked `fetch`: 304 path, 403 rate-limit path, HTTP 200 GraphQL
  partial `FORBIDDEN`/SSO error, partial section failure, cross-origin `POST /api/refresh`
  rejection, invalid path segment rejection, token never appearing in a response body.
- **Recording script** `scripts/record-fixtures.ts`, gated behind `GHCC_RECORD=1`, so
  fixtures can be refreshed deliberately instead of drifting.
- No test hits the real GitHub API. CI stays hermetic and quota-free.

Per the workspace rules: `npm run lint`, `npm run typecheck`, `npm run test` for every
phase; plus rendered UI checks in the browser from phase 2 onward.

## 12. Phases

Each phase ends in a verifiable state. Stop after each one; nothing later is allowed to
be half-built.

### P0 — Skeleton and live data

Astro SSR + Node adapter, Vue and Tailwind installed, `oxlint`/`oxfmt`/`vitest`
configured. GitHub client with `gh auth token`, health route, raw snapshot route,
in-memory cache with single-flight. No UI beyond a debug dump.

**Verify**: `npm run dev` → `/api/health` reports `vampaz`; `/api/snapshot` returns 13
authored + up to 3 review PRs; killing `gh` auth produces a clear boot error.

### P1 — Derive layer

`PrView`, bucketing, `blockerSummary`, mergeability resolution, rate-limit parsing.
Fixture capture and the full unit-test set from §11.

**Verify**: `npm run test` green; for each of the 13 real PRs, the sentence matches a
manual reading of the PR page.

### P2 — Command-center dashboard

KPI strip, 2-column dashboard layout (`ActionQueue` + `WaitingPanel` / `RepoBreakdown` /
`DraftsPanel`), `PrCard` with segmented CI and diff bars, interactive cross-widget
filtering, keyboard navigation, URL state, header with freshness and rate gauge. No
detail inspector yet.

**Verify**: browser at 1440, 1024, and 390px: 2-column desktop layout and clean stacked
narrow layout with no overflow, clicking KPI tiles and repo bars filters live, focus ring
visible on every card, `j`/`k`/`o` work, filters survive a reload, drafts collapsed by
default. Screenshots captured.

### P3 — Detail inspector and resilience

Slide-over `PrInspector` (inline expand on narrow viewports) with lazy detail fetch,
warning strip, degraded and rate-limited states, 120s polling (60s floor) with
`If-None-Match`, stale timestamps, persisted mergeability keyed by `headRefOid`.

**Verify**: `enter` opens/closes `PrInspector` (slide-over on desktop, inline on narrow);
mock a `403` and confirm the app shows real cached data with a reset time instead of an
error page; disconnect network and confirm staleness handling.

### P4 — Polish

Accessibility pass (roles, live region on refresh, contrast), empty states, auto-merge
and merge-queue display, `README.md` with the one-command startup.

**Verify**: full `npm run lint && npm run typecheck && npm run test`, plus one pass with
a screen reader or the axe DevTools extension.

## 13. Risks

| Risk | Mitigation |
| --- | --- |
| Exact required-reviewer set is unknowable without branch-protection admin rights | Derive from `reviewDecision` + `reviewRequests` + `mergeStateStatus`; link out for the authoritative rule. Never claim "approved, ready" when `mergeStateStatus` is `BLOCKED` |
| Same rate-limit budget as interactive `gh` work | 120s default poll (60s floor), 90s cache TTL, conditional requests, visible gauge for both GraphQL and core buckets, `search` on its own 90s TTL floor |
| Mergeability stays `UNKNOWN` for freshly pushed PRs | `headRefOid`-keyed cache + bounded REST probe + explicit `?` state |
| Check rollup mixes CheckRuns and legacy StatusContexts | Normalize both in the derive layer; repos in this workspace use both |
| `gh` token expires or loses SSO authorization | Detect HTTP `401`/`403`, GraphQL `200` `errors[].type === 'FORBIDDEN'`, and `X-GitHub-SSO` header; surface an actionable message, keep serving cache |
| Query cost grows with PR count | Cap contexts at 100 (consulting `statusCheckRollup.state` only when truncated), paginate at 50, and note where cost sits in the response |

## 14. Settled defaults

Override any of these if needed before P0:

1. **Poll interval**: 120s default, 60s floor; stale threshold at `2.5× pollInterval`.
2. **`review-requested` placement**: same `NEEDS YOU` bucket, tagged `review` (direct)
   or `team review` (team-only); split team reviews out later only if noisy.
3. **Port**: `4321`, override with `PORT`.
