import { useCallback, useEffect, useState } from 'react';
import App from '../App';
import WalletConnectButton from '../components/WalletConnectButton';
import { useWallet } from '../context/WalletContext';
import {
  PactRoutePage,
  ROUTE_PATHS,
  buildProfilePath,
  parseAppRoute,
  toRouteDiagnostic,
  type AppRoute,
  type InvalidRoute,
  type InviteRoute,
  type PactRoute,
  type ProfileRoute,
  type ReceiptRoute,
  type SupportRoute,
} from '../features/pacts';

type StandaloneRoute = InviteRoute | PactRoute | ReceiptRoute | SupportRoute | InvalidRoute;

function isStandaloneRoute(route: AppRoute): route is StandaloneRoute {
  return (
    route.kind === 'invite' ||
    route.kind === 'pact' ||
    route.kind === 'receipt' ||
    route.kind === 'support' ||
    route.kind === 'invalid'
  );
}

function legacyProfilePath(route: ProfileRoute): string {
  try {
    return buildProfilePath(route.address, { legacy: true });
  } catch {
    return `${ROUTE_PATHS.legacyProfilePrefix}/${encodeURIComponent(route.address)}`;
  }
}

/**
 * Normalise the canonical `/profile/:address` link onto the legacy
 * `/reputation/:address` path that the existing dashboard already handles.
 * Returns the route with the normalised path so diagnostics and render logic
 * stay consistent.
 */
function normaliseProfileRoute(route: AppRoute, replaceUrl: boolean): AppRoute {
  if (route.kind !== 'profile' || route.legacy) return route;
  const path = legacyProfilePath(route);
  if (replaceUrl && typeof window !== 'undefined') {
    try {
      window.history.replaceState({}, '', path);
    } catch {
      // History may be unavailable in sandboxed contexts; rendering still works.
    }
  }
  return { ...route, path, legacy: true };
}

function readRouteFromLocation(): AppRoute {
  if (typeof window === 'undefined') return parseAppRoute('/');
  const parsed = normaliseProfileRoute(
    parseAppRoute(window.location.pathname, window.location.search),
    true,
  );
  return parsed;
}

/**
 * Host-level route switch for durable Payment Pacts URLs (PACT-098 / #441).
 *
 * Standalone routes (invite, private pact, receipt, support and invalid links)
 * render `PactRoutePage` with the wallet gate. Every other path renders the
 * existing App shell unchanged so demo, design, profile, reputation and legacy
 * routes keep their current behavior.
 */
export default function AppRouter() {
  const wallet = useWallet();
  const [route, setRoute] = useState<AppRoute>(() => readRouteFromLocation());

  const applyRoute = useCallback((next: AppRoute) => {
    const resolved = normaliseProfileRoute(next, false);
    if (resolved.kind === 'invalid') {
      console.warn('[routing] Invalid link', toRouteDiagnostic(resolved));
    }
    setRoute(resolved);
  }, []);

  const navigate = useCallback(
    (path: string) => {
      if (typeof window !== 'undefined') {
        window.history.pushState({}, '', path);
      }
      const parsed = normaliseProfileRoute(parseAppRoute(path), true);
      if (
        parsed.kind === 'profile' &&
        typeof window !== 'undefined' &&
        typeof PopStateEvent !== 'undefined'
      ) {
        // The dashboard is already mounted when it owns this history entry.
        window.dispatchEvent(new PopStateEvent('popstate'));
      }
      applyRoute(parsed);
    },
    [applyRoute],
  );

  const goHome = useCallback(() => {
    if (typeof window !== 'undefined') {
      window.history.pushState({}, '', ROUTE_PATHS.home);
    }
    applyRoute(parseAppRoute(ROUTE_PATHS.home));
  }, [applyRoute]);

  useEffect(() => {
    const handlePopState = () => {
      const parsed = parseAppRoute(window.location.pathname, window.location.search);
      if (parsed.kind === 'profile' && !parsed.legacy) {
        const normalised = normaliseProfileRoute(parsed, true);
        setRoute(normalised);
        if (typeof PopStateEvent !== 'undefined') {
          // Ask the already-mounted dashboard to re-read the normalised URL.
          window.dispatchEvent(new PopStateEvent('popstate'));
        }
        return;
      }
      applyRoute(parsed);
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [applyRoute]);

  if (isStandaloneRoute(route)) {
    return (
      <PactRoutePage
        route={route}
        walletAddress={wallet.address}
        onHome={goHome}
        onNavigate={navigate}
        walletAction={<WalletConnectButton variant="light" />}
      />
    );
  }

  return <App />;
}
