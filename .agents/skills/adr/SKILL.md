---
name: adr
description: Write, retire and re-index architecture decision records in adr/. Use when a durable architectural decision is made, when an ADR is superseded or replaced, when the numbering has holes, or to list the ADRs that currently count.
---

# adr

`adr/` holds architecture decisions only: a platform, a system boundary, a persistence
model, a protocol, or a cross-cutting pattern. Naming choices, local refactors, feature
behaviour, external service quirks and process notes stay in the code, the tests or the
project instructions.

## Tooling

- `sh scripts/adr.sh` — the accepted ADRs, one per line. This is the list to check
  against; it never walks a chain.
- `sh scripts/adr.sh --all` — every ADR with its status.
- `sh scripts/adr.sh --check` — validates numbering, statuses and successors; exits 1 on
  any inconsistency.

## Format

```markdown
# 7. Short title in sentence case

Status: Accepted

## Context

## Decision

## Consequences
```

File names are `adr/NNNN-slug.md`, numbered contiguously from 0001.

## Status

Every ADR carries exactly one of these:

- `Accepted` — in force. Optionally `Accepted (YYYY-MM-DD)`.
- `Superseded by ADR NNNN` — a later decision overrides part of this one.
- `Replaced by ADR NNNN` — a later decision replaces this one entirely.

## Writing a new ADR

1. Check the threshold above. If the decision is evident from the code and its tests, do
   not write an ADR.
2. Take the next number (`sh scripts/adr.sh --all` shows the highest).
3. Write Context, Decision, Consequences. Record the alternatives that were rejected and
   why, since that is what the code cannot show.
4. Run `sh scripts/adr.sh --check`.

## Retiring an ADR

1. Write the new ADR first.
2. Set the old one's status to `Superseded by ADR NNNN` or `Replaced by ADR NNNN`, naming
   the ADR that governs now.
3. Point at the currently accepted ADR, never at an intermediate one. A retired ADR that
   names another retired ADR forms a chain, and `--check` fails on it.
4. Run `sh scripts/adr.sh --check`.

Retired ADRs stay in the folder so the history is readable. `sh scripts/adr.sh` prints
only the accepted ones, so the list to check against stays short.

## Re-indexing

When numbers have holes, renumber to close them: rename the files, update the `# N.`
heading in each, and rewrite every `by ADR NNNN` reference. Then `sh scripts/adr.sh
--check` proves the folder is consistent again.
