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
  onSaveApp,
  onSavePlan,
  onUpdatePlan,
  onRetryWebhook,
}: {
  apps: Array<{ id: string; name: string; webhook_url?: string | null }>;
  plans: PlanRow[];
  webhooks: WebhookDeliveryRow[];
  usdToInrRate: number;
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
        <div class="card bg-base-100 border border-base-300 shadow-sm">
          <form onSubmit={(e) => void submitApp(e)} class="card-body p-5 gap-3">
            <div class="flex items-center gap-2">
              <Globe class="w-4 h-4 text-primary" />
              <h3 class="card-title text-sm">Register / Update App</h3>
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input
                type="text"
                required
                placeholder="App ID (e.g. edai)"
                value={appForm.id}
                onInput={(e) => setAppForm({ ...appForm, id: (e.target as HTMLInputElement).value })}
                class="input input-bordered input-sm w-full"
              />
              <input
                type="text"
                required
                placeholder="Display Name"
                value={appForm.name}
                onInput={(e) => setAppForm({ ...appForm, name: (e.target as HTMLInputElement).value })}
                class="input input-bordered input-sm w-full"
              />
            </div>
            <input
              type="url"
              placeholder="Webhook URL (https://.../api/webhooks/billing)"
              value={appForm.webhookUrl}
              onInput={(e) =>
                setAppForm({ ...appForm, webhookUrl: (e.target as HTMLInputElement).value })
              }
              class="input input-bordered input-sm w-full"
            />
            <input
              type="text"
              placeholder="HMAC Webhook Secret (optional)"
              value={appForm.webhookSecret}
              onInput={(e) =>
                setAppForm({ ...appForm, webhookSecret: (e.target as HTMLInputElement).value })
              }
              class="input input-bordered input-sm w-full"
            />
            <div>
              <button type="submit" disabled={busy === 'app'} class="btn btn-primary btn-sm">
                <Plus class="w-3.5 h-3.5" />
                <span>{busy === 'app' ? 'Saving...' : 'Save App'}</span>
              </button>
            </div>

            <div class="pt-2 space-y-1.5">
              {apps.map((a) => (
                <div
                  key={a.id}
                  class="flex items-center justify-between text-xs px-3 py-2 rounded-box bg-base-200 border border-base-300"
                >
                  <div>
                    <span class="font-semibold">{a.name}</span>{' '}
                    <span class="font-mono text-base-content/60">({a.id})</span>
                  </div>
                  <span class="truncate max-w-[180px] text-[11px] text-base-content/60">
                    {a.webhook_url || 'No webhook'}
                  </span>
                </div>
              ))}
            </div>
          </form>
        </div>

        <div class="card bg-base-100 border border-base-300 shadow-sm">
          <form onSubmit={(e) => void submitPlan(e)} class="card-body p-5 gap-3">
            <div class="flex items-center justify-between gap-2">
              <div class="flex items-center gap-2">
                <Layers class="w-4 h-4 text-success" />
                <h3 class="card-title text-sm">Create Plan</h3>
              </div>
              <span class="badge badge-ghost badge-sm font-mono">
                Live FX: 1 USD = ₹{usdToInrRate}
              </span>
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <select
                value={planForm.appId}
                onChange={(e) =>
                  setPlanForm({ ...planForm, appId: (e.target as HTMLSelectElement).value })
                }
                class="select select-bordered select-sm w-full"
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
                class="input input-bordered input-sm w-full"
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
              class="input input-bordered input-sm w-full"
            />
            <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-center">
              <input
                type="number"
                step="0.01"
                required
                placeholder="USD"
                value={planForm.priceUsd}
                onInput={(e) =>
                  setPlanForm({ ...planForm, priceUsd: (e.target as HTMLInputElement).value })
                }
                class="input input-bordered input-sm w-full"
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
                class="input input-bordered input-sm w-full"
              />
              <label class="label cursor-pointer justify-start gap-2">
                <input
                  type="checkbox"
                  class="checkbox checkbox-primary checkbox-xs"
                  checked={planForm.autoFx}
                  onChange={(e) =>
                    setPlanForm({ ...planForm, autoFx: (e.target as HTMLInputElement).checked })
                  }
                />
                <span class="label-text text-xs font-medium">Auto INR FX</span>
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
                class="input input-bordered input-sm w-full"
              />
            )}
            <textarea
              rows={2}
              placeholder="Feature highlights (one per line, shown on landing pages)"
              value={planForm.featuresText}
              onInput={(e) =>
                setPlanForm({ ...planForm, featuresText: (e.target as HTMLTextAreaElement).value })
              }
              class="textarea textarea-bordered textarea-sm w-full"
            />
            <div>
              <button type="submit" disabled={busy === 'plan'} class="btn btn-success btn-sm">
                <Plus class="w-3.5 h-3.5" />
                <span>{busy === 'plan' ? 'Saving...' : 'Create / Upsert Plan'}</span>
              </button>
            </div>
          </form>
        </div>
      </div>

      <div class="card bg-base-100 border border-base-300 shadow-sm">
        <div class="card-body p-5 gap-4">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 class="card-title text-sm">Live Plans &amp; Rate Editor</h3>
              <p class="text-xs text-base-content/60">
                Changes sync immediately to <span class="font-mono">/api/plans</span> for all app landing pages
              </p>
            </div>
            <div role="tablist" class="tabs tabs-box tabs-xs">
              <button
                type="button"
                role="tab"
                onClick={() => setSelectedAppFilter('all')}
                class={`tab font-semibold ${selectedAppFilter === 'all' ? 'tab-active' : ''}`}
              >
                All ({plans.length})
              </button>
              {apps.map((a) => (
                <button
                  type="button"
                  role="tab"
                  key={a.id}
                  onClick={() => setSelectedAppFilter(a.id)}
                  class={`tab font-semibold ${selectedAppFilter === a.id ? 'tab-active' : ''}`}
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
                  class={`card bg-base-200 border border-base-300 ${active ? '' : 'opacity-60'}`}
                >
                  <div class="card-body p-4 gap-2">
                    <div class="flex items-start justify-between gap-2">
                      <div>
                        <span class="text-[11px] font-mono uppercase text-primary font-semibold">
                          {p.app_id} · {p.plan_code}
                        </span>
                        <div class="text-sm font-bold">{p.name}</div>
                      </div>
                      <span
                        class={`badge badge-sm font-semibold ${
                          active ? 'badge-success badge-soft' : 'badge-ghost'
                        }`}
                      >
                        {active ? 'Active' : 'Archived'}
                      </span>
                    </div>

                    <div class="text-sm font-extrabold">
                      ${p.price_usd}{' '}
                      <span class="text-xs font-semibold text-base-content/60">
                        / ₹{effectiveInr.toLocaleString()} ({p.price_inr !== null ? 'Fixed INR' : 'Live FX'})
                      </span>
                    </div>
                    <div class="text-[11px] text-base-content/60">Duration: {p.duration_days} days</div>

                    <div class="card-actions pt-1">
                      <button
                        type="button"
                        onClick={() => openEdit(p)}
                        class="btn btn-primary btn-soft btn-xs"
                      >
                        <Pencil class="w-3 h-3" />
                        <span>Edit Rate</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void onUpdatePlan(p.id, { isActive: !active })}
                        class={`btn btn-soft btn-xs ${active ? 'btn-warning' : 'btn-success'}`}
                      >
                        {active ? <Archive class="w-3 h-3" /> : <CheckCircle2 class="w-3 h-3" />}
                        <span>{active ? 'Archive' : 'Activate'}</span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <div class="card bg-base-100 border border-base-300 shadow-sm">
        <div class="card-body p-5 gap-3">
          <div class="flex items-center gap-2">
            <Webhook class="w-4 h-4 text-secondary" />
            <h3 class="card-title text-sm">Recent Webhook Deliveries</h3>
          </div>
          {webhooks.length === 0 ? (
            <p class="text-xs text-base-content/60">No webhook deliveries recorded yet.</p>
          ) : (
            <div class="overflow-x-auto">
              <table class="table table-sm">
                <thead>
                  <tr>
                    <th>Event</th>
                    <th>App</th>
                    <th>Status</th>
                    <th>Attempts</th>
                    <th class="text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {webhooks.map((w) => (
                    <tr key={w.id}>
                      <td class="font-mono">{w.event}</td>
                      <td>{w.app_id}</td>
                      <td>
                        <span
                          class={`badge badge-sm font-semibold ${
                            w.success === 1 ? 'badge-success badge-soft' : 'badge-error badge-soft'
                          }`}
                        >
                          {w.success === 1
                            ? `OK (${w.status_code ?? 200})`
                            : `Failed (${w.status_code ?? 'ERR'})`}
                        </span>
                      </td>
                      <td class="text-base-content/70">{w.attempts}</td>
                      <td class="text-right">
                        <button
                          type="button"
                          onClick={() => void onRetryWebhook(w.id)}
                          class="btn btn-secondary btn-soft btn-xs"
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

      {editDraft && (
        <div class="modal modal-open">
          <div class="modal-box max-w-md border border-base-300">
            <span class="text-[11px] font-mono uppercase text-primary font-semibold">
              {editDraft.appId} · {editDraft.planCode}
            </span>
            <h3 class="text-base font-bold mb-3">Edit Plan &amp; Rate</h3>

            <form onSubmit={(e) => void saveEdit(e)} class="space-y-3">
              <label class="form-control w-full">
                <div class="label py-1">
                  <span class="label-text text-xs font-medium">Display Name</span>
                </div>
                <input
                  type="text"
                  required
                  value={editDraft.name}
                  onInput={(e) =>
                    setEditDraft({ ...editDraft, name: (e.target as HTMLInputElement).value })
                  }
                  class="input input-bordered input-sm w-full"
                />
              </label>

              <div class="grid grid-cols-2 gap-3">
                <label class="form-control w-full">
                  <div class="label py-1">
                    <span class="label-text text-xs font-medium">Price USD</span>
                  </div>
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={editDraft.priceUsd}
                    onInput={(e) =>
                      setEditDraft({ ...editDraft, priceUsd: (e.target as HTMLInputElement).value })
                    }
                    class="input input-bordered input-sm w-full"
                  />
                </label>

                <label class="form-control w-full">
                  <div class="label py-1">
                    <span class="label-text text-xs font-medium">Duration (Days)</span>
                  </div>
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
                    class="input input-bordered input-sm w-full"
                  />
                </label>
              </div>

              <div class="space-y-2">
                <label class="label cursor-pointer justify-start gap-2">
                  <input
                    type="checkbox"
                    class="checkbox checkbox-primary checkbox-xs"
                    checked={editDraft.autoFx}
                    onChange={(e) =>
                      setEditDraft({ ...editDraft, autoFx: (e.target as HTMLInputElement).checked })
                    }
                  />
                  <span class="label-text text-xs font-medium">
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
                    class="input input-bordered input-sm w-full"
                  />
                )}
              </div>

              <label class="form-control w-full">
                <div class="label py-1">
                  <span class="label-text text-xs font-medium">Feature Highlights (one per line)</span>
                </div>
                <textarea
                  rows={3}
                  value={editDraft.featuresText}
                  onInput={(e) =>
                    setEditDraft({
                      ...editDraft,
                      featuresText: (e.target as HTMLTextAreaElement).value,
                    })
                  }
                  class="textarea textarea-bordered textarea-sm w-full"
                />
              </label>

              <div class="modal-action">
                <button type="button" onClick={() => setEditDraft(null)} class="btn btn-ghost btn-sm">
                  Cancel
                </button>
                <button type="submit" disabled={busy === 'edit-plan'} class="btn btn-primary btn-sm">
                  {busy === 'edit-plan' ? 'Saving...' : 'Save & Sync Live'}
                </button>
              </div>
            </form>
          </div>
          <button
            type="button"
            class="modal-backdrop"
            aria-label="Close"
            onClick={() => setEditDraft(null)}
          />
        </div>
      )}
    </div>
  );
}
