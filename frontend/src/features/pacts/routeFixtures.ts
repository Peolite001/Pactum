/**
 * Deterministic route data fixtures and loader contract (PACT-098 / issue #441).
 *
 * The real backend endpoints for invites, private pacts, receipts and support
 * are owned by PACT-017 and PACT-071. Until those contracts are wired into the
 * frontend, this module provides a documented fixture loader with the same
 * access rules:
 *
 *  - Public invite and support data never contain private terms, amounts,
 *    wallet addresses, pact IDs, actors or diagnostics.
 *  - Private pact and receipt data is returned only after the route gate allows
 *    it (the caller must check `resolveRouteGate` first).
 *  - Unknown identifiers return `null`, which the UI renders as an explicit
 *    empty/not-found state.
 */

import { FIXTURE_BUYER, FIXTURE_PACT_ID, FIXTURE_SELLER } from './fixtures';
import type { InviteRoute, PactRoute, ReceiptRoute, SupportRoute } from './routing';

export const ROUTE_FIXTURE_IDS = {
  invite: 'invite-fixture-1',
  pact: FIXTURE_PACT_ID,
  receipt: 'rcpt_fixture_0001',
  support: 'sup_0123456789abcdef0123456789abcdef',
} as const;

export interface InviteRouteData {
  readonly kind: 'invite';
  readonly inviteId: string;
  readonly title: string;
  readonly summary: string;
  readonly status: 'open' | 'accepted' | 'expired';
  readonly expiresAt: string;
  readonly role?: 'buyer' | 'seller';
  readonly stale?: boolean;
}

export interface PactRouteData {
  readonly kind: 'pact';
  readonly pactId: string;
  readonly title: string;
  readonly status: 'awaiting_seller' | 'in_progress' | 'delivered' | 'completed' | 'disputed';
  readonly role: 'buyer' | 'seller' | 'observer';
  readonly nextStep: string;
  readonly updatedAt: string;
  readonly stale?: boolean;
}

export interface ReceiptRouteData {
  readonly kind: 'receipt';
  readonly receiptId: string;
  readonly pactId: string;
  readonly status: 'confirmed';
  readonly confirmedAt: string;
  readonly summary: string;
  readonly stale?: boolean;
}

export interface SupportRouteData {
  readonly kind: 'support';
  readonly supportId: string;
  readonly status: 'needs_retry' | 'processing' | 'resolved';
  readonly transactionStatus: 'failed' | 'pending' | 'succeeded';
  readonly failureCategory: 'network' | 'validation' | 'none';
  readonly retryable: boolean;
  readonly safeMessage: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly stale?: boolean;
}

export type RouteData = InviteRouteData | PactRouteData | ReceiptRouteData | SupportRouteData;

export interface RouteLoadResult {
  readonly data: RouteData | null;
  readonly stale?: boolean;
}

export interface RouteDataLoader {
  load(
    route: InviteRoute | PactRoute | ReceiptRoute | SupportRoute,
    context: { walletAddress: string | null; signal?: AbortSignal },
  ): Promise<RouteLoadResult>;
}

export interface FixtureRouteLoaderOptions {
  /** Fail the next load once, to exercise the retryable error state. */
  failNext?: boolean;
  /** Mark the next successful load stale once. */
  staleNext?: boolean;
}

function createInviteData(route: InviteRoute): InviteRouteData {
  return {
    kind: 'invite',
    inviteId: route.inviteId,
    title: 'Website copy handoff',
    summary: 'A public invitation to start a Payment Pact. Private terms stay hidden until both parties connect.',
    status: 'open',
    expiresAt: '2026-12-22T12:00:00.000Z',
    ...(route.role ? { role: route.role } : {}),
  };
}

function createPactData(route: PactRoute, walletAddress: string | null): PactRouteData {
  const derivedRole: PactRouteData['role'] =
    walletAddress === FIXTURE_BUYER
      ? 'buyer'
      : walletAddress === FIXTURE_SELLER
        ? 'seller'
        : 'observer';
  return {
    kind: 'pact',
    pactId: route.pactId,
    title: 'Website copy handoff',
    status: 'in_progress',
    role: route.role ?? derivedRole,
    nextStep: 'Review the latest delivery revision and confirm it before the deadline.',
    updatedAt: '2026-12-17T09:30:00.000Z',
  };
}

function createReceiptData(route: ReceiptRoute): ReceiptRouteData {
  return {
    kind: 'receipt',
    receiptId: route.receiptId,
    pactId: FIXTURE_PACT_ID,
    status: 'confirmed',
    confirmedAt: '2026-12-17T10:00:00.000Z',
    summary: 'Delivery confirmed. The receipt records the confirmation time and revision only.',
  };
}

function createSupportData(route: SupportRoute & { supportId: string }): SupportRouteData {
  return {
    kind: 'support',
    supportId: route.supportId,
    status: 'needs_retry',
    transactionStatus: 'failed',
    failureCategory: 'network',
    retryable: true,
    safeMessage: 'The network request failed. You can retry the action.',
    createdAt: '2026-12-17T00:00:00.000Z',
    updatedAt: '2026-12-17T00:00:00.000Z',
  };
}

export function createFixtureRouteLoader(
  options: FixtureRouteLoaderOptions = {},
): RouteDataLoader {
  const flags = { ...options };

  return {
    async load(route, context) {
      if (flags.failNext) {
        flags.failNext = false;
        throw new Error('ROUTE_LOAD_FAILED');
      }

      let data: RouteData | null = null;
      if (route.kind === 'invite') {
        if (route.inviteId === ROUTE_FIXTURE_IDS.invite) data = createInviteData(route);
      } else if (route.kind === 'pact') {
        if (route.pactId === ROUTE_FIXTURE_IDS.pact) {
          data = createPactData(route, context.walletAddress);
        }
      } else if (route.kind === 'receipt') {
        if (route.receiptId === ROUTE_FIXTURE_IDS.receipt) data = createReceiptData(route);
      } else if (route.kind === 'support') {
        if (route.supportId === ROUTE_FIXTURE_IDS.support) {
          data = createSupportData(route as SupportRoute & { supportId: string });
        }
      }

      if (data && flags.staleNext) {
        flags.staleNext = false;
        return { data: { ...data, stale: true }, stale: true };
      }
      return { data };
    },
  };
}
