import { useCallback, useEffect, useState } from 'preact/hooks';
import {
  CreditCard,
  LayoutDashboard,
  Lock,
  LogOut,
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
  const [dark, setDark] = useState<boolean>(() => loadThemePreference());
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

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

  useEffect(() => {
    try {
      localStorage.setItem(THEME_STORAGE, dark ? 'dark' : 'light');
      document.documentElement.classList.toggle('dark', dark);
      document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
    } catch {
      // ignore storage errors
    }
  }, [dark]);

  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [payments, setPayments] = useState<PaymentRow[]>([]);
  const [subscriptions, setSubscriptions] = useState<SubscriptionRow[]>([]);
  const [apps, setApps] = useState<Array<{ id: string; name: string; webhook_url?: string | null }>>([]);
  const [plans, setPlans] = useState<PlanRow[]>([]);
  const [usdToInrRate, setUsdToInrRate] = useState<number>(85);
  const [webhooks, setWebhooks] = useState<WebhookDeliveryRow[]>([]);

  const notify = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 3500);
  };

  const refreshAll = useCallback(
    async (key: string) => {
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
    },
    [],
  );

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
      <div
        class={`min-h-screen flex items-center justify-center p-4 ${
          dark ? 'bg-slate-950 text-slate-300' : 'bg-slate-50 text-slate-600'
        }`}
      >
        <div class="text-xs font-medium">Checking admin session...</div>
      </div>
    );
  }

  if (!adminKey) {
    return (
      <div
        class={`min-h-screen flex items-center justify-center p-4 ${
          dark ? 'bg-slate-950 text-slate-100' : 'bg-slate-50 text-slate-900'
        }`}
      >
        <form
          onSubmit={(e) => void handleLogin(e)}
          class={`w-full max-w-sm rounded-3xl border p-6 space-y-4 shadow-2xl animate-enter ${
            dark ? 'border-slate-800 bg-slate-900' : 'border-slate-200 bg-white'
          }`}
        >
          <div class="flex items-center justify-between gap-2.5">
            <div class="flex items-center gap-2.5">
              <div class="w-9 h-9 rounded-xl bg-blue-600/20 text-blue-500 flex items-center justify-center">
                <Lock class="w-5 h-5" />
              </div>
              <div>
                <h1 class="text-base font-bold">FVRVZ Billing Admin</h1>
                <p class={`text-xs ${dark ? 'text-slate-400' : 'text-slate-500'}`}>
                  Sign in to Billing Control
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setDark((d) => !d)}
              class={`p-2 rounded-xl cursor-pointer ${
                dark ? 'hover:bg-slate-800 text-slate-300' : 'hover:bg-slate-100 text-slate-600'
              }`}
              title="Toggle Theme"
            >
              {dark ? <Sun class="w-4 h-4" /> : <Moon class="w-4 h-4" />}
            </button>
          </div>
          {loginError && (
            <div class="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-400">
              {loginError}
            </div>
          )}
          <div class="space-y-3">
            <input
              type="email"
              required
              autoComplete="username"
              value={emailInput}
              onInput={(e) => setEmailInput((e.target as HTMLInputElement).value)}
              placeholder="Admin Email"
              class={`w-full px-3.5 py-2.5 rounded-xl border text-xs outline-none ${
                dark
                  ? 'border-slate-700 bg-slate-950 text-white'
                  : 'border-slate-300 bg-slate-50 text-slate-900'
              }`}
            />
            <input
              type="password"
              required
              autoComplete="current-password"
              value={passwordInput}
              onInput={(e) => setPasswordInput((e.target as HTMLInputElement).value)}
              placeholder="Admin Password"
              class={`w-full px-3.5 py-2.5 rounded-xl border text-xs outline-none ${
                dark
                  ? 'border-slate-700 bg-slate-950 text-white'
                  : 'border-slate-300 bg-slate-50 text-slate-900'
              }`}
            />
          </div>
          <button
            type="submit"
            disabled={loggingIn}
            class="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
          >
            {loggingIn ? 'Signing in...' : 'Sign In'}
          </button>
        </form>
      </div>
    );
  }

  const navItems: Array<{ id: Tab; label: string; icon: typeof LayoutDashboard }> = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'payments', label: 'Payments', icon: CreditCard },
    { id: 'subscriptions', label: 'Clients', icon: Users },
    { id: 'apps', label: 'Apps & Plans', icon: Settings },
  ];

  const shellCls = dark ? 'bg-slate-950 text-slate-100' : 'bg-slate-50 text-slate-900';
  const sidebarCls = dark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200';

  return (
    <div class={`min-h-screen flex flex-col md:flex-row ${shellCls}`}>
      <aside class={`hidden md:flex md:w-60 md:flex-col border-r p-4 justify-between ${sidebarCls}`}>
        <div class="space-y-6">
          <div class="px-2">
            <div class="text-sm font-extrabold tracking-tight">FVRVZ Billing</div>
            <div class="text-[11px] text-slate-400 truncate" title={adminEmail || undefined}>
              {adminEmail || 'Central Payment Control'}
            </div>
          </div>
          <nav class="space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  type="button"
                  key={item.id}
                  onClick={() => setTab(item.id)}
                  class={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-semibold cursor-pointer transition-colors ${
                    active
                      ? 'bg-blue-600 text-white'
                      : dark
                        ? 'text-slate-300 hover:bg-slate-800'
                        : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <Icon class="w-4 h-4" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div class="flex items-center justify-between pt-4 border-t border-slate-800/60">
          <button
            type="button"
            onClick={() => setDark(!dark)}
            class="p-2 rounded-xl hover:bg-slate-800/40 cursor-pointer"
            title="Toggle Theme"
          >
            {dark ? <Sun class="w-4 h-4" /> : <Moon class="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={() => void refreshAll(adminKey)}
            class="p-2 rounded-xl hover:bg-slate-800/40 cursor-pointer"
            title="Refresh"
          >
            <RefreshCw class={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={logout}
            class="p-2 rounded-xl text-rose-500 hover:bg-rose-500/10 cursor-pointer"
            title="Sign Out"
          >
            <LogOut class="w-4 h-4" />
          </button>
        </div>
      </aside>

      <header class={`md:hidden flex items-center justify-between px-4 py-3 border-b ${sidebarCls}`}>
        <span class="text-sm font-extrabold">FVRVZ Billing</span>
        <div class="flex items-center gap-1.5">
          <button type="button" onClick={() => setDark(!dark)} class="p-2 rounded-lg">
            {dark ? <Sun class="w-4 h-4" /> : <Moon class="w-4 h-4" />}
          </button>
          <button type="button" onClick={() => void refreshAll(adminKey)} class="p-2 rounded-lg">
            <RefreshCw class={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <button type="button" onClick={logout} class="p-2 rounded-lg text-rose-500">
            <LogOut class="w-4 h-4" />
          </button>
        </div>
      </header>

      <main class="flex-1 p-4 md:p-6 pb-24 md:pb-8 max-w-6xl w-full mx-auto">
        {toast && (
          <div class="mb-4 rounded-xl border border-blue-500/40 bg-blue-500/15 px-4 py-2.5 text-xs font-medium text-blue-400">
            {toast}
          </div>
        )}

        {tab === 'overview' && (
          <OverviewTab
            data={overview}
            loading={loading}
            dark={dark}
            onRunCron={async () => {
              const res = await billingApi.runCron(adminKey);
              notify(
                `Expiry check done: ${res.summary.expiredCount} expired, ${res.summary.remindedCount} expiring soon`,
              );
              await refreshAll(adminKey);
            }}
            onOpenTab={(next) => setTab(next)}
          />
        )}

        {tab === 'payments' && (
          <PaymentsTab
            payments={payments}
            dark={dark}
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
            dark={dark}
            onRenew={async (payload) => {
              await billingApi.renewSubscription(adminKey, payload);
              notify('Subscription updated');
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
            dark={dark}
            onSaveApp={async (payload) => {
              await billingApi.saveApp(adminKey, payload);
              notify('App saved');
              await refreshAll(adminKey);
            }}
            onSavePlan={async (payload) => {
              await billingApi.savePlan(adminKey, payload);
              notify('Plan saved');
              await refreshAll(adminKey);
            }}
            onUpdatePlan={async (planId, payload) => {
              await billingApi.updatePlan(adminKey, planId, payload);
              notify('Plan updated & synced');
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

      <nav class={`md:hidden fixed bottom-0 inset-x-0 border-t grid grid-cols-4 ${sidebarCls}`}>
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              type="button"
              key={item.id}
              onClick={() => setTab(item.id)}
              class={`flex flex-col items-center py-2.5 text-[11px] font-semibold ${
                active ? 'text-blue-500' : 'text-slate-400'
              }`}
            >
              <Icon class="w-4 h-4 mb-0.5" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
