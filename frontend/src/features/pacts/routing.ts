/**
 * Durable application routing for Payment Pacts (PACT-098 / issue #441).
 *
 * This module is the single source of truth for browser paths that must keep
 * working on reload and when shared as links:
 *
 *   /invite/:inviteId          public invitation
 *   /pacts/:pactId             private pact (wallet required)
 *   /receipts/:receiptId       private receipt (wallet required)
 *   /profile/:address          public profile (canonical)
 *   /reputation/:address       public profile (legacy-compatible alias)
 *   /support                   support reference entry
 *   /support/:supportId        public, safe support status
 *   /demo/pacts[/:role]        simulated demo walkthroughs
 *   /design/payment-pacts      mobile flow reference prototype
 *
 * Design rules:
 *  - Parsing is total: every input returns a route or an explicit invalid route.
 *  - Identifiers are validated before use. Invalid links fail closed with a
 *    stable reason code and never echo the raw input.
 *  - Private routes require a connected wallet. Callers must not fetch or render
 *    private data while the route gate is `wallet_required`.
 *  - Diagnostics contain only the route kind, access class and reason code.
 *    They never contain pact IDs, addresses, query values or private terms.
 */

import { parseDemoRoute, type DemoRole } from './demoEngine';

export type RouteAccess = 'public' | 'wallet_required';

export type RouteErrorCode =
  | 'INVALID_PATH'
  | 'INVALID_INVITE_ID'
  | 'INVALID_PACT_ID'
  | 'INVALID_RECEIPT_ID'
  | 'INVALID_ADDRESS'
  | 'INVALID_SUPPORT_ID';

export interface HomeRoute {
  readonly kind: 'home';
  readonly path: '/';
  readonly access: 'public';
}

export interface InviteRoute {
  readonly kind: 'invite';
  readonly path: string;
  readonly access: 'public';
  readonly inviteId: string;
  readonly role?: DemoRole;
}

export interface PactRoute {
  readonly kind: 'pact';
  readonly path: string;
  readonly access: 'wallet_required';
  readonly pactId: string;
  readonly role?: DemoRole;
}

export interface ReceiptRoute {
  readonly kind: 'receipt';
  readonly path: string;
  readonly access: 'wallet_required';
  readonly receiptId: string;
}

export interface ProfileRoute {
  readonly kind: 'profile';
  readonly path: string;
  readonly access: 'public';
  readonly address: string;
  /** True when the link used the legacy `/reputation/:address` path. */
  readonly legacy: boolean;
}

export interface SupportRoute {
  readonly kind: 'support';
  readonly path: string;
  readonly access: 'public';
  /** Null for the `/support` entry page. */
  readonly supportId: string | null;
}

export interface DemoRoute {
  readonly kind: 'demo';
  readonly path: string;
  readonly access: 'public';
  readonly role: DemoRole;
}

export interface DesignRoute {
  readonly kind: 'design';
  readonly path: string;
  readonly access: 'public';
}

export interface UnknownRoute {
  readonly kind: 'unknown';
  readonly path: string;
  readonly access: 'public';
}

export interface InvalidRoute {
  readonly kind: 'invalid';
  readonly path: string;
  readonly access: 'public';
  readonly reason: RouteErrorCode;
}

export type AppRoute =
  | HomeRoute
  | InviteRoute
  | PactRoute
  | ReceiptRoute
  | ProfileRoute
  | SupportRoute
  | DemoRoute
  | DesignRoute
  | UnknownRoute
  | InvalidRoute;

export type RouteGate = 'allowed' | 'wallet_required' | 'invalid' | 'not_found';

export interface RouteGateContext {
  /** Connected wallet address, or null when disconnected. */
  readonly walletAddress: string | null;
  /** Optional session flag. Defaults to true when a wallet address is present. */
  readonly authenticated?: boolean;
}

export interface RouteDiagnostic {
  readonly route: AppRoute['kind'];
  readonly access: RouteAccess;
  readonly hasIdentifier: boolean;
  readonly reason?: RouteErrorCode;
}

export const ROUTE_PATHS = {
  home: '/',
  invitePrefix: '/invite',
  pactPrefix: '/pacts',
  receiptPrefix: '/receipts',
  profilePrefix: '/profile',
  legacyProfilePrefix: '/reputation',
  supportPrefix: '/support',
  demoPrefix: '/demo/pacts',
  design: '/design/payment-pacts',
} as const;

const OPAQUE_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/;
const SUPPORT_ID = /^sup_[A-Za-z0-9]{8,64}$/;
const STELLAR_ADDRESS = /^[GC][A-Z2-7]{55}$/;
/** Legacy `/reputation/:address` accepted any non-empty path segment. */
const LEGACY_ADDRESS = /^[A-Za-z0-9_-]{1,128}$/;

function isSafeOpaqueId(value: string): boolean {
  return OPAQUE_ID.test(value) && value !== '.' && value !== '..';
}

function decodeSegment(raw: string): string | null {
  try {
    const decoded = decodeURIComponent(raw);
    if (decoded.length === 0) return null;
    if (decoded === '.' || decoded === '..') return null;
    if (/[\\/\u0000-\u001f\u007f]/.test(decoded)) return null;
    return decoded;
  } catch {
    return null;
  }
}

function parseRole(value: string | null): DemoRole | undefined {
  return value === 'buyer' || value === 'seller' ? value : undefined;
}

function invalid(path: string, reason: RouteErrorCode): InvalidRoute {
  return { kind: 'invalid', path, access: 'public', reason };
}

/**
 * Parse a browser pathname (and optional query string) into an AppRoute.
 * Never throws. Unknown paths return `{ kind: 'unknown' }` so existing
 * landing-page fallback behavior stays compatible.
 */
export function parseAppRoute(pathname: string, search = ''): AppRoute {
  const raw = typeof pathname === 'string' && pathname.length > 0 ? pathname : '/';
  const withoutHash = raw.split('#')[0] ?? '/';
  const [rawPath, inlineQuery = ''] = withoutHash.split('?');
  const pathInput = rawPath && rawPath.length > 0 ? rawPath : '/';
  const query = new URLSearchParams(search || inlineQuery);

  if (!pathInput.startsWith('/')) {
    return invalid(pathInput, 'INVALID_PATH');
  }

  const normalized = pathInput.length > 1 ? pathInput.replace(/\/+$/, '') || '/' : '/';
  const rawSegments = normalized === '/' ? [] : normalized.slice(1).split('/');
  const segments: string[] = [];
  for (const rawSegment of rawSegments) {
    const decoded = decodeSegment(rawSegment);
    if (decoded === null) return invalid(normalized, 'INVALID_PATH');
    segments.push(decoded);
  }

  if (segments.length === 0) {
    return { kind: 'home', path: '/', access: 'public' };
  }

  const [head, second, ...rest] = segments;

  if (head === 'invite') {
    if (segments.length !== 2) return invalid(normalized, 'INVALID_INVITE_ID');
    if (!isSafeOpaqueId(second)) return invalid(normalized, 'INVALID_INVITE_ID');
    const role = parseRole(query.get('role'));
    return {
      kind: 'invite',
      path: normalized,
      access: 'public',
      inviteId: second,
      ...(role ? { role } : {}),
    };
  }

  if (head === 'pacts') {
    if (segments.length !== 2) return invalid(normalized, 'INVALID_PACT_ID');
    if (!isSafeOpaqueId(second)) return invalid(normalized, 'INVALID_PACT_ID');
    const role = parseRole(query.get('role'));
    return {
      kind: 'pact',
      path: normalized,
      access: 'wallet_required',
      pactId: second,
      ...(role ? { role } : {}),
    };
  }

  if (head === 'receipts') {
    if (segments.length !== 2) return invalid(normalized, 'INVALID_RECEIPT_ID');
    if (!isSafeOpaqueId(second)) return invalid(normalized, 'INVALID_RECEIPT_ID');
    return {
      kind: 'receipt',
      path: normalized,
      access: 'wallet_required',
      receiptId: second,
    };
  }

  if (head === 'profile') {
    if (segments.length !== 2) return invalid(normalized, 'INVALID_ADDRESS');
    if (!STELLAR_ADDRESS.test(second)) return invalid(normalized, 'INVALID_ADDRESS');
    return {
      kind: 'profile',
      path: normalized,
      access: 'public',
      address: second,
      legacy: false,
    };
  }

  if (head === 'reputation') {
    if (segments.length !== 2) return invalid(normalized, 'INVALID_ADDRESS');
    if (!LEGACY_ADDRESS.test(second)) return invalid(normalized, 'INVALID_ADDRESS');
    return {
      kind: 'profile',
      path: normalized,
      access: 'public',
      address: second,
      legacy: true,
    };
  }

  if (head === 'support') {
    if (segments.length === 1) {
      return { kind: 'support', path: normalized, access: 'public', supportId: null };
    }
    if (segments.length !== 2) return invalid(normalized, 'INVALID_PATH');
    if (!SUPPORT_ID.test(second)) return invalid(normalized, 'INVALID_SUPPORT_ID');
    return {
      kind: 'support',
      path: normalized,
      access: 'public',
      supportId: second,
    };
  }

  if (head === 'demo') {
    const role = parseDemoRoute(normalized);
    if (role) {
      return { kind: 'demo', path: normalized, access: 'public', role };
    }
    if (normalized === '/demo' || normalized.startsWith('/demo/')) {
      return invalid(normalized, 'INVALID_PATH');
    }
    return { kind: 'unknown', path: normalized, access: 'public' };
  }

  if (normalized === ROUTE_PATHS.design) {
    return { kind: 'design', path: normalized, access: 'public' };
  }

  if (rest.length > 0) {
    // Unrecognised nested paths stay unknown so the landing fallback remains compatible.
    return { kind: 'unknown', path: normalized, access: 'public' };
  }

  return { kind: 'unknown', path: normalized, access: 'public' };
}

function assertOpaqueId(value: string, code: RouteErrorCode): void {
  if (!isSafeOpaqueId(value)) throw new Error(code);
}

export function buildInvitePath(inviteId: string, role?: DemoRole): string {
  assertOpaqueId(inviteId, 'INVALID_INVITE_ID');
  const base = `${ROUTE_PATHS.invitePrefix}/${encodeURIComponent(inviteId)}`;
  return role ? `${base}?role=${role}` : base;
}

export function buildPactPath(pactId: string, role?: DemoRole): string {
  assertOpaqueId(pactId, 'INVALID_PACT_ID');
  const base = `${ROUTE_PATHS.pactPrefix}/${encodeURIComponent(pactId)}`;
  return role ? `${base}?role=${role}` : base;
}

export function buildReceiptPath(receiptId: string): string {
  assertOpaqueId(receiptId, 'INVALID_RECEIPT_ID');
  return `${ROUTE_PATHS.receiptPrefix}/${encodeURIComponent(receiptId)}`;
}

export function buildProfilePath(address: string, options: { legacy?: boolean } = {}): string {
  if (options.legacy) {
    if (!LEGACY_ADDRESS.test(address)) throw new Error('INVALID_ADDRESS');
    return `${ROUTE_PATHS.legacyProfilePrefix}/${encodeURIComponent(address)}`;
  }
  if (!STELLAR_ADDRESS.test(address)) throw new Error('INVALID_ADDRESS');
  return `${ROUTE_PATHS.profilePrefix}/${encodeURIComponent(address)}`;
}

export function buildSupportPath(supportId?: string): string {
  if (supportId === undefined) return ROUTE_PATHS.supportPrefix;
  if (!SUPPORT_ID.test(supportId)) throw new Error('INVALID_SUPPORT_ID');
  return `${ROUTE_PATHS.supportPrefix}/${encodeURIComponent(supportId)}`;
}

export function buildDemoPath(role: DemoRole): string {
  return `${ROUTE_PATHS.demoPrefix}/${role}`;
}

export function isPrivateRoute(route: AppRoute): boolean {
  return route.access === 'wallet_required';
}

/**
 * Decide whether a route may load and render its data for the current session.
 * Private routes fail closed: without a connected wallet the gate is
 * `wallet_required`, so callers must not fetch or render private details.
 */
export function resolveRouteGate(route: AppRoute, context: RouteGateContext): RouteGate {
  if (route.kind === 'invalid') return 'invalid';
  if (route.kind === 'unknown') return 'not_found';
  if (route.access === 'wallet_required') {
    const hasWallet =
      typeof context.walletAddress === 'string' && context.walletAddress.trim().length > 0;
    const authenticated = context.authenticated ?? hasWallet;
    if (!hasWallet || !authenticated) return 'wallet_required';
  }
  return 'allowed';
}

/** Safe diagnostic record. Never includes raw IDs, addresses, paths or query values. */
export function toRouteDiagnostic(route: AppRoute): RouteDiagnostic {
  const hasIdentifier =
    route.kind === 'invite' ||
    route.kind === 'pact' ||
    route.kind === 'receipt' ||
    route.kind === 'profile' ||
    (route.kind === 'support' && route.supportId !== null);

  return {
    route: route.kind,
    access: route.access,
    hasIdentifier,
    ...(route.kind === 'invalid' ? { reason: route.reason } : {}),
  };
}

export function routeTitle(route: AppRoute): string {
  switch (route.kind) {
    case 'invite':
      return 'Pact invitation';
    case 'pact':
      return 'Private pact';
    case 'receipt':
      return 'Pact receipt';
    case 'profile':
      return 'Profile';
    case 'support':
      return 'Support status';
    case 'demo':
      return 'Demo mode';
    case 'design':
      return 'Payment Pacts flows';
    case 'invalid':
      return 'Link not valid';
    case 'unknown':
      return 'Page not found';
    case 'home':
    default:
      return 'Pactum';
  }
}
