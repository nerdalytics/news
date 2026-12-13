# 1. Hosted sources are fetched by GitHub workflows

Status: Accepted

## Context

TheNews is a static application. Some sources can be fetched directly by the browser;
others require credentials or an acquisition step outside the browser.

## Decision

- Keep browser-compatible sources direct. Acquire other sources in scheduled GitHub
  Actions workflows, with provider credentials confined to those workflows.
- Publish each hosted source as a static `feed.json` on its `data-<source>` branch.
  The browser reads the snapshot through the shared hosted-source adapter.
- Fetch and validate before publishing. Replace the data branch with a new root commit
  only after successful acquisition, preserving the last published snapshot on failure.
- Validate the snapshot again at the browser boundary. Use its generation time for
  availability, separately from the time the browser downloaded or cached it.
- A transient network failure retains the last known generation time. Missing, invalid,
  or stale feed content can invalidate availability; retained timestamps still age.

## Consequences

Scheduled acquisition supplies sources without introducing an application server or
sending provider credentials to the reader. Each data branch has bounded reachable
history instead of accumulating feed snapshots. GitHub's retention of unreachable
objects is outside this publication mechanism.

Feeds are snapshots rather than a live proxy. The producer's generation time and the
browser's cache time remain separate signals.

## Implementation

[Publication workflow](../.github/workflows/hosted-source.yml),
[producer validation](../scripts/hosted/lib.mjs),
[browser adapter](../src/sources/hosted.ts), and
[availability state](../src/availability.ts).
