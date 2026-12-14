import { useCallback, useEffect, useState } from 'preact/hooks';
import {
  CreditCard,
  LayoutDashboard,
  Lock,
  LogOut,
  Menu,
  Moon,
  RefreshCw,
  Settings,
  Sun,
  Users,
} from 'lucide-preact';
import {
  billingApi,
  type OverviewResponse,
  type PaymentRow,
  type PlanRow,
  type SubscriptionRow,
  type WebhookDeliveryRow,
} from './api';
import { OverviewTab } from './components/OverviewTab';
import { PaymentsTab } from './components/PaymentsTab';
import { SubscriptionsTab } from './components/SubscriptionsTab';
import { AppsPlansTab } from './components/AppsPlansTab';
import { HostedCheckout } from './components/HostedCheckout';
import { FaysoLogo } from './components/FaysoLogo';

type Tab = 'overview' | 'payments' | 'subscriptions' | 'apps';

const LEGACY_ADMIN_KEY_STORAGE = 'fvrvz_billing_admin_key';
const LEGACY_ADMIN_SESSION_STORAGE = 'fvrvz_billing_admin_session';
const THEME_STORAGE = 'fvrvz_billing_theme';

function cleanupLegacyStorage(): void {
  try {
    localStorage.removeItem(LEGACY_ADMIN_KEY_STORAGE);
    sessionStorage.removeItem(LEGACY_ADMIN_SESSION_STORAGE);
  } catch {
    // ignore storage errors
  }
}

function loadThemePreference(): boolean {
  try {
    const saved = localStorage.getItem(THEME_STORAGE);
    if (saved === 'dark') return true;
    if (saved === 'light') return false;
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? true;
  } catch {
    return true;
  }
}

function parseHostedCheckoutRoute(): { appId: string; tenantId: string } | null {
  const parts = window.location.pathname.split('/').filter(Boolean);
  if (parts[0] === 'pay' && parts[1] && parts[2]) {
    return {
      appId: decodeURIComponent(parts[1]),
      tenantId: decodeURIComponent(parts[2]),
    };
  }
  return null;
}

export function App() {
  const checkoutTarget = parseHostedCheckoutRoute();
  const [dark, setDark] = useState<boolean>(() => loadThemePreference());

  useEffect(() => {
    try {
      const themeName = dark ? 'dark' : 'light';
      localStorage.setItem(THEME_STORAGE, themeName);
      document.documentElement.setAttribute('data-theme', themeName);
      document.documentElement.classList.toggle('dark', dark);
      document.documentElement.style.colorScheme = themeName;
      const faviconHref = `data:image/svg+xml,${encodeURIComponent(
        `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 256 256'><defs><linearGradient id='g' x1='0' y1='0' x2='1' y2='1'><stop offset='0' stop-color='${dark ? '#8B5CF6' : '#6C3BFF'}'/><stop offset='1' stop-color='${dark ? '#60A5FA' : '#3BA0FF'}'/></linearGradient></defs><rect x='8' y='8' width='240' height='240' rx='56' fill='${dark ? '#080B1A' : '#FFFFFF'}' stroke='${dark ? '#1E293B' : '#E2E8F0'}' stroke-width='8'/><path d='M 389,225 L 340,225 L 333,230 L 219,410 L 196,434 L 171,448 L 156,452 L 50,452 L 48,449 L 48,426 L 53,407 L 68,384 L 86,369 L 75,363 L 56,343 L 50,345 L 40,352 L 23,369 L 12,385 L 4,405 L 1,421 L 1,495 L 167,495 L 197,487 L 225,471 L 245,453 L 257,437 Z M 20,195 L 12,209 L 4,238 L 4,262 L 8,279 L 16,297 L 27,313 L 57,339 L 84,350 L 110,355 L 241,355 L 244,353 L 260,323 L 268,315 L 263,313 L 117,313 L 105,311 L 85,303 L 71,293 L 59,278 L 53,265 L 51,246 L 54,233 L 65,214 L 81,199 L 97,191 L 116,186 L 180,184 L 185,181 L 197,162 L 213,144 L 213,141 L 114,141 L 93,145 L 70,153 L 47,166 Z M 525,1 L 375,0 L 339,8 L 309,24 L 289,41 L 269,68 L 219,152 L 188,198 L 144,273 L 193,273 L 213,245 L 246,190 L 252,184 L 417,185 L 428,187 L 447,195 L 457,202 L 472,219 L 479,234 L 480,255 L 475,273 L 465,287 L 454,297 L 436,307 L 412,313 L 356,314 L 317,357 L 417,357 L 450,350 L 482,333 L 505,312 L 513,300 L 522,280 L 526,260 L 525,228 L 521,215 L 509,192 L 492,173 L 460,153 L 439,145 L 423,142 L 297,141 L 281,143 L 279,138 L 316,80 L 335,62 L 354,51 L 369,46 L 396,44 L 477,45 L 480,49 L 480,73 L 475,92 L 460,116 L 447,129 L 439,134 L 459,139 L 483,151 L 493,142 L 509,122 L 521,97 L 525,81 Z' fill='url(%23g)' fill-rule='evenodd' transform='translate(-37.00 -32.00) scale(0.62)'/></svg>`,
      )}`;
      document
        .querySelectorAll<HTMLLinkElement>('link[rel="icon"], link[rel="shortcut icon"]')
        .forEach((link) => {
          link.href = faviconHref;
        });
    } catch {
      // ignore storage errors
    }
  }, [dark]);

  if (checkoutTarget) {
    return <HostedCheckout appId={checkoutTarget.appId} tenantId={checkoutTarget.tenantId} />;
  }

  const [adminEmail, setAdminEmail] = useState<string | null>(null);
  const [checkingSession, setCheckingSession] = useState(true);
  const adminKey = adminEmail ? 'cookie' : '';
  const [emailInput, setEmailInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loggingIn, setLoggingIn] = useState(false);
  const [tab, setTab] = useState<Tab>('overview');
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [payments, setPayments] = useState<PaymentRow[]>([]);
  const [subscriptions, setSubscriptions] = useState<SubscriptionRow[]>([]);
  const [apps, setApps] = useState<Array<{ id: string; name: string; webhook_url?: string | null }>>([]);
  const [plans, setPlans] = useState<PlanRow[]>([]);
  const [usdToInrRate, setUsdToInrRate] = useState<number>(85);
  const [webhooks, setWebhooks] = useState<WebhookDeliveryRow[]>([]);

  useEffect(() => {
    cleanupLegacyStorage();
    billingApi
      .getSession()
      .then((res) => {
        if (res.authenticated) {
          setAdminEmail(res.email);
        }
      })
      .catch(() => {
        setAdminEmail(null);
      })
      .finally(() => {
        setCheckingSession(false);
      });
  }, []);

  const notify = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 3500);
  };

  const refreshAll = useCallback(async (key: string) => {
    if (!key) return;
    setLoading(true);
    try {
      const [ov, payRes, subRes, whRes, planRes, fxRes] = await Promise.all([
        billingApi.getOverview(key),
        billingApi.listPayments(key),
        billingApi.listSubscriptions(key),
        billingApi.listWebhooks(key),
        billingApi.listAdminPlans(key),
        billingApi.getFxRate().catch(() => ({ rate: 85, source: 'fallback', updatedAt: '' })),
      ]);
      setOverview(ov);
      setApps(ov.apps ?? []);
      setPlans(planRes.plans ?? []);
      if (fxRes.rate > 0) setUsdToInrRate(fxRes.rate);
      setPayments(payRes.payments ?? []);
      setSubscriptions(subRes.subscriptions ?? []);
      setWebhooks(whRes.deliveries ?? []);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to load billing data';
      notify(msg);
      if (msg.toLowerCase().includes('unauthorized') || msg.includes('401')) {
        setAdminEmail(null);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (adminKey) void refreshAll(adminKey);
  }, [adminKey, refreshAll]);

  const handleLogin = async (e: Event) => {
    e.preventDefault();
    const email = emailInput.trim().toLowerCase();
    const password = passwordInput;
    if (!email || !password) return;
    setLoggingIn(true);
    setLoginError(null);
    try {
      const res = await billingApi.login(email, password);
      setAdminEmail(res.email);
      setPasswordInput('');
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : 'Sign-in failed');
    } finally {
      setLoggingIn(false);
    }
  };

  const logout = () => {
    void billingApi.logout().catch(() => {});
    cleanupLegacyStorage();
    setAdminEmail(null);
    setOverview(null);
  };

  if (checkingSession) {
    return (
      <div class="min-h-screen bg-base-200 flex items-center justify-center p-4">
        <div class="flex flex-col items-center gap-3">
          <span class="loading loading-spinner loading-lg text-primary" />
          <span class="text-sm text-base-content/70">Checking admin session...</span>
        </div>
      </div>
    );
  }

  if (!adminKey) {
    return (
      <div class="min-h-screen bg-base-200 flex flex-col items-center justify-center p-4 gap-4">
        <div class="card w-full max-w-sm bg-base-100 shadow-2xl border border-base-300 animate-enter">
          <form onSubmit={(e) => void handleLogin(e)} class="card-body gap-4">
            <div class="flex items-center justify-between gap-2">
              <FaysoLogo class="h-9 w-auto" />
              <button
                type="button"
                onClick={() => setDark((d) => !d)}
                class="btn btn-ghost btn-sm btn-circle"
                title="Toggle Theme"
              >
                {dark ? <Sun class="w-4 h-4" /> : <Moon class="w-4 h-4" />}
              </button>
            </div>

            <div>
              <h1 class="card-title text-lg">FaySo Labs Billing</h1>
              <p class="text-xs text-base-content/60">Sign in to Central Payment Control</p>
            </div>

            {loginError && (
              <div role="alert" class="alert alert-error text-xs py-2">
                <span>{loginError}</span>
              </div>
            )}

            <label class="form-control w-full">
              <div class="label py-1">
                <span class="label-text text-xs font-medium">Admin Email</span>
              </div>
              <input
                type="email"
                required
                autoComplete="username"
                value={emailInput}
                onInput={(e) => setEmailInput((e.target as HTMLInputElement).value)}
                placeholder="admin@byfaraaz.com"
                class="input input-bordered input-sm w-full"
              />
            </label>

            <label class="form-control w-full">
              <div class="label py-1">
                <span class="label-text text-xs font-medium">Admin Password</span>
              </div>
              <input
                type="password"
                required
                autoComplete="current-password"
                value={passwordInput}
                onInput={(e) => setPasswordInput((e.target as HTMLInputElement).value)}
                placeholder="Enter password"
                class="input input-bordered input-sm w-full"
              />
            </label>

            <button
              type="submit"
              disabled={loggingIn}
              class="btn btn-primary btn-sm w-full mt-1"
            >
              {loggingIn ? (
                <span class="loading loading-spinner loading-xs" />
              ) : (
                <Lock class="w-3.5 h-3.5" />
              )}
              <span>{loggingIn ? 'Signing in...' : 'Sign In'}</span>
            </button>
          </form>
        </div>
        <footer class="text-xs text-base-content/60">
          <a
            href="https://fayso.org"
            target="_blank"
            rel="noreferrer"
            class="inline-flex items-center gap-1.5 hover:text-base-content transition-colors"
          >
            <span>Powered by</span>
            <FaysoLogo class="h-4 w-auto" />
          </a>
        </footer>
      </div>
    );
  }

  const navItems: Array<{ id: Tab; label: string; icon: typeof LayoutDashboard }> = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'payments', label: 'Payments', icon: CreditCard },
    { id: 'subscriptions', label: 'Clients', icon: Users },
    { id: 'apps', label: 'Apps & Plans', icon: Settings },
  ];

  const closeMobileDrawer = () => {
    const toggle = document.getElementById('billing-drawer-toggle') as HTMLInputElement | null;
    if (toggle) toggle.checked = false;
  };

  return (
    <div class="drawer lg:drawer-open min-h-screen bg-base-200 text-base-content">
      <input id="billing-drawer-toggle" type="checkbox" class="drawer-toggle" />

      <div class="drawer-content flex flex-col min-w-0">
        <div class="navbar bg-base-100 border-b border-base-300 sticky top-0 z-30 px-3 lg:px-6">
          <div class="flex-none lg:hidden">
            <label htmlFor="billing-drawer-toggle" class="btn btn-square btn-ghost btn-sm" aria-label="Open menu">
              <Menu class="w-5 h-5" />
            </label>
          </div>
          <div class="flex-1 flex items-center gap-3 min-w-0">
            <FaysoLogo class="h-7 w-auto lg:hidden" />
            <div class="min-w-0">
              <div class="text-sm font-bold truncate">
                {navItems.find((n) => n.id === tab)?.label ?? 'Billing'}
              </div>
              <div class="text-[11px] text-base-content/60 hidden sm:block">
                FaySo Labs Billing · 1 USD = ₹{usdToInrRate}
              </div>
            </div>
          </div>
          <div class="flex-none flex items-center gap-1">
            {adminEmail && (
              <span class="badge badge-ghost badge-sm hidden md:inline-flex font-mono">
                {adminEmail}
              </span>
            )}
            <button
              type="button"
              onClick={() => setDark((d) => !d)}
              class="btn btn-ghost btn-sm btn-circle"
              title="Toggle Theme"
            >
              {dark ? <Sun class="w-4 h-4" /> : <Moon class="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => void refreshAll(adminKey)}
              class="btn btn-ghost btn-sm btn-circle"
              title="Refresh"
            >
              <RefreshCw class={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={logout}
              class="btn btn-ghost btn-sm btn-circle text-error lg:hidden"
              title="Sign Out"
            >
              <LogOut class="w-4 h-4" />
            </button>
          </div>
        </div>

        <main class="flex-1 p-4 md:p-6 pb-24 lg:pb-8 max-w-7xl w-full mx-auto">
          {tab === 'overview' && (
            <OverviewTab
              data={overview}
              loading={loading}
              onRunCron={async () => {
                const res = await billingApi.runCron(adminKey);
                notify(
                  `Expiry cron checked: ${res.summary.expiredCount} expired, ${res.summary.remindedCount} notified`,
                );
                await refreshAll(adminKey);
              }}
              onOpenTab={(next) => setTab(next)}
            />
          )}

          {tab === 'payments' && (
            <PaymentsTab
              payments={payments}
              onVerify={async (id, approved) => {
                await billingApi.verifyPayment(adminKey, id, approved);
                notify(approved ? 'Payment approved & subscription activated' : 'Payment rejected');
                await refreshAll(adminKey);
              }}
            />
          )}

          {tab === 'subscriptions' && (
            <SubscriptionsTab
              subscriptions={subscriptions}
              apps={apps}
              plans={plans}
              loading={loading}
              onRenew={async (payload) => {
                await billingApi.renewSubscription(adminKey, payload);
                notify(`Updated ${payload.appId}/${payload.tenantId}`);
                await refreshAll(adminKey);
              }}
            />
          )}

          {tab === 'apps' && (
            <AppsPlansTab
              apps={apps}
              plans={plans}
              webhooks={webhooks}
              usdToInrRate={usdToInrRate}
              onSaveApp={async (payload) => {
                await billingApi.saveApp(adminKey, payload);
                notify(`Saved app ${payload.id}`);
                await refreshAll(adminKey);
              }}
              onSavePlan={async (payload) => {
                await billingApi.savePlan(adminKey, payload);
                notify(`Saved plan ${payload.planCode}`);
                await refreshAll(adminKey);
              }}
              onUpdatePlan={async (planId, payload) => {
                await billingApi.updatePlan(adminKey, planId, payload);
                notify('Plan updated & synced live');
                await refreshAll(adminKey);
              }}
              onRetryWebhook={async (id) => {
                await billingApi.retryWebhook(adminKey, id);
                notify('Webhook retried');
                await refreshAll(adminKey);
              }}
            />
          )}
        </main>

        <div class="dock dock-sm lg:hidden border-t border-base-300 bg-base-100 z-30">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                type="button"
                key={item.id}
                onClick={() => setTab(item.id)}
                class={active ? 'dock-active text-primary' : ''}
              >
                <Icon class="w-4 h-4" />
                <span class="dock-label">{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div class="drawer-side z-40">
        <label htmlFor="billing-drawer-toggle" aria-label="close sidebar" class="drawer-overlay" />
        <aside class="bg-base-100 border-r border-base-300 w-64 min-h-full flex flex-col justify-between p-4">
          <div class="space-y-6">
            <div class="flex items-center gap-2.5 px-2 pt-1">
              <FaysoLogo class="h-8 w-auto" />
              <div class="min-w-0">
                <div class="text-sm font-extrabold leading-tight">FaySo Labs</div>
                <div class="text-[11px] text-base-content/60">Billing Console</div>
              </div>
            </div>

            <ul class="menu menu-sm w-full gap-1 p-0">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = tab === item.id;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setTab(item.id);
                        closeMobileDrawer();
                      }}
                      class={active ? 'menu-active font-semibold' : 'font-medium'}
                    >
                      <Icon class="w-4 h-4" />
                      <span>{item.label}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>

          <div class="pt-4 border-t border-base-300 space-y-2">
            {adminEmail && (
              <div class="px-2 text-[11px] text-base-content/60 truncate" title={adminEmail}>
                {adminEmail}
              </div>
            )}
            <button
              type="button"
              onClick={logout}
              class="btn btn-ghost btn-sm text-error w-full justify-start"
            >
              <LogOut class="w-4 h-4" />
              <span>Sign Out</span>
            </button>
            <div class="px-2 pt-2 border-t border-base-300/60">
              <a
                href="https://fayso.org"
                target="_blank"
                rel="noreferrer"
                class="inline-flex items-center gap-1.5 text-[11px] text-base-content/60 hover:text-base-content transition-colors"
              >
                <span>Powered by</span>
                <FaysoLogo class="h-3.5 w-auto" />
              </a>
            </div>
          </div>
        </aside>
      </div>

      {toast && (
        <div class="toast toast-top toast-end z-50">
          <div class="alert alert-info shadow-lg text-xs font-medium">
            <span>{toast}</span>
          </div>
        </div>
      )}
    </div>
  );
}
