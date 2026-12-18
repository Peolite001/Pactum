# Application routing and durable pact URLs (PACT-098 / issue #441)

This document defines the browser route contract for Payment Pacts. A shared or
refreshed link must open the same state without exposing private data.

## Routes

| State | Canonical path | Access | Data shown |
| --- | --- | --- | --- |
| Public invite | `/invite/:inviteId` (`?role=buyer\|seller`) | Public | Invite title, status, expiry and optional role. No private terms, amounts or addresses. |
| Private pact | `/pacts/:pactId` (`?role=buyer\|seller`) | Wallet required | Private pact summary and next step. Nothing is loaded or rendered before a wallet connects. |
| Receipt | `/receipts/:receiptId` | Wallet required | Confirmation time, receipt id and summary. Private evidence stays behind the authenticated delivery endpoint. |
| Profile | `/profile/:address` | Public | Existing reputation dashboard for the address. The host normalises the URL to the legacy `/reputation/:address` path before the dashboard reads it. |
| Profile (legacy) | `/reputation/:address` | Public | Same as profile. Kept for existing callers and shared links. |
| Support entry | `/support` | Public | Form to check a support reference. |
| Support status | `/support/:supportId` | Public | Safe status view only. Never returns pact IDs, parties, amounts, terms, correlation IDs, actors or diagnostics. |
| Demo walkthroughs | `/demo/pacts`, `/demo/pacts/buyer`, `/demo/pacts/seller` | Public | Unchanged simulated demo mode. |
| Mobile flow prototype | `/design/payment-pacts` | Public | Unchanged reference flows, query parameters preserved. |
| Home | `/` | Public | Landing page. |

Unrelated paths still fall back to the landing page, matching previous behavior.
Paths that start with a known route prefix but are malformed return an explicit
invalid state with a stable error code.

## Access and unauthenticated deep links

`resolveRouteGate(route, { walletAddress, authenticated })` returns one of:

- `allowed` — the route is public, or the wallet requirement is met.
- `wallet_required` — a private route was opened without a connected wallet.
- `invalid` — the path or identifier failed validation.
- `not_found` — the path is not a known route.

`PactRoutePage` checks the gate before it calls the data loader. When the gate is
`wallet_required`, the UI shows a connect-wallet message and never loads or
renders pact or receipt details. When a connected wallet disconnects while a
private route is open, the component clears the loaded data and returns to the
same gate.

## Explicit UI states

Every route view covers these states with visible text and accessible roles:

- wallet disconnected (`role="status"`)
- loading (`aria-busy="true"`, `role="status"`)
- ready
- empty / unavailable link (`role="status"`)
- not found (`role="status"`)
- error with retry (`role="alert"`)
- stale with refresh (`role="status"`)
- invalid link with error code (`role="alert"`)

The layout uses wrapping rows and `repeat(auto-fit, minmax(min(220px, 100%), 1fr))`
and collapses to one column at `max-width: 760px`. The loading spinner stops
under `prefers-reduced-motion: reduce`.

## Identifier validation and diagnostics

Opaque IDs use `^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$`. Support references use
`^sup_[A-Za-z0-9]{8,64}$`. Canonical profile addresses use a Stellar public or
contract key (`^[GC][A-Z2-7]{55}$`). The legacy `/reputation/:address` path keeps
accepting any short safe segment for backward compatibility.

Invalid identifiers fail closed with one of these reason codes:

- `INVALID_PATH`
- `INVALID_INVITE_ID`
- `INVALID_PACT_ID`
- `INVALID_RECEIPT_ID`
- `INVALID_ADDRESS`
- `INVALID_SUPPORT_ID`

`toRouteDiagnostic(route)` emits only `{ route, access, hasIdentifier, reason? }`.
It never includes IDs, addresses, paths, query values, terms or signing material.
`AppRouter` logs only this safe diagnostic for invalid links.

## Module boundaries and interface assumptions

- `frontend/src/features/pacts/routing.ts` — pure parser, builders, gate and safe diagnostics.
- `frontend/src/features/pacts/routeFixtures.ts` — deterministic route data fixtures and
  the `RouteDataLoader` interface.
- `frontend/src/features/pacts/PactRoutePage.tsx` — route page and pure route view.
- `frontend/src/features/pacts/PactRoutePage.css` — responsive and accessible styles.
- `frontend/src/router/AppRouter.tsx` — host-level route switch mounted in `main.tsx`.
  It reads the URL on load and on `popstate`, normalises `/profile/:address` to the
  existing dashboard path, and renders `PactRoutePage` for standalone routes. Every
  other path renders the existing `App` shell unchanged.
- `frontend/src/App.tsx` — unchanged; keeps owning the dashboard, demo, design and
  legacy `/reputation/:address` behavior.

PACT-017 and PACT-071 own the future invite, private pact, receipt and support
HTTP contracts. This module does not define or duplicate those endpoints. It
loads data through `RouteDataLoader`; the default `createFixtureRouteLoader()`
returns deterministic fixtures for the documented IDs and `null` for unknown IDs.
Callers can inject an HTTP-backed loader without changing the route or view
contract. Unknown identifiers render the explicit empty state.

The support status fixture follows `docs/payment-pacts/support-lookup.md` and
contains only the public fields: `supportId`, `status`, `transactionStatus`,
`failureCategory`, `retryable`, `safeMessage`, `createdAt` and `updatedAt`.

## Compatibility

- `/reputation/:address` still opens the reputation dashboard and still accepts legacy input.
- `/profile/:address` is also supported and normalised to `/reputation/:address` for the
  existing dashboard. The `App` shell itself is not modified.
- `/demo/pacts/...` and `/design/payment-pacts` render the unchanged `App` shell.
- Unknown paths still show the landing page.
- Leaving a standalone route with **Back to Pactum** writes `/` so a reload does not reopen
  the previous pact link.

## Tests

- `frontend/src/features/pacts/routing.test.ts` — parsing, builders, validation,
  access gates, diagnostics redaction and fixture loader behavior.
- `frontend/src/features/pacts/PactRoutePage.test.tsx` — deterministic markup for every
  route state and responsive CSS rules.
- `frontend/src/features/pacts/PactRoutePage.interaction.test.tsx` — real DOM check that
  private route data is not loaded while the wallet is disconnected.
