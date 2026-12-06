# ghcc — Remaining Work Plan

Status: consolidated 2026-12-06. Replaces the earlier `PLAN.md` (v1 design doc),
`UX_PLAN.md`, and `COMMAND_CENTER_PLAN.md`; those originals remain in git history.
This file contains only work that is still outstanding. Before consolidation, shipped
items were verified against `src/` and removed: Command Center Groups 1–3, UX slices
1–2, Phase 0 read-only mode, and UX item 30 (KPI tooltips).

Suggested order: A1 → A2 → A3 → A4, then the B backlog. Slices are independent; each
one ships as its own verified commit.

Validation for every slice:

```sh
npm run lint && npm run format:check && npm run typecheck && npm run test
npm run test:e2e   # when queue or inspector behavior changes
```

Plus rendered UI checks at 1440px, 820px, and 390px in the running app.

## A. UX review — remaining slices

Item numbers match the original UX review for traceability.

### A1. Slice 3 — Scannability and density

- [ ] **8. Tag cap and color semantics.** Cap visible card tags at about four with a
  `+N` overflow; give each tag meaning a distinct hue/icon. Amber currently carries
  five meanings (flaky CI, overlaps, unresolved threads, review-requested, stale).
  Ref: `PrCard.vue:36-116`. Done when a 12-tag card renders ≤4 tags plus overflow and
  the colors disambiguate the meanings.
- [ ] **11. One vocabulary.** Unify re-run naming (three variants:
  `PrCard.vue:871`, `PrInspectorBody.vue:1534,1574`), "Action Queue" vs "Filtered
  Queue" (`ActionQueue.vue:444-459`), KPI "CI Health" vs the "Failing CI" chip
  (`KpiStrip.vue:65` vs `FilterBar.vue:225`), and the ellipsis glyph meaning popover
  vs modal (`PrCard.vue:336-356`). Produce a vocabulary table first, then apply it
  everywhere.
- [ ] **12. Consolidated error groups.** Replace up to six stacked `role="alert"`
  paragraphs per card with one expandable group anchored to the originating control
  (inspector currently has 12 alerts). Refs: `PrCard.vue:391-413`,
  `PrInspectorBody.vue:151-168`.

### A2. Slice 4 — Accessibility

- [ ] **13. Menu keyboard pattern** (or drop `role="menu"`) in LabelPicker,
  SnoozePicker, and ReviewerPicker, which have Esc only and no arrow-key handlers.
  Replicate the working pattern in PrCard's more-menu and MergeControl.
  Refs: `LabelPicker.vue:118-137`, `SnoozePicker.vue:62-95`,
  `ReviewerPicker.vue:85-101`.
- [ ] **14. Command palette keyboard support.** Add `aria-activedescendant` and
  Home/End/PageUp/PageDown (`CommandPaletteDialog.vue:33-64`); evaluate typo
  tolerance in ranking (`command-palette.ts:46` is substring-only).
- [ ] **15. Modal focus traps and background `inert`** for MergeConfirmDialog,
  MermaidFullscreenDialog, and ShipRadarDialog (only PrInspector uses `:inert`).
- [ ] **16. Contrast.** Fix remaining white-on-`--accent-blue` usages (dark accent
  `#60a5fa` ≈ 2.5:1) and any light-mode red-on-red text below 4.5:1. The light accent
  token has already moved to `#1d4ed8`; audit the remaining usages in FilterBar,
  PresetPicker, WaitingPanel sync hover, and CiOutageBanner hover.
- [ ] **17. Touch targets.** Audit and fix remaining under-sized controls: inspector
  check re-run/logs buttons, thread buttons, and picker close buttons. Some inspector
  controls already use `--target-size`; cover what is left.
- [ ] **18. Wrong semantics.** Card trigger's `aria-expanded` expresses selection
  (`PrCard.vue:31`); WarningStrip wraps N rows in one `role="alert"`
  (`WarningStrip.vue:2`); PresetPicker has `menuitem`s outside any menu
  (`PresetPicker.vue:63-82`).
- [ ] **19. Live-region discipline.** Announce only when a poll actually changed
  something; today every poll announces (`use-dashboard-state.ts:918`). Add
  load/empty transitions and bulk-selection counts.
- [ ] **20. Focus restoration.** Restore focus after merge (currently falls to
  `<body>`), after bulk clear, and on click-outside picker closes
  (`ReviewerPicker.vue:325-345` restores only via Esc/close-button paths).
- [ ] **21. Reduced motion.** Honor `prefers-reduced-motion` in KpiStrip, FilterBar,
  ReadyPanel, WaitingPanel, and BulkActionBar transitions. It is already honored in
  global.css, AppHeader, PrInspector, and PrInspectorBody.
- [ ] **22. Tablist overflow cue** on touch: hidden scrollbars plus a fade mask only
  today (`PrInspectorBody.vue:2993-3005`); add an explicit overflow affordance.

### A3. Slice 5 — Discoverability and consistency

- [ ] **9. Header consolidation** (decision resolved: keep KPI tiles in place).
  Finish moving rate/quota status to one home; it is still split between the header
  gauges (`AppHeader.vue:53`) and the Settings quota block
  (`AppHeader.vue:282-291`). `WarningStrip` no longer reports quota, so only these
  two surfaces remain.
- [ ] **10. Jargon pass.** Replace or explain "merge ?" (`PrCard.vue:111`),
  "bypass" (`PrCard.vue:351`), "CI/conf · rev · pend" (`KpiStrip.vue:19-20`),
  "Arm when green", "Blast Radius", "Missions", "Ship Radar", "Partial GraphQL",
  "Cached Merge" (`WarningStrip.vue:107-110`), and "queue #n". Move tooltip-only
  explanations inline or into the inspector.
- [ ] **23. Enter handling.** Own Enter in the global keydown handler so it opens the
  focused card's inspector regardless of where focus sits. Today it works only via
  native button activation after `j`/`k`. Document `?` and Shift+X in the
  shortcuts popover (`DashboardApp.vue:442,515-517`).
- [ ] **24. Hidden-feature discoverability.** Make always-visible-but-muted or add a
  one-time hint for the snoozed checkbox, Missions toggle, rate gauges, PWA install,
  and BulkActionBar's shape-shifting capability set. Refs:
  `FilterBar.vue:72-119`, `AppHeader.vue:53,246`, `BulkActionBar.vue:52-97`.
- [ ] **25. Shortcut scoping.** `j/k/p/z/x/o` resolve against the last-navigated card
  even when focus is in a banner or the card is filtered out. Scope them to the
  focused/visible card (`DashboardApp.vue:1874-1914`).
- [ ] **26. Theme affordance.** The header sun/moon icon reads as a toggle but opens
  Settings (`AppHeader.vue:129-134`). Make it toggle the theme or change the icon.
- [ ] **27. Invisible intelligence.** Explain the smart default tab
  (`PrInspectorBody.vue:1132-1148`); give Timeline "Last 5" an expansion affordance
  (:963); disclose hidden check counts inline instead of tooltip-only
  (`PrCard.vue:955-972`).
- [ ] **28. Presets.** Indicate the applied preset and add undo for delete
  (`PresetPicker.vue:73-80`).
- [ ] **29. Silent no-ops.** Clicking the active DraftToggle side
  (`DraftToggle.vue:73-77`), blocked merge buttons whose only explanation is a
  tooltip (`MergeControl.vue:148-155`), and swallowed clipboard failures
  (`PrInspectorBody.vue:1694-1696`) must give feedback.

### A4. Slice 6 — Product

- [ ] **31. Deep links.** Sync the open PR and bulk selection into the URL; today
  only the eight filter params exist (`use-url-state.ts:127-150`).
- [ ] **32. 768–1023px hybrid band.** The mobile section switcher
  (`DashboardApp.vue:2345`) and the desktop dialog inspector (≥768px via
  `isDesktop`, :1945) are active at the same time. Pick one responsive model per
  band.
- [ ] **33. Notification backlog.** Events beyond the 3-cap are dropped
  (`use-notifications.ts:78-84`); make RecentChangesStrip "Clear" recoverable
  (`RecentChangesStrip.vue:24`).
- [ ] **34. Team reviewers.** The payload supports `addTeams`/`removeTeams`
  (`ReviewerPicker.vue:154-155`) but the UI never emits them (:368-376).

## B. Command Center backlog (Group 4)

The earlier Groups 1–3 are implemented and removed from this plan.

- [ ] **Local git and worktree bridge.** Map open PR branches to local
  checkouts/worktrees in a configured workspace root; show local dirty status with
  one-click IDE open, worktree creation, or local rebase.
- [ ] **Pluggable agent dispatch.** Trigger local CLI/agent workflows from a PR card
  (investigate failing CI, pre-review diff, resolve conflict) and surface run status
  on the card.
- [ ] **CI and cycle-time flight recorder.** Persist lightweight historical snapshot
  metrics (SQLite or JSONL) for 7-day CI health sparklines, time-to-first-review
  trends, and aging PR reports.
- [ ] **Zen Triage Mode.** Full-focus single-PR keyboard loop for `Needs You`
  (`a` approve, `m` merge, `r` rerun CI, `z` snooze, `Space` next) ending in
  Inbox Zero.
