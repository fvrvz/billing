import { useMemo, useState } from 'preact/hooks';
import { Archive, CheckCircle2, Globe, Layers, Pencil, Plus, RotateCw, Webhook } from 'lucide-preact';
import type { PlanRow, WebhookDeliveryRow } from '../api';

interface PlanEditDraft {
  id: string;
  appId: string;
  planCode: string;
  name: string;
  priceUsd: string;
  autoFx: boolean;
  priceInr: string;
  durationDays: string;
  description: string;
  featuresText: string;
  isActive: boolean;
}

function parseFeaturesList(plan: PlanRow): string[] {
  if (Array.isArray(plan.features)) return plan.features;
  if (!plan.features_json) return [];
  try {
    const parsed = JSON.parse(plan.features_json) as unknown;
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function AppsPlansTab({
  apps,
  plans,
  webhooks,
  usdToInrRate,
  dark,
  onSaveApp,
  onSavePlan,
  onUpdatePlan,
  onRetryWebhook,
}: {
  apps: Array<{ id: string; name: string; webhook_url?: string | null }>;
  plans: PlanRow[];
  webhooks: WebhookDeliveryRow[];
  usdToInrRate: number;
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
    priceInr?: number | null;
    durationDays: number;
    description?: string | null;
    features?: string[];
  }) => Promise<void>;
  onUpdatePlan: (
    planId: string,
    payload: {
      name?: string;
      priceUsd?: number;
      priceInr?: number | null;
      durationDays?: number;
      description?: string | null;
      features?: string[];
      isActive?: boolean;
    },
  ) => Promise<void>;
  onRetryWebhook: (id: string) => Promise<void>;
}) {
  const [selectedAppFilter, setSelectedAppFilter] = useState<string>('all');
  const [appForm, setAppForm] = useState({ id: '', name: '', webhookUrl: '', webhookSecret: '' });
  const [planForm, setPlanForm] = useState({
    appId: apps[0]?.id ?? 'edai',
    planCode: '',
    name: '',
    priceUsd: '29',
    autoFx: true,
    priceInr: '',
    durationDays: '30',
    description: '',
    featuresText: '',
  });
  const [editDraft, setEditDraft] = useState<PlanEditDraft | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const cardCls = dark
    ? 'bg-slate-900 border-slate-800 text-slate-100'
    : 'bg-white border-slate-200 text-slate-900';
  const inputCls = dark
    ? 'bg-slate-950 border-slate-700 text-slate-100 placeholder:text-slate-500'
    : 'bg-white border-slate-200 text-slate-900 placeholder:text-slate-400';
  const mutedCls = dark ? 'text-slate-400' : 'text-slate-500';

  const filteredPlans = useMemo(
    () =>
      selectedAppFilter === 'all' ? plans : plans.filter((p) => p.app_id === selectedAppFilter),
    [plans, selectedAppFilter],
  );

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
      const features = planForm.featuresText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean);
      await onSavePlan({
        appId: planForm.appId,
        planCode: planForm.planCode.trim(),
        name: planForm.name.trim(),
        priceUsd: Number(planForm.priceUsd) || 0,
        priceInr: planForm.autoFx ? null : Number(planForm.priceInr) || 0,
        durationDays: Number(planForm.durationDays) || 30,
        description: planForm.description.trim() || null,
        features,
      });
      setPlanForm({
        ...planForm,
        planCode: '',
        name: '',
        priceInr: '',
        description: '',
        featuresText: '',
      });
    } finally {
      setBusy(null);
    }
  };

  const openEdit = (p: PlanRow) => {
    const features = parseFeaturesList(p);
    setEditDraft({
      id: p.id,
      appId: p.app_id,
      planCode: p.plan_code,
      name: p.name,
      priceUsd: String(p.price_usd),
      autoFx: p.price_inr === null,
      priceInr: p.price_inr !== null ? String(p.price_inr) : '',
      durationDays: String(p.duration_days),
      description: p.description ?? '',
      featuresText: features.join('\n'),
      isActive: p.is_active === 1,
    });
  };

  const saveEdit = async (e: Event) => {
    e.preventDefault();
    if (!editDraft) return;
    setBusy('edit-plan');
    try {
      const features = editDraft.featuresText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean);
      await onUpdatePlan(editDraft.id, {
        name: editDraft.name.trim(),
        priceUsd: Number(editDraft.priceUsd) || 0,
        priceInr: editDraft.autoFx ? null : Number(editDraft.priceInr) || 0,
        durationDays: Math.max(1, Number(editDraft.durationDays) || 30),
        description: editDraft.description.trim() || null,
        features,
        isActive: editDraft.isActive,
      });
      setEditDraft(null);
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
          <div class="flex items-center justify-between">
            <div class="flex items-center gap-2">
              <Layers class="w-4 h-4 text-emerald-500" />
              <h3 class="text-sm font-bold">Create Plan</h3>
            </div>
            <span class={`text-[11px] font-mono ${mutedCls}`}>Live FX: 1 USD = ₹{usdToInrRate}</span>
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
              min="1"
              required
              placeholder="Days"
              value={planForm.durationDays}
              onInput={(e) =>
                setPlanForm({ ...planForm, durationDays: (e.target as HTMLInputElement).value })
              }
              class={`px-3 py-2 rounded-xl border text-xs ${inputCls}`}
            />
            <label class="flex items-center gap-1.5 text-[11px] font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={planForm.autoFx}
                onChange={(e) =>
                  setPlanForm({ ...planForm, autoFx: (e.target as HTMLInputElement).checked })
                }
              />
              <span>Auto INR FX</span>
            </label>
          </div>
          {!planForm.autoFx && (
            <input
              type="number"
              step="1"
              placeholder="Fixed INR Override (e.g. 2499)"
              value={planForm.priceInr}
              onInput={(e) =>
                setPlanForm({ ...planForm, priceInr: (e.target as HTMLInputElement).value })
              }
              class={`w-full px-3 py-2 rounded-xl border text-xs ${inputCls}`}
            />
          )}
          <textarea
            rows={2}
            placeholder="Feature highlights (one per line, shown on landing pages)"
            value={planForm.featuresText}
            onInput={(e) =>
              setPlanForm({ ...planForm, featuresText: (e.target as HTMLTextAreaElement).value })
            }
            class={`w-full px-3 py-2 rounded-xl border text-xs ${inputCls}`}
          />
          <button
            type="submit"
            disabled={busy === 'plan'}
            class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
          >
            <Plus class="w-3.5 h-3.5" />
            <span>{busy === 'plan' ? 'Saving...' : 'Create / Upsert Plan'}</span>
          </button>
        </form>
      </div>

      <div class={`rounded-2xl border p-4 space-y-3 ${cardCls}`}>
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 class="text-sm font-bold">Live Plans &amp; Rate Editor</h3>
            <p class={`text-xs ${mutedCls}`}>
              Changes sync immediately to <span class="font-mono">/api/plans</span> for all app landing pages
            </p>
          </div>
          <div class="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setSelectedAppFilter('all')}
              class={`px-3 py-1 rounded-full text-xs font-semibold cursor-pointer ${
                selectedAppFilter === 'all'
                  ? 'bg-blue-600 text-white'
                  : dark
                    ? 'bg-slate-800 text-slate-300'
                    : 'bg-slate-100 text-slate-700'
              }`}
            >
              All ({plans.length})
            </button>
            {apps.map((a) => (
              <button
                type="button"
                key={a.id}
                onClick={() => setSelectedAppFilter(a.id)}
                class={`px-3 py-1 rounded-full text-xs font-semibold cursor-pointer ${
                  selectedAppFilter === a.id
                    ? 'bg-blue-600 text-white'
                    : dark
                      ? 'bg-slate-800 text-slate-300'
                      : 'bg-slate-100 text-slate-700'
                }`}
              >
                {a.name}
              </button>
            ))}
          </div>
        </div>

        <div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {filteredPlans.map((p) => {
            const effectiveInr = p.price_inr ?? Math.round(p.price_usd * usdToInrRate);
            const active = p.is_active === 1;
            return (
              <div
                key={p.id}
                class={`rounded-2xl border p-3.5 space-y-2 ${
                  dark ? 'border-slate-800 bg-slate-950/60' : 'border-slate-200 bg-slate-50/70'
                } ${active ? '' : 'opacity-60'}`}
              >
                <div class="flex items-start justify-between gap-2">
                  <div>
                    <span class="text-[11px] font-mono uppercase text-blue-500 font-semibold">
                      {p.app_id} · {p.plan_code}
                    </span>
                    <div class="text-sm font-bold">{p.name}</div>
                  </div>
                  <span
                    class={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                      active
                        ? 'bg-emerald-500/15 text-emerald-500'
                        : 'bg-slate-500/20 text-slate-400'
                    }`}
                  >
                    {active ? 'Active' : 'Archived'}
                  </span>
                </div>

                <div class="text-sm font-extrabold">
                  ${p.price_usd}{' '}
                  <span class={`text-xs font-semibold ${mutedCls}`}>
                    / ₹{effectiveInr.toLocaleString()} ({p.price_inr !== null ? 'Fixed INR' : 'Live FX'})
                  </span>
                </div>
                <div class={`text-[11px] ${mutedCls}`}>Duration: {p.duration_days} days</div>

                <div class="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => openEdit(p)}
                    class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-600/15 text-blue-500 hover:bg-blue-600/25 text-xs font-semibold cursor-pointer"
                  >
                    <Pencil class="w-3 h-3" />
                    <span>Edit Rate</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void onUpdatePlan(p.id, { isActive: !active })}
                    class={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                      active
                        ? 'bg-amber-500/15 text-amber-500 hover:bg-amber-500/25'
                        : 'bg-emerald-500/15 text-emerald-500 hover:bg-emerald-500/25'
                    }`}
                  >
                    {active ? <Archive class="w-3 h-3" /> : <CheckCircle2 class="w-3 h-3" />}
                    <span>{active ? 'Archive' : 'Activate'}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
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

      {editDraft && (
        <div class="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={saveEdit}
            class={`w-full max-w-md rounded-2xl border p-5 space-y-3.5 shadow-xl animate-enter ${cardCls}`}
          >
            <div>
              <span class="text-[11px] font-mono uppercase text-blue-500 font-semibold">
                {editDraft.appId} · {editDraft.planCode}
              </span>
              <h3 class="text-base font-bold">Edit Plan &amp; Rate</h3>
            </div>

            <label class="block text-xs font-medium space-y-1">
              <span>Display Name</span>
              <input
                type="text"
                required
                value={editDraft.name}
                onInput={(e) =>
                  setEditDraft({ ...editDraft, name: (e.target as HTMLInputElement).value })
                }
                class={`w-full px-3 py-2 rounded-xl border text-xs ${inputCls}`}
              />
            </label>

            <div class="grid grid-cols-2 gap-3">
              <label class="block text-xs font-medium space-y-1">
                <span>Price USD</span>
                <input
                  type="number"
                  step="0.01"
                  required
                  value={editDraft.priceUsd}
                  onInput={(e) =>
                    setEditDraft({ ...editDraft, priceUsd: (e.target as HTMLInputElement).value })
                  }
                  class={`w-full px-3 py-2 rounded-xl border text-xs ${inputCls}`}
                />
              </label>

              <label class="block text-xs font-medium space-y-1">
                <span>Duration (Days)</span>
                <input
                  type="number"
                  min="1"
                  required
                  value={editDraft.durationDays}
                  onInput={(e) =>
                    setEditDraft({
                      ...editDraft,
                      durationDays: (e.target as HTMLInputElement).value,
                    })
                  }
                  class={`w-full px-3 py-2 rounded-xl border text-xs ${inputCls}`}
                />
              </label>
            </div>

            <div class="space-y-2">
              <label class="flex items-center gap-2 text-xs font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={editDraft.autoFx}
                  onChange={(e) =>
                    setEditDraft({ ...editDraft, autoFx: (e.target as HTMLInputElement).checked })
                  }
                />
                <span>
                  Auto INR via Live FX (≈ ₹
                  {Math.round((Number(editDraft.priceUsd) || 0) * usdToInrRate).toLocaleString()})
                </span>
              </label>

              {!editDraft.autoFx && (
                <input
                  type="number"
                  step="1"
                  required
                  placeholder="Fixed INR price"
                  value={editDraft.priceInr}
                  onInput={(e) =>
                    setEditDraft({ ...editDraft, priceInr: (e.target as HTMLInputElement).value })
                  }
                  class={`w-full px-3 py-2 rounded-xl border text-xs ${inputCls}`}
                />
              )}
            </div>

            <label class="block text-xs font-medium space-y-1">
              <span>Feature Highlights (one per line)</span>
              <textarea
                rows={3}
                value={editDraft.featuresText}
                onInput={(e) =>
                  setEditDraft({
                    ...editDraft,
                    featuresText: (e.target as HTMLTextAreaElement).value,
                  })
                }
                class={`w-full px-3 py-2 rounded-xl border text-xs ${inputCls}`}
              />
            </label>

            <div class="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditDraft(null)}
                class={`px-3.5 py-2 rounded-xl border text-xs font-semibold cursor-pointer ${inputCls}`}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy === 'edit-plan'}
                class="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
              >
                {busy === 'edit-plan' ? 'Saving...' : 'Save & Sync Live'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
