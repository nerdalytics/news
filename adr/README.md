# Architecture decisions

Only architectural decisions belong in this catalogue: system boundaries, persistence,
platform integration, and deployment mechanisms. Each record identifies a technical
constraint, the chosen approach, and its consequences. Product, business, visual-design,
and detailed interaction decisions are outside this catalogue's scope.

| ID | Architectural choice |
| --- | --- |
| [0001](0001-hosted-sources.md) | Scheduled acquisition and static publication of hosted feeds |
| [0002](0002-client-storage.md) | Browser-local persistence and its failure policy |
| [0003](0003-ios-web-app.md) | A single adapter for platform-specific external navigation |
| [0004](0004-update-detection.md) | Revision checks for long-lived static clients |

## Stable identifiers

Former records 0005 and 0006 were removed because they described nonarchitectural
behavior. Their identifiers stay retired; future records continue after 0006 rather
than renumbering existing records or reusing an ID. The earlier records remain in Git
history.

## Maintenance

Use `npm run adr` to list accepted records and `npm run adr:check` to validate their
metadata. IDs must be unique and positive; gaps are allowed. Keep the existing
`Accepted`, `Superseded by ADR NNNN`, and `Replaced by ADR NNNN` status forms. A retired
record points to an accepted successor that names it back with `Supersedes ADR NNNN`
or `Replaces ADR NNNN`; historical context and decision text may remain.

The check validates identifiers, statuses, and links. Architectural scope and agreement
with the implementation require review; passing the check does not establish either.
