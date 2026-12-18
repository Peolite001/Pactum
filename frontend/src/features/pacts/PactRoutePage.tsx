import { useEffect, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import './PactRoutePage.css';
import {
  ROUTE_PATHS,
  parseAppRoute,
  resolveRouteGate,
  routeTitle,
  type AppRoute,
} from './routing';
import {
  createFixtureRouteLoader,
  type InviteRouteData,
  type PactRouteData,
  type ReceiptRouteData,
  type RouteData,
  type RouteDataLoader,
  type SupportRouteData,
} from './routeFixtures';

export type RouteViewPhase =
  | 'loading'
  | 'wallet_disconnected'
  | 'ready'
  | 'empty'
  | 'error'
  | 'stale'
  | 'invalid'
  | 'not_found';

export interface RouteViewState {
  readonly phase: RouteViewPhase;
  readonly route: AppRoute;
  readonly data?: RouteData | null;
  readonly message?: string;
  readonly code?: string;
  readonly retryable?: boolean;
}

export interface PactRouteViewProps {
  readonly state: RouteViewState;
  readonly onRetry?: () => void;
  readonly onHome?: () => void;
  readonly onNavigate?: (path: string) => void;
  /** Optional wallet connect control supplied by the host shell. */
  readonly walletAction?: ReactNode;
}

const STATUS_LABELS: Record<string, string> = {
  open: 'Open',
  accepted: 'Accepted',
  expired: 'Expired',
  awaiting_seller: 'Awaiting seller',
  in_progress: 'In progress',
  delivered: 'Delivered',
  completed: 'Completed',
  disputed: 'Disputed',
  confirmed: 'Confirmed',
  needs_retry: 'Needs retry',
  processing: 'Processing',
  resolved: 'Resolved',
  failed: 'Failed',
  pending: 'Pending',
  succeeded: 'Succeeded',
  network: 'Network',
  validation: 'Validation',
  none: 'None',
};

function label(value: string): string {
  return STATUS_LABELS[value] ?? value;
}

function formatTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toUTCString();
}

function SupportEntryForm({
  onNavigate,
}: {
  readonly onNavigate?: (path: string) => void;
}) {
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = value.trim();
    const parsed = parseAppRoute(
      `${ROUTE_PATHS.supportPrefix}/${encodeURIComponent(trimmed)}`,
    );
    if (parsed.kind !== 'support' || parsed.supportId === null) {
      setError('Enter a support reference that starts with sup_ and has at least 8 letters or numbers.');
      return;
    }
    setError(null);
    onNavigate?.(parsed.path);
  };

  return (
    <form className="pact-route-form" onSubmit={handleSubmit} noValidate>
      <label className="pact-route-label" htmlFor="pact-route-support-id">
        Support reference
      </label>
      <p className="pact-route-note">
        Enter the reference shown after a failed action. It never contains pact IDs, parties,
        amounts, terms or diagnostics.
      </p>
      <div className="pact-route-form-row">
        <input
          id="pact-route-support-id"
          className="pact-route-input"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          placeholder="sup_..."
          autoComplete="off"
          spellCheck={false}
          aria-invalid={error ? 'true' : undefined}
          aria-describedby={error ? 'pact-route-support-error' : undefined}
        />
        <button type="submit" className="pact-route-btn primary">
          Check status
        </button>
      </div>
      {error && (
        <p id="pact-route-support-error" className="pact-route-error" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}

function InviteDetails({ data }: { readonly data: InviteRouteData }) {
  return (
    <section className="pact-route-card" aria-labelledby="pact-route-data-title">
      <div className="pact-route-card-head">
        <h2 id="pact-route-data-title">{data.title}</h2>
        <span className="pact-route-chip">{label(data.status)}</span>
      </div>
      <p>{data.summary}</p>
      <dl className="pact-route-grid">
        <div className="pact-route-row">
          <dt>Invitation</dt>
          <dd>{data.inviteId}</dd>
        </div>
        <div className="pact-route-row">
          <dt>Expires</dt>
          <dd>{formatTime(data.expiresAt)}</dd>
        </div>
        {data.role && (
          <div className="pact-route-row">
            <dt>Your role</dt>
            <dd>{data.role === 'buyer' ? 'Buyer' : 'Seller'}</dd>
          </div>
        )}
      </dl>
      <p className="pact-route-note">
        This is a public invitation. Private terms, amounts and wallet addresses are not shown
        here. Connect a wallet to continue in Pactum.
      </p>
    </section>
  );
}

function PactDetails({ data }: { readonly data: PactRouteData }) {
  return (
    <section className="pact-route-card" aria-labelledby="pact-route-data-title">
      <div className="pact-route-card-head">
        <h2 id="pact-route-data-title">{data.title}</h2>
        <span className="pact-route-chip">{label(data.status)}</span>
      </div>
      <dl className="pact-route-grid">
        <div className="pact-route-row">
          <dt>Pact</dt>
          <dd>{data.pactId}</dd>
        </div>
        <div className="pact-route-row">
          <dt>Your role</dt>
          <dd>{data.role === 'observer' ? 'Observer (read only)' : data.role === 'buyer' ? 'Buyer' : 'Seller'}</dd>
        </div>
        <div className="pact-route-row">
          <dt>Updated</dt>
          <dd>{formatTime(data.updatedAt)}</dd>
        </div>
      </dl>
      <p className="pact-route-next">
        <strong>Next step:</strong> {data.nextStep}
      </p>
      <p className="pact-route-note">
        This private pact view is visible only while a wallet is connected. No private terms or
        signing material are stored in the URL.
      </p>
    </section>
  );
}

function ReceiptDetails({ data }: { readonly data: ReceiptRouteData }) {
  return (
    <section className="pact-route-card" aria-labelledby="pact-route-data-title">
      <div className="pact-route-card-head">
        <h2 id="pact-route-data-title">Delivery receipt</h2>
        <span className="pact-route-chip">{label(data.status)}</span>
      </div>
      <p>{data.summary}</p>
      <dl className="pact-route-grid">
        <div className="pact-route-row">
          <dt>Receipt</dt>
          <dd>{data.receiptId}</dd>
        </div>
        <div className="pact-route-row">
          <dt>Pact</dt>
          <dd>{data.pactId}</dd>
        </div>
        <div className="pact-route-row">
          <dt>Confirmed</dt>
          <dd>{formatTime(data.confirmedAt)}</dd>
        </div>
      </dl>
      <p className="pact-route-note">
        Receipt details are visible only to connected parties. Private evidence stays behind the
        authenticated delivery endpoint.
      </p>
    </section>
  );
}

function SupportDetails({ data }: { readonly data: SupportRouteData }) {
  return (
    <section className="pact-route-card" aria-labelledby="pact-route-data-title">
      <div className="pact-route-card-head">
        <h2 id="pact-route-data-title">Support status</h2>
        <span className="pact-route-chip">{label(data.status)}</span>
      </div>
      <p role="status">{data.safeMessage}</p>
      <dl className="pact-route-grid">
        <div className="pact-route-row">
          <dt>Reference</dt>
          <dd>{data.supportId}</dd>
        </div>
        <div className="pact-route-row">
          <dt>Transaction</dt>
          <dd>{label(data.transactionStatus)}</dd>
        </div>
        <div className="pact-route-row">
          <dt>Failure category</dt>
          <dd>{label(data.failureCategory)}</dd>
        </div>
        <div className="pact-route-row">
          <dt>Retryable</dt>
          <dd>{data.retryable ? 'Yes' : 'No'}</dd>
        </div>
        <div className="pact-route-row">
          <dt>Updated</dt>
          <dd>{formatTime(data.updatedAt)}</dd>
        </div>
      </dl>
      <p className="pact-route-note">
        This public support view never shows pact IDs, parties, amounts, terms, correlation IDs or
        provider diagnostics.
      </p>
    </section>
  );
}

function RouteDataDetails({ data }: { readonly data: RouteData }) {
  switch (data.kind) {
    case 'invite':
      return <InviteDetails data={data} />;
    case 'pact':
      return <PactDetails data={data} />;
    case 'receipt':
      return <ReceiptDetails data={data} />;
    case 'support':
      return <SupportDetails data={data} />;
  }
}

/**
 * Pure, deterministic route view. Every state is explicit and accessible, and
 * private data is rendered only when the caller passes a ready/stale state.
 */
export function PactRouteView({
  state,
  onRetry,
  onHome,
  onNavigate,
  walletAction,
}: PactRouteViewProps) {
  const { route, phase, data } = state;
  const title = routeTitle(route);
  const isSupportEntry = route.kind === 'support' && route.supportId === null;

  return (
    <div
      className="pact-route"
      data-route-kind={route.kind}
      data-route-phase={phase}
      data-route-access={route.access}
    >
      <header className="pact-route-header">
        <button type="button" className="pact-route-back" onClick={onHome}>
          ← Back to Pactum
        </button>
        <div className="pact-route-heading">
          <span className="pact-route-kicker">Payment Pacts</span>
          <h1 className="pact-route-title">{title}</h1>
        </div>
        <span className="pact-route-flag" role="note">
          {route.access === 'wallet_required' ? 'PRIVATE · WALLET REQUIRED' : 'PUBLIC LINK'}
        </span>
      </header>

      {phase === 'invalid' && (
        <div className="pact-route-alert" role="alert">
          <strong>This link is not valid.</strong>
          <p>Check the address and try again. No private data was loaded.</p>
          {route.kind === 'invalid' && (
            <p className="pact-route-code">Error code: {state.code ?? route.reason}</p>
          )}
          <div className="pact-route-actions">
            <button type="button" className="pact-route-btn primary" onClick={onHome}>
              Go to Pactum
            </button>
          </div>
        </div>
      )}

      {phase === 'not_found' && (
        <div className="pact-route-state" role="status">
          <p>This page was not found.</p>
          <div className="pact-route-actions">
            <button type="button" className="pact-route-btn primary" onClick={onHome}>
              Go to Pactum
            </button>
          </div>
        </div>
      )}

      {phase === 'wallet_disconnected' && (
        <section className="pact-route-card" role="status" aria-live="polite">
          <h2>Connect your wallet to continue</h2>
          <p>
            This link opens private pact details. Connect the wallet that is a party to this pact.
            No pact details are shown until you connect.
          </p>
          <div className="pact-route-actions">{walletAction}</div>
        </section>
      )}

      {phase === 'loading' && (
        <div className="pact-route-state" role="status" aria-live="polite" aria-busy="true">
          <span className="pact-route-spinner" aria-hidden="true" />
          <p>Loading link…</p>
        </div>
      )}

      {phase === 'error' && (
        <div className="pact-route-alert" role="alert">
          <strong>We could not load this link.</strong>
          <p>{state.message ?? 'Check your connection and try again.'}</p>
          {state.code && <p className="pact-route-code">Error code: {state.code}</p>}
          <div className="pact-route-actions">
            {state.retryable !== false && onRetry && (
              <button type="button" className="pact-route-btn primary" onClick={onRetry}>
                Retry
              </button>
            )}
            <button type="button" className="pact-route-btn" onClick={onHome}>
              Go to Pactum
            </button>
          </div>
        </div>
      )}

      {phase === 'empty' && (
        <div className="pact-route-state" role="status">
          <p>{state.message ?? 'Nothing is available for this link.'}</p>
          <div className="pact-route-actions">
            <button type="button" className="pact-route-btn primary" onClick={onHome}>
              Go to Pactum
            </button>
          </div>
        </div>
      )}

      {phase === 'stale' && (
        <div className="pact-route-banner" role="status" aria-live="polite">
          <span aria-hidden="true">!</span>
          <div>
            <strong>This information may be out of date.</strong>
            <p>Refresh to check the latest state before you act.</p>
          </div>
          {onRetry && (
            <button type="button" className="pact-route-btn" onClick={onRetry}>
              Refresh
            </button>
          )}
        </div>
      )}

      {phase === 'ready' && isSupportEntry && (
        <section className="pact-route-card" aria-labelledby="pact-route-support-title">
          <h2 id="pact-route-support-title">Check a support reference</h2>
          <SupportEntryForm onNavigate={onNavigate} />
        </section>
      )}

      {(phase === 'ready' || phase === 'stale') && data && <RouteDataDetails data={data} />}

      {phase === 'ready' && !data && !isSupportEntry && (
        <div className="pact-route-state" role="status">
          <p>Nothing is available for this link.</p>
        </div>
      )}

      <footer className="pact-route-footer">
        <p>This link stays valid when you reload or share it. Private details are never placed in the URL.</p>
      </footer>
    </div>
  );
}

export interface PactRoutePageProps {
  readonly route: AppRoute;
  readonly walletAddress: string | null;
  readonly loader?: RouteDataLoader;
  readonly onHome: () => void;
  readonly onNavigate?: (path: string) => void;
  readonly walletAction?: ReactNode;
}

/**
 * Stateful route page. It enforces the route gate before loading data, so an
 * unauthenticated deep link to a private pact or receipt never fetches or
 * renders private details.
 */
export default function PactRoutePage({
  route,
  walletAddress,
  loader,
  onHome,
  onNavigate,
  walletAction,
}: PactRoutePageProps) {
  const [fixtureLoader] = useState(() => createFixtureRouteLoader());
  const activeLoader = loader ?? fixtureLoader;
  const [reloadKey, setReloadKey] = useState(0);
  const [state, setState] = useState<RouteViewState>(() => ({
    phase: 'loading',
    route,
  }));

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();

    if (route.kind === 'invalid') {
      setState({ phase: 'invalid', route, code: route.reason });
      return () => controller.abort();
    }

    if (
      route.kind !== 'invite' &&
      route.kind !== 'pact' &&
      route.kind !== 'receipt' &&
      route.kind !== 'support'
    ) {
      setState({ phase: 'not_found', route });
      return () => controller.abort();
    }

    const gate = resolveRouteGate(route, { walletAddress });
    if (gate === 'wallet_required') {
      setState({ phase: 'wallet_disconnected', route });
      return () => controller.abort();
    }

    if (route.kind === 'support' && route.supportId === null) {
      setState({ phase: 'ready', route, data: null });
      return () => controller.abort();
    }

    setState({ phase: 'loading', route });
    activeLoader
      .load(route, { walletAddress, signal: controller.signal })
      .then((result) => {
        if (cancelled) return;
        if (!result.data) {
          setState({
            phase: 'empty',
            route,
            message:
              route.kind === 'invite'
                ? 'This invitation is not available. It may have expired or been withdrawn.'
                : route.kind === 'support'
                  ? 'No support reference matched. Check the reference and try again.'
                  : 'This private link is not available for the connected wallet.',
          });
          return;
        }
        const stale = result.stale === true || result.data.stale === true;
        setState({ phase: stale ? 'stale' : 'ready', route, data: result.data });
      })
      .catch(() => {
        if (cancelled) return;
        setState({
          phase: 'error',
          route,
          message: 'The link could not be loaded. Check your connection and try again.',
          code: 'ROUTE_LOAD_FAILED',
          retryable: true,
        });
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [route, walletAddress, activeLoader, reloadKey]);

  return (
    <PactRouteView
      state={state}
      onRetry={() => setReloadKey((key) => key + 1)}
      onHome={onHome}
      onNavigate={onNavigate}
      walletAction={walletAction}
    />
  );
}
