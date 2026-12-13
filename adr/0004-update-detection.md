# 4. Detect deployed revisions from a long-lived page

Status: Accepted

## Context

A home-screen application or browser tab can remain alive across deployments. Static
hosting cannot replace the JavaScript already running in that document, and repeatedly
reloading against a stale deployment would disrupt reading.

## Decision

- Publish a revision identifier in both the application bundle and `version.json`.
  CI derives it from the source revision; local builds use a timestamp.
- When the document becomes visible again or returns from the back/forward cache,
  compare the deployed identifier with the running bundle. Throttle these checks and
  request the version file without using the browser's HTTP cache.
- Before reloading for a different identifier, remember that target in session storage.
  Suppress another reload for the same remembered target.
- If the target cannot be remembered, skip automatic reload. Offline requests, unsuccessful
  HTTP responses, and invalid version payloads leave the current document running.

## Consequences

A returning reader can receive a new deployment without a polling timer. The session
marker prevents repeated attempts for the last target identifier; it is not a history
of every attempted revision. Storage failure favors keeping the running page over an
unguarded reload.

## Implementation

[Build identifier and version file](../vite.config.ts) and
[client update protocol](../src/update.ts).
