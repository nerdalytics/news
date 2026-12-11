# 13. Theme and splash render before the stylesheet

Status: Accepted (2026-12-11)

## Context

`index.html` carries an inline script and an inline style block ahead of `/src/styles.css`.
A reader who reloads mid-session would otherwise see a flash of the wrong theme, and the
splash would appear only after the stylesheet arrives.

## Decision

- The inline script reads the `thenews_theme` cookie and sets `data-theme` on the document
  element before the first paint, so the page never paints in the wrong theme.
- The inline style block holds only the theme colors and the splash, which is all that
  renders before `/src/styles.css` loads.

## Consequences

The first paint costs a few hundred bytes of inline CSS and one inline script. The two
must stay free of anything the stylesheet already provides, or the page pays for it twice.
