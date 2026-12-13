# 3. Isolate platform-specific external navigation

Status: Accepted

## Context

External-browser hand-off from an iOS home-screen session couples the application to
platform detection and a URL scheme. Keeping that dependency in one adapter limits the
places that must change if the platform integration changes.

## Decision

- Route explicit external-browser requests through `openInBrowser` in one platform
  adapter, keeping platform detection and URL construction out of source adapters and
  interaction handlers.
- In a session detected through `navigator.standalone`, the adapter assigns an
  `x-safari-` URL. Otherwise it calls `window.open` with a new-tab target and `noopener`.
- Invoke this adapter only for the explicit external-browser operation. Ordinary links
  use standard navigation rather than depending on this platform integration.

## Consequences

The platform detection and URL-scheme dependency are confined to one helper. That
helper has no hand-off confirmation or fallback, so the iOS behavior remains a device
verification concern. Its integration contract does not establish that every link in
a home-screen session opens in Safari.

## Implementation

[External-browser adapter](../src/ui/open.ts) and
[its caller](../src/ui/deck.ts).
