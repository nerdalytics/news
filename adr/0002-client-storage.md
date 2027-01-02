# 2. Client storage is best-effort

Status: Accepted

## Context

TheNews has no account service. Reading state and preferences belong to the browser
profile, while feeds can be fetched again. Persistence can fail or contain data from an
older application version.

## Decision

- Keep preferences and reading state on the client, without server synchronization.
  Maintain working state in memory and treat persistence as best-effort.
- Read startup preferences synchronously from cookies so the initial theme and settings
  are available during startup. Larger collections, activity, and cached feeds use
  local storage behind their owning modules.
- Model read, hidden, and seen state explicitly. Browser link styling cannot represent
  these separate application states or the reader's explicit mark-unread action.
- Keep URL histories bounded and apply each module's parsing and defaulting rules when
  restoring stored data. Cookie encodings and individual collection limits remain
  implementation details.
- Synchronize cookie preferences through Cookie Store change events where supported.
  Local-storage events reload blocked hosts, favorites, and per-source blocklists.

## Consequences

Preferences and reading history remain specific to this browser. The application does
not require an account or a synchronization service. Local-storage readers and writers
contain access failures, allowing their in-memory state to continue.

A denied preference write leaves the setting active in memory and lets other settings
in the same update persist. Subscribers still receive that update. Live cookie
synchronization depends on Cookie Store support. Explicit backup restoration checks
that preferences were saved and reports an error if it cannot complete.

## Implementation

[Settings](../src/settings.ts), [cookies](../src/cookies.ts),
[URL histories](../src/url-list.ts), [seen state](../src/reading/seen-by-source.ts), and
[feed cache](../src/cache.ts). These modules and their tests define the stored formats;
the ADR does not duplicate those formats or claim complete validation of every payload.
