# ghcc UX Improvement Plan

Status: **approved for execution, slice by slice** (2026-12-05)
Source: full-project UX review — three deep code analyses (~23k lines of UI code read in full) plus live-app inspection with real data (82 shown / 134 open PRs) at 1440px, 820px and 390px, exercising the inspector, command palette, settings and bulk selection. Every load-bearing claim was then re-verified against the code: 5 corrections, 3 merges, 0 retractions.

Limits of the review: visual assessment came from DOM/text extraction and design tokens, not pixel review; headless keyboard routing made two interaction checks (palette open, bulk bar) inconclusive, so those rest on code analysis.

## Strengths to preserve

Do not regress these while fixing the items below:

- Explicit finite state machines for every async action (`use-dashboard-state.ts:39-377`).
- Strong ARIA foundations: global polite live region, skip link, landmarks, tablist with roving tabindex, `aria-pressed`/`aria-expanded`/`aria-controls` on toggles and popovers, `<progress>` + aria-label busy states.
- Non-flicker refresh: stale-while-revalidate polling, ETag/304 silence, `preserveExisting` inspector refetch, fingerprint-gated reconcile (`use-dashboard-state.ts:787-805, 840-935`).
- Escape-hatch empty states ("Show N snoozed", "View N ready to merge", "View N waiting", `ActionQueue.vue:25-50`).
- SSR shell: `client:load` server-renders header, KPI tiles and the loading line — first paint is **not** blank.
- Correct menu keyboard pattern already exists in PrCard's more-menu and MergeControl (`PrCard.vue:727-768`, `MergeControl.vue:312-345`) — the fix for item 13 is to replicate it, not invent it.

## P0 — Trust & correctness

1. **Loading & failure states.** Add skeleton placeholders for the queue list; add a distinct "failed to load — Retry" state so a failed _first_ fetch never renders the Inbox Zero / "queue is clear" empty state. Refs: `DashboardApp.vue:156`, `use-dashboard-state.ts:926`, `ActionQueue.vue:467`. Verify: stop the server, reload, confirm the failure state; restart, confirm skeletons on cold load.
2. **Toasts + undo.** Minimal toast system with Undo for reversible actions (snooze, pin, draft toggle, bulk snooze — which today applies an invisible "until next push / 2h fallback" policy, `DashboardApp.vue:1575-1578`); post-merge affordance ("View merged PR on GitHub") since merge success currently just removes the card (`use-dashboard-state.ts:1777-1786`). Verify: snooze → undo restores; merge shows the follow-up link.
3. **Bulk pre-flight + per-item failures.** Pre-run summary ("Sync 4 of 7 selected — 3 already up to date"); expandable per-item failure list with retry instead of first-error-only. Refs: `DashboardApp.vue:1444-1487` (eligibility filter + unconditional `clearBulkSelection()`), `BulkActionBar.vue:18-60`. Verify: mixed selection shows the summary before running; a forced failure lists every failed PR.
4. **Esc scoping.** Esc = dismiss/close only (inspector → selection → popovers). Filter reset becomes its own command; fix the palette entry that advertises `shortcut: 'Esc'` for "Reset all filters" (`DashboardApp.vue:1925`, chain at :2065). Verify: Esc with the inspector open never wipes filters.
5. **Offline copy by status class.** 429/500 responses must not read "Local ghcc server unreachable" (`use-dashboard-state.ts:885-886`). Verify: force a 429 and a 500; check the strip copy.
6. **Merge dialog Esc guard.** `onCancel` guards `isMerging` (`MergeConfirmDialog.vue:231`) but `onDialogClose` (:220-227) does not, so Esc dismisses mid-merge while controls are disabled. Verify: press Esc during merge.
7. **Outage dismissal.** Session-scoped dismissal keyed by `${id}::${affectedPrKeys.join(',')}`, so an outage resurfaces when its affected PR set changes. A dismissed row stays visible as a muted note reading "— hidden until you show it." with a Show button. Verify: dismiss, change the affected set, confirm the outage resurfaces; Show restores it immediately.

## P1 — Scannability & density

8. **Tag cap + color semantics.** Cap visible card tags (~4 + "+N"); give each meaning a distinct hue/icon — amber currently carries five meanings (flaky CI, overlaps, unresolved threads, review-requested, stale). Ref: `PrCard.vue:36-116`. Verify: a 12-tag card renders ≤4 + overflow; colors disambiguate.
9. **Header consolidation.** One home for rate/quota status (currently three: header gauges `AppHeader.vue:53`, WarningStrip, Settings popover `AppHeader.vue:263-291`). Evaluate moving KPI tiles out of the 159px / 29-button header into the main column — **design decision needed before executing**.
10. **Jargon pass.** "merge ?" (`PrCard.vue:107`), "bypass" (:350), "CI/conf · rev · pend" (`KpiStrip.vue:19-20`), "Arm when green", "Blast Radius", "Missions", "Ship Radar", "Partial GraphQL", "Cached Merge" (`WarningStrip.vue:107-110`), "queue #n". Move tooltip-only explanations inline or into the inspector (tooltips are unavailable on touch and for screen readers).
11. **One vocabulary.** Re-run naming (three variants: `PrCard.vue:871`, `PrInspectorBody.vue:1534, 1574`); "Action Queue" vs "Filtered Queue" (`ActionQueue.vue:444-459`); KPI "CI Health" filtering to a "Failing CI" chip (`KpiStrip.vue:65` vs `FilterBar.vue:225`); ellipsis glyph meaning popover vs modal (`PrCard.vue:336-356`). Produce a vocabulary table, then apply it everywhere.
12. **Consolidated error groups.** One expandable error group per card/inspector anchored to the originating control, instead of up to six stacked `role="alert"` paragraphs (`PrCard.vue:391-413`, `PrInspectorBody.vue:151-168`).

## P2 — Accessibility

13. **Menu keyboard pattern** (or drop `role="menu"`) in LabelPicker / SnoozePicker / ReviewerPicker — they have 0 arrow-key handlers vs PrCard/MergeControl's correct implementation. Refs: `LabelPicker.vue:118-137`, `SnoozePicker.vue:62-95`, `ReviewerPicker.vue:85-101`.
14. **Command palette**: add `aria-activedescendant` + Home/End/PageUp/PageDown (`CommandPaletteDialog.vue:33-64`); evaluate typo tolerance in ranking (`command-palette.ts:46` is substring-only).
15. **Modal focus traps + background `inert`** for MergeConfirmDialog / MermaidFullscreenDialog / ShipRadarDialog (only PrInspector uses `:inert`, `PrInspector.vue:9`).
16. **Contrast**: white on `--accent-blue` (`#60a5fa` in dark) ≈ 2.5:1; light-mode red-on-red-bg ≈ 4.4:1 at 0.68-0.75rem. Refs: `global.css:28-34` + usages in FilterBar badge, PresetPicker save button, WaitingPanel sync hover, CiOutageBanner hover.
17. **Touch targets**: apply `--target-size` (`global.css:39`) to inspector check rerun/logs buttons, thread buttons and picker close buttons (currently ~24-30px: `PrInspectorBody.vue:1938-1966, 2410-2420, 2495-2505`).
18. **Wrong semantics**: card trigger's `aria-expanded` expresses selection (`PrCard.vue:31`); WarningStrip wraps N rows in one `role="alert"` (`WarningStrip.vue:2`); PresetPicker has `menuitem`s outside any menu (`PresetPicker.vue:63-82`).
19. **Live-region discipline**: announce only when a poll actually changed something (`use-dashboard-state.ts:918` announces every poll); announce load/empty transitions and bulk-selection counts.
20. **Focus restoration**: after merge (focus falls to `<body>`), after bulk clear, and on click-outside picker closes (`ReviewerPicker.vue:325-345` restores only via Esc/close-button paths).
21. **Reduced motion**: honor `prefers-reduced-motion` in KpiStrip / FilterBar / ReadyPanel / WaitingPanel / BulkActionBar transitions (already honored in `global.css`, AppHeader, PrInspector, PrInspectorBody).
22. **Tablist overflow cue** on touch: hidden scrollbars + fade mask only (`PrInspectorBody.vue:2993-3005`).

## P3 — Discoverability & consistency

23. **Enter handling**: own Enter in the global keydown handler (open the focused card's inspector). Today it works only incidentally via native button activation after `j`/`k` focus, and does nothing when focus sits elsewhere; document `?` and Shift+X in the shortcuts popover (`DashboardApp.vue:442, 515-517`).
24. **Hidden-feature discoverability**: snoozed checkbox, Missions toggle, rate gauges, PWA install, and BulkActionBar's shape-shifting capability set all appear conditionally (`FilterBar.vue:72-119`, `AppHeader.vue:53, 246`, `BulkActionBar.vue:52-97`). Make always-visible-but-muted, or add a one-time hint.
25. **Shortcut scoping**: `j/k/p/z/x/o` resolve against the last-navigated card even when focus is in a banner or the card is filtered out of view (`DashboardApp.vue:1874-1914`). Scope to the focused/visible card.
26. **Theme affordance**: the header sun/moon icon reads as a toggle but opens Settings (`AppHeader.vue:129-134`). Make it toggle, or change the icon.
27. **Invisible intelligence**: explain the smart default tab (`PrInspectorBody.vue:1132-1148`); give Timeline "Last 5" an expansion affordance (:963); disclose hidden check counts inline instead of tooltip-only (`PrCard.vue:955-972`).
28. **Presets**: indicate the applied preset; add undo to delete (`PresetPicker.vue:73-80`).
29. **Silent no-ops**: clicking the active DraftToggle side (`DraftToggle.vue:73-77`), blocked merge buttons whose only explanation is a tooltip (`MergeControl.vue:148-155`), swallowed clipboard failures (`PrInspectorBody.vue:1694-1696`).
30. **KPI tooltips** restate visible sublabel text (`KpiStrip.vue:12, 30, 45, 62`) — remove or differentiate.

## P4 — Product ideas (schedule separately)

31. **Deep links**: URL-sync the open PR and bulk selection (only 8 filter params exist today, `use-url-state.ts:127-150`); high value for a team tool.
32. **768-1023px hybrid band**: the mobile section switcher (`DashboardApp.vue:2345`) and the desktop dialog inspector (`isDesktop` at ≥768px, :1945) are active simultaneously — pick one responsive model per band.
33. **Notification backlog**: events beyond the 3-cap are dropped (`use-notifications.ts:78-84`); make RecentChangesStrip "Clear" recoverable (`RecentChangesStrip.vue:24`).
34. **Team reviewers** in ReviewerPicker: payload supports `addTeams`/`removeTeams` (`ReviewerPicker.vue:154-155`) but the UI never emits them (:368-376).

## Execution slices

| Slice                                | Items         | Acceptance criteria                                                                                                                                                                                                       |
| ------------------------------------ | ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1 — State trust (shipped 2026-12-05) | 1, 4, 5, 6, 7 | Failed first load shows Retry, never "Inbox Zero"; Esc never wipes filters while inspector/selection open; 429/500 copy distinct from offline; Esc blocked during merge; outage dismissal sticks with a note.             |
| 2 — Feedback (shipped 2026-12-05)    | 2, 3          | Undo restores snooze/pin/draft; bulk runs show a pre-flight eligibility summary and a per-item failure list with retry; merge shows a follow-up link.                                                                     |
| 3 — Scannability                     | 8, 11, 12     | Cards show ≤4 tags + overflow with distinct hues; one vocabulary table applied across surfaces; error groups consolidated per control.                                                                                    |
| 4 — Accessibility                    | 13-22         | Menu keyboard pattern in all three pickers; palette activedescendant + paging keys; modal traps + inert; contrast and target-size fixes; live-region discipline; focus restoration; reduced motion; tablist overflow cue. |
| 5 — Discoverability                  | 9, 10, 23-30  | Enter owned globally; hidden features discoverable; shortcuts scoped; jargon pass shipped; presets show active state; no silent no-ops. (Item 9 needs the header/KPI design decision first.)                              |
| 6 — Product                          | 31-34         | Deep links for PR + selection; one responsive model per band; notification backlog; team reviewers.                                                                                                                       |

## Phase 0 — Read-only mode toggle (shipped 2026-12-05)

User idea, executed before slice 1: a read-only toggle in the top header bar keeps the app read-only while the agent works, so no click can write to the real GitHub repos.

- `useReadOnly()` composable (`src/composables/use-read-only.ts`): default ON, persisted in `sessionStorage` as `ghcc:read-only` (`'1'`/`'0'`), hydrated in `onMounted` (SSR-identical initial value). `DashboardApp` owns the state and passes `:read-only` props down — house pattern, no provide/inject.
- Header toggle: `header-btn` with a dynamic Carbon `locked`/`unlocked` icon and `Read-only`/`Writes on` label, `aria-pressed` + active styling + dynamic title; icon-only at ≤639px (label hidden, button stays visible).
- Disabled while ON: MergeControl (merge + method caret), Update branch / sync, Draft toggle, Mark ready, Labels picker, Reviewers picker, Rerun failed checks (card, inspector, per-job), Arm/disarm auto-merge, quick-review submit, thread resolve + send reply, bulk sync/rerun/draft, and the palette write commands (`active:sync/rerun/merge/draft`, `bulk:sync-visible/rerun-visible`) rendered `aria-disabled` and guarded in `executeCommand`.
- Still enabled: pin/snooze/triage (local state), refresh, filters, search, KPI tiles, selection, inspector, tabs, presets, app commands.
- Tests: `use-read-only.spec.ts`, AppHeader toggle test, `CommandPaletteDialog.spec.ts` disabled-command test, DashboardApp default-ON wiring test; e2e runs writes-enabled via a Playwright `addInitScript` fixture that seeds `sessionStorage`, since `storageState` cannot carry sessionStorage.

## Validation gate (every slice)

```sh
npm run lint && npm run format:check && npm run typecheck && npm run test
npm run test -- <touched spec files>
npm run test:e2e   # when queue/inspector behavior changes
```

Plus rendered UI checks at 1440px, 820px and 390px in the running app (inspector, palette, bulk bar, pickers), per the repository's web-UI validation rules.

## Session working rules (every slice)

Guarantees for the execution phase, on top of the completion gate and the repo's git policy.

### Git — no commit mistakes

- Stage explicit paths only (`git add UX_PLAN.md <slice files>`); never `git add -A` or `git add .`, so in-flight files never slip into a commit.
- Before committing: review `git diff --cached --stat` (full diff when small), confirm the branch and push destination, and pass the validation gate above.
- After committing: verify with `git show --stat HEAD` and `git status` — the commit contains exactly the intended files, and in-flight changes are still intact.
- Keep the plan honest: when a slice shifts the line numbers the plan cites, update those references in the same commit.
- No merges, rebases, or pushes unless asked. Direct `master` commits are authorized for ghcc; commit hooks always run.

### App — no accidental writes

The app is connected to real repositories, so every mutating click is a real operation there. Default is zero writes: the repositories are read-only for the agent unless a write is announced first.

- The header read-only toggle (Phase 0) is the physical enforcement: it stays ON while the agent works, so every git-write button is disabled and a stray click cannot write. Turn it OFF — announced in chat — before a demo batch that needs writes; the tripwire below still applies.

- Mutating buttons (they write to GitHub): Confirm merge / Confirm squash and merge, Update branch, Draft toggle, Labels, Reviewers, Rerun failed checks, Arm auto-merge, Submit review, Resolve/reply threads, Triage — plus their bulk-bar and palette-command equivalents. Everything else (Refresh, filters, search, KPI tiles, inspector, tabs, palette browsing, settings, picker open/close, snooze/pin) only reads or changes local state.
- Never click a mutating button unless the click is announced in chat first (e.g. "clicking Confirm squash and merge on #123"). When in doubt, don't click.
- The merge dialog's Confirm button is the only path to a merge: don't open the dialog unless a merge is intended; opening it and closing it with Esc is read-only.
- Click by fresh snapshot refs, never by coordinates — exact targets, no mis-hits.
- Tripwire after every click batch: `network.list` must show only `GET *` and `POST /api/refresh`. Any other POST means a write happened — report it in the same turn with its repair cost (draft/labels/reviewers undoable; merge needs a revert; update-branch is not undoable).
- Fingerprint the touched state before and after a demo batch (KPI numbers, PR count, the PRs' states) and compare — zero drift means zero writes.

## Decisions (resolved 2026-12-05)

- **Item 9**: keep KPI tiles in place; consolidate the three rate/quota displays (header gauges, WarningStrip, Settings popover) into one home.
- **Item 2**: new `ToastStack` component + composable with an explicit FSM, consistent with repo conventions.
- **Item 13**: complete the menu keyboard pattern in LabelPicker / SnoozePicker / ReviewerPicker, replicating PrCard/MergeControl.
- **Slice ordering**: unchanged; slice 2 (items 2, 3) is next and unblocked.
