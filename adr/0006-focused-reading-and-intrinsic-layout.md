# 6. Focused reading and intrinsic layout

Status: Accepted

Supersedes ADR 0005

## Context

The reader primarily uses mobile Safari and frequently changes the source order.
Displaying several independent sources on a desktop makes the reading view less
focused. A redesign must retain every action, avoid device-width breakpoints, and
support current Safari, Chrome, and Firefox.

## Decision

- The default reading layout displays the selected source. Its ranked articles use
  an intrinsic auto-fit grid, with subgrid aligning titles, descriptions, and metadata.
  The page remains the scrolling surface. Article order follows DOM order in both
  one- and two-track layouts.
- The optional side-by-side layout preserves the consecutive-source window from
  ADR 0005. Capacity uses the deck's content width and the registered `--column-min`
  length. Selecting a source updates the selected tab even if it is already visible.
  Switching layouts preserves the selected source and URL hash.
- The layout preference is a cookie, using the existing synchronization and reset
  mechanism. A missing or unrecognized value selects the focused layout. Existing
  source order, enabled states, reading history, and other preferences are preserved.
- The source dock remains reachable at the bottom, follows saved source order, and
  retains auto-hide behavior. A Sources action opens management directly. Each source
  also retains its context-specific settings action and gains an explicit refresh
  control. Source tabs are reused when preferences change to retain keyboard focus.
- Source management retains the shared scroll surface and native Sources/Settings
  disclosures. Opening Settings aligns it beneath the Sources header; scrolling back
  reveals sources, and closing Settings restores the previous source position.
  Filtering disables reorder, and filter buttons do not act as drag handles.
- Statistics retain all counters, periods, averages, libraries, group totals, and
  source totals. Summaries and native disclosures replace dense tables. Calendar
  periods remain distinct from temperature's exponential decay windows.
- Layout uses grid, subgrid, flexbox, intrinsic sizing, and safe-area insets. No
  viewport-width, viewport-height, or container-size breakpoints select layouts.
  Native dialogs, `@starting-style`, discrete transitions, and motion preferences
  provide feedback in current browsers. Reduced motion removes decorative movement.
- New-item entrance and highlight animations begin only when the item enters view,
  staggered in reading order within each arriving group. Seen, read, and blocked
  entries do not replay them. A newly seen item stays bold throughout its source
  visit; returning to the source clears that cue for previously seen items. This
  distinction remains visible with reduced motion and is independent of read state.
- The loading, caching, scroll restoration, source transition, and synchronous FLIP
  reorder decisions retained in ADR 0005 continue to apply.

## Consequences

Mobile and desktop share one source-focused reading flow. Readers who want several
sources visible retain that option. Manual ordering stays close to the feed, and
statistics can be inspected without forcing wide tables onto a phone.
