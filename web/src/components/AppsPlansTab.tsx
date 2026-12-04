import { useState } from 'preact/hooks';
import { Globe, Layers, Plus, RotateCw, Webhook } from 'lucide-preact';
import type { PlanRow, WebhookDeliveryRow } from '../api';

export function AppsPlansTab({
  apps,
  plans,
  webhooks,
  dark,
  onSaveApp,
  onSavePlan,
  onRetryWebhook,
}: {
  apps: Array<{ id: string; name: string; webhook_url?: string | null }>;
  plans: PlanRow[];
  webhooks: WebhookDeliveryRow[];
  dark: boolean;
  onSaveApp: (payload: {
    id: string;
    name: string;
    webhookUrl?: string;
    webhookSecret?: string;
  }) => Promise<void>;
  onSavePlan: (payload: {
    appId: string;
    planCode: string;
    name: string;
    priceUsd: number;
    priceInr?: number;
    durationDays: number;
  }) => Promise<void>;
  onRetryWebhook: (id: string) => Promise<void>;
}) {
  const [appForm, setAppForm] = useState({ id: '', name: '', webhookUrl: '', webhookSecret: '' });
  const [planForm, setPlanForm] = useState({
    appId: apps[0]?.id ?? 'edai',
    planCode: '',
    name: '',
    priceUsd: '29',
    priceInr: '2499',
    durationDays: '30',
  });
  const [busy, setBusy] = useState<string | null>(null);

  const cardCls = dark
    ? 'bg-slate-900 border-slate-800 text-slate-100'
    : 'bg-white border-slate-200 text-slate-900';
  const inputCls = dark
    ? 'bg-slate-950 border-slate-700 text-slate-100 placeholder:text-slate-500'
    : 'bg-white border-slate-200 text-slate-900 placeholder:text-slate-400';
  const mutedCls = dark ? 'text-slate-400' : 'text-slate-500';

  const submitApp = async (e: Event) => {
    e.preventDefault();
    if (!appForm.id.trim() || !appForm.name.trim()) return;
    setBusy('app');
    try {
      await onSaveApp({
        id: appForm.id.trim(),
        name: appForm.name.trim(),
        webhookUrl: appForm.webhookUrl.trim() || undefined,
        webhookSecret: appForm.webhookSecret.trim() || undefined,
      });
      setAppForm({ id: '', name: '', webhookUrl: '', webhookSecret: '' });
    } finally {
      setBusy(null);
    }
  };

  const submitPlan = async (e: Event) => {
    e.preventDefault();
    if (!planForm.planCode.trim() || !planForm.name.trim()) return;
    setBusy('plan');
    try {
      await onSavePlan({
        appId: planForm.appId,
        planCode: planForm.planCode.trim(),
        name: planForm.name.trim(),
        priceUsd: Number(planForm.priceUsd) || 0,
        priceInr: planForm.priceInr.trim() ? Number(planForm.priceInr) : undefined,
        durationDays: Number(planForm.durationDays) || 30,
      });
      setPlanForm({ ...planForm, planCode: '', name: '' });
    } finally {
      setBusy(null);
    }
  };

  return (
    <div class="space-y-6 animate-enter">
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <form onSubmit={submitApp} class={`rounded-2xl border p-4 space-y-3 ${cardCls}`}>
          <div class="flex items-center gap-2">
            <Globe class="w-4 h-4 text-blue-500" />
            <h3 class="text-sm font-bold">Register / Update App</h3>
          </div>
          <div class="grid grid-cols-2 gap-2.5">
            <input
              type="text"
              required
              placeholder="App ID (e.g. edai)"
              value={appForm.id}
              onInput={(e) => setAppForm({ ...appForm, id: (e.target as HTMLInputElement).value })}
              class={`px-3 py-2 rounded-xl border text-xs ${inputCls}`}
            />
            <input
              type="text"
              required
              placeholder="Display Name"
              value={appForm.name}
              onInput={(e) => setAppForm({ ...appForm, name: (e.target as HTMLInputElement).value })}
              class={`px-3 py-2 rounded-xl border text-xs ${inputCls}`}
            />
          </div>
          <input
            type="url"
            placeholder="Webhook URL (https://.../api/webhooks/billing)"
            value={appForm.webhookUrl}
            onInput={(e) =>
              setAppForm({ ...appForm, webhookUrl: (e.target as HTMLInputElement).value })
            }
            class={`w-full px-3 py-2 rounded-xl border text-xs ${inputCls}`}
          />
          <input
            type="text"
            placeholder="HMAC Webhook Secret (optional)"
            value={appForm.webhookSecret}
            onInput={(e) =>
              setAppForm({ ...appForm, webhookSecret: (e.target as HTMLInputElement).value })
            }
            class={`w-full px-3 py-2 rounded-xl border text-xs ${inputCls}`}
          />
          <button
            type="submit"
            disabled={busy === 'app'}
            class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer"
          >
            <Plus class="w-3.5 h-3.5" />
            <span>{busy === 'app' ? 'Saving...' : 'Save App'}</span>
          </button>

          <div class="pt-2 space-y-1.5">
            {apps.map((a) => (
              <div
                key={a.id}
                class={`flex items-center justify-between text-xs px-3 py-2 rounded-xl border ${dark ? 'border-slate-800 bg-slate-950/50' : 'border-slate-100 bg-slate-50'}`}
              >
                <div>
                  <span class="font-semibold">{a.name}</span>{' '}
                  <span class={`font-mono ${mutedCls}`}>({a.id})</span>
                </div>
                <span class={`truncate max-w-[180px] text-[11px] ${mutedCls}`}>
                  {a.webhook_url || 'No webhook'}
                </span>
              </div>
            ))}
          </div>
        </form>

        <form onSubmit={submitPlan} class={`rounded-2xl border p-4 space-y-3 ${cardCls}`}>
          <div class="flex items-center gap-2">
            <Layers class="w-4 h-4 text-emerald-500" />
            <h3 class="text-sm font-bold">Add / Update Plan (USD + INR)</h3>
          </div>
          <div class="grid grid-cols-2 gap-2.5">
            <select
              value={planForm.appId}
              onChange={(e) =>
                setPlanForm({ ...planForm, appId: (e.target as HTMLSelectElement).value })
              }
              class={`px-3 py-2 rounded-xl border text-xs ${inputCls}`}
            >
              {apps.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
            <input
              type="text"
              required
              placeholder="Plan Code (pro_monthly)"
              value={planForm.planCode}
              onInput={(e) =>
                setPlanForm({ ...planForm, planCode: (e.target as HTMLInputElement).value })
              }
              class={`px-3 py-2 rounded-xl border text-xs ${inputCls}`}
            />
          </div>
          <input
            type="text"
            required
            placeholder="Plan Display Name (e.g. Pro Monthly)"
            value={planForm.name}
            onInput={(e) =>
              setPlanForm({ ...planForm, name: (e.target as HTMLInputElement).value })
            }
            class={`w-full px-3 py-2 rounded-xl border text-xs ${inputCls}`}
          />
          <div class="grid grid-cols-3 gap-2.5">
            <input
              type="number"
              step="0.01"
              required
              placeholder="USD"
              value={planForm.priceUsd}
              onInput={(e) =>
                setPlanForm({ ...planForm, priceUsd: (e.target as HTMLInputElement).value })
              }
              class={`px-3 py-2 rounded-xl border text-xs ${inputCls}`}
            />
            <input
              type="number"
              step="1"
              placeholder="INR"
              value={planForm.priceInr}
              onInput={(e) =>
                setPlanForm({ ...planForm, priceInr: (e.target as HTMLInputElement).value })
              }
              class={`px-3 py-2 rounded-xl border text-xs ${inputCls}`}
            />
            <input
              type="number"
              min="1"
              required
              placeholder="Days"
              value={planForm.durationDays}
              onInput={(e) =>
                setPlanForm({ ...planForm, durationDays: (e.target as HTMLInputElement).value })
              }
              class={`px-3 py-2 rounded-xl border text-xs ${inputCls}`}
            />
          </div>
          <button
            type="submit"
            disabled={busy === 'plan'}
            class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
          >
            <Plus class="w-3.5 h-3.5" />
            <span>{busy === 'plan' ? 'Saving...' : 'Save Plan'}</span>
          </button>

          <div class="pt-2 space-y-1.5 max-h-44 overflow-y-auto">
            {plans.map((p) => (
              <div
                key={`${p.app_id}:${p.plan_code}`}
                class={`flex items-center justify-between text-xs px-3 py-2 rounded-xl border ${dark ? 'border-slate-800 bg-slate-950/50' : 'border-slate-100 bg-slate-50'}`}
              >
                <div>
                  <span class="font-semibold">{p.name}</span>{' '}
                  <span class={`font-mono ${mutedCls}`}>
                    ({p.app_id}/{p.plan_code})
                  </span>
                </div>
                <span class="font-mono font-semibold">
                  ${p.price_usd} · ₹{p.price_inr ?? Math.round(p.price_usd * 85)} /{' '}
                  {p.duration_days}d
                </span>
              </div>
            ))}
          </div>
        </form>
      </div>

      <div class={`rounded-2xl border p-4 space-y-3 ${cardCls}`}>
        <div class="flex items-center gap-2">
          <Webhook class="w-4 h-4 text-violet-500" />
          <h3 class="text-sm font-bold">Recent Webhook Deliveries</h3>
        </div>
        {webhooks.length === 0 ? (
          <p class={`text-xs ${mutedCls}`}>No webhook deliveries recorded yet.</p>
        ) : (
          <div class="overflow-x-auto">
            <table class="w-full text-left text-xs">
              <thead class={dark ? 'text-slate-400' : 'text-slate-500'}>
                <tr>
                  <th class="py-2 pr-3 font-semibold">Event</th>
                  <th class="py-2 pr-3 font-semibold">App</th>
                  <th class="py-2 pr-3 font-semibold">Status</th>
                  <th class="py-2 pr-3 font-semibold">Attempts</th>
                  <th class="py-2 text-right font-semibold">Action</th>
                </tr>
              </thead>
              <tbody class={dark ? 'divide-y divide-slate-800' : 'divide-y divide-slate-100'}>
                {webhooks.map((w) => (
                  <tr key={w.id}>
                    <td class="py-2.5 pr-3 font-mono">{w.event}</td>
                    <td class="py-2.5 pr-3">{w.app_id}</td>
                    <td class="py-2.5 pr-3">
                      <span
                        class={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                          w.success === 1
                            ? 'bg-emerald-500/15 text-emerald-500'
                            : 'bg-rose-500/15 text-rose-500'
                        }`}
                      >
                        {w.success === 1
                          ? `OK (${w.status_code ?? 200})`
                          : `Failed (${w.status_code ?? 'ERR'})`}
                      </span>
                    </td>
                    <td class={`py-2.5 pr-3 ${mutedCls}`}>{w.attempts}</td>
                    <td class="py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => onRetryWebhook(w.id)}
                        class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-violet-500/15 text-violet-500 hover:bg-violet-500/25 font-semibold cursor-pointer"
                      >
                        <RotateCw class="w-3 h-3" />
                        <span>Retry</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
