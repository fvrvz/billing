import { useMemo, useState } from 'preact/hooks';
import {
  ArrowLeftRight,
  CalendarPlus,
  Copy,
  ExternalLink,
  PauseCircle,
  PlayCircle,
  Search,
  Users,
} from 'lucide-preact';
import type { PlanRow, SubscriptionRow } from '../api';

interface RenewDraft {
  mode: 'renew' | 'change_plan' | 'suspend';
  appId: string;
  tenantId: string;
  planCode: string;
  durationDays: string;
  amountUsd: string;
  notes: string;
  status: 'active' | 'suspended';
}

export function SubscriptionsTab({
  subscriptions,
  apps,
  plans,
  loading,
  onRenew,
}: {
  subscriptions: SubscriptionRow[];
  apps: Array<{ id: string; name: string }>;
  plans: PlanRow[];
  loading: boolean;
  onRenew: (payload: {
    appId: string;
    tenantId: string;
    planCode: string;
    durationDays?: number;
    amountUsd?: number;
    notes?: string;
    status?: 'active' | 'suspended';
  }) => Promise<void>;
}) {
  const [search, setSearch] = useState('');
  const [appFilter, setAppFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [draft, setDraft] = useState<RenewDraft | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const appCounts = useMemo(() => {
    const counts: Record<string, { total: number; active: number }> = {
      all: { total: subscriptions.length, active: 0 },
    };
    for (const s of subscriptions) {
      if (!counts[s.app_id]) counts[s.app_id] = { total: 0, active: 0 };
      counts[s.app_id].total += 1;
      if (s.status === 'active') {
        counts[s.app_id].active += 1;
        counts.all.active += 1;
      }
    }
    return counts;
  }, [subscriptions]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return subscriptions.filter((s) => {
      if (appFilter !== 'all' && s.app_id !== appFilter) return false;
      if (statusFilter !== 'all' && s.status !== statusFilter) return false;
      if (!q) return true;
      return (
        s.tenant_id.toLowerCase().includes(q) ||
        s.app_id.toLowerCase().includes(q) ||
        s.plan_code.toLowerCase().includes(q)
      );
    });
  }, [subscriptions, search, appFilter, statusFilter]);

  const activePlansForApp = (appId: string) =>
    plans.filter((p) => p.app_id === appId && p.is_active === 1);

  const openModal = (
    sub?: SubscriptionRow,
    mode: 'renew' | 'change_plan' | 'suspend' = 'renew',
  ) => {
    const fallbackApp = appFilter !== 'all' ? appFilter : (apps[0]?.id ?? 'edai');
    const appId = sub?.app_id ?? fallbackApp;
    const appPlans = activePlansForApp(appId);
    const currentPlan = appPlans.find((p) => p.plan_code === sub?.plan_code) ?? appPlans[0];
    setDraft({
      mode,
      appId,
      tenantId: sub?.tenant_id ?? '',
      planCode: sub?.plan_code ?? currentPlan?.plan_code ?? 'pro_monthly',
      durationDays: String(currentPlan?.duration_days ?? 30),
      amountUsd: '',
      notes: mode === 'change_plan' ? 'Plan changed by admin' : '',
      status: mode === 'suspend' ? 'suspended' : 'active',
    });
  };

  const handlePlanChangeInModal = (nextPlanCode: string) => {
    if (!draft) return;
    const picked = plans.find((p) => p.app_id === draft.appId && p.plan_code === nextPlanCode);
    setDraft({
      ...draft,
      planCode: nextPlanCode,
      durationDays: picked ? String(picked.duration_days) : draft.durationDays,
    });
  };

  const handleSubmit = async (e: Event) => {
    e.preventDefault();
    if (!draft || !draft.tenantId.trim()) return;
    setSaving(true);
    try {
      const days = Number(draft.durationDays);
      const amt = draft.amountUsd.trim() ? Number(draft.amountUsd) : undefined;
      await onRenew({
        appId: draft.appId,
        tenantId: draft.tenantId.trim(),
        planCode: draft.planCode,
        durationDays: Number.isFinite(days) && days > 0 ? days : undefined,
        amountUsd: amt !== undefined && Number.isFinite(amt) ? amt : undefined,
        notes: draft.notes.trim() || undefined,
        status: draft.status,
      });
      setDraft(null);
    } finally {
      setSaving(false);
    }
  };

  const copyCheckoutLink = (appId: string, tenantId: string) => {
    const url = `${window.location.origin}/pay/${encodeURIComponent(appId)}/${encodeURIComponent(tenantId)}`;
    void navigator.clipboard?.writeText(url);
    setCopiedId(`${appId}:${tenantId}`);
    window.setTimeout(() => setCopiedId(null), 2000);
  };

  const statusBadge = (status: string) => {
    if (status === 'active') return 'badge-success badge-soft';
    if (status === 'suspended') return 'badge-error badge-soft';
    return 'badge-warning badge-soft';
  };

  const modalPlans = draft ? activePlansForApp(draft.appId) : [];

  return (
    <div class="space-y-4 animate-enter">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 class="text-lg font-bold tracking-tight">App-Wise Client Subscriptions</h2>
          <p class="text-xs text-base-content/60">
            Switch plans, renew subscriptions, record manual fees, or suspend/reactivate tenants
          </p>
        </div>
        <button
          type="button"
          onClick={() => openModal(undefined, 'renew')}
          class="btn btn-primary btn-sm"
        >
          <CalendarPlus class="w-3.5 h-3.5" />
          <span>Grant / Renew Client</span>
        </button>
      </div>

      <div class="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setAppFilter('all')}
          class={`btn btn-xs ${appFilter === 'all' ? 'btn-primary' : 'btn-outline'}`}
        >
          All Apps ({appCounts.all?.active ?? 0}/{appCounts.all?.total ?? 0} active)
        </button>
        {apps.map((a) => {
          const c = appCounts[a.id] ?? { total: 0, active: 0 };
          return (
            <button
              type="button"
              key={a.id}
              onClick={() => setAppFilter(a.id)}
              class={`btn btn-xs ${appFilter === a.id ? 'btn-primary' : 'btn-outline'}`}
            >
              {a.name} ({c.active}/{c.total})
            </button>
          );
        })}
      </div>

      <div class="card bg-base-100 border border-base-300 shadow-sm">
        <div class="card-body p-3 flex-row flex-wrap gap-2.5 items-center">
          <label class="input input-bordered input-sm flex items-center gap-2 flex-1 min-w-[200px]">
            <Search class="w-4 h-4 text-base-content/50" />
            <input
              type="text"
              value={search}
              onInput={(e) => setSearch((e.target as HTMLInputElement).value)}
              placeholder="Search tenant ID, app, or plan..."
              class="grow"
            />
          </label>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter((e.target as HTMLSelectElement).value)}
            class="select select-bordered select-sm w-full sm:w-auto"
          >
            <option value="all">All Statuses</option>
            <option value="active">Active</option>
            <option value="suspended">Suspended</option>
            <option value="expired">Expired</option>
          </select>
        </div>
      </div>

      {loading && subscriptions.length === 0 ? (
        <div class="skeleton h-48 w-full rounded-box" />
      ) : filtered.length === 0 ? (
        <div class="card bg-base-100 border border-base-300 shadow-sm">
          <div class="card-body items-center text-center py-10">
            <Users class="w-8 h-8 text-base-content/40" />
            <p class="text-sm font-semibold">No matching subscriptions</p>
            <p class="text-xs text-base-content/60">
              Try clearing filters or click &ldquo;Grant / Renew Client&rdquo; to activate one.
            </p>
          </div>
        </div>
      ) : (
        <div class="card bg-base-100 border border-base-300 shadow-sm overflow-hidden">
          <div class="overflow-x-auto">
            <table class="table table-zebra table-sm">
              <thead>
                <tr>
                  <th>Tenant</th>
                  <th>App</th>
                  <th>Plan</th>
                  <th>Status</th>
                  <th>Period End</th>
                  <th class="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((s) => {
                  const rowKey = `${s.app_id}:${s.tenant_id}`;
                  return (
                    <tr key={rowKey} class="hover:bg-base-200/50">
                      <td class="font-mono font-semibold">{s.tenant_id}</td>
                      <td>
                        <span class="badge badge-ghost badge-sm uppercase font-semibold">{s.app_id}</span>
                      </td>
                      <td class="font-mono">{s.plan_code}</td>
                      <td>
                        <span class={`badge badge-sm capitalize font-semibold ${statusBadge(s.status)}`}>
                          {s.status}
                        </span>
                      </td>
                      <td class="text-base-content/70">
                        {s.ends_at ? new Date(s.ends_at).toLocaleDateString() : '—'}
                      </td>
                      <td>
                        <div class="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => openModal(s, 'change_plan')}
                            class="btn btn-secondary btn-soft btn-xs"
                          >
                            <ArrowLeftRight class="w-3 h-3" />
                            <span>Plan</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => openModal(s, 'renew')}
                            class="btn btn-primary btn-soft btn-xs"
                          >
                            Renew
                          </button>
                          {s.status === 'active' ? (
                            <button
                              type="button"
                              onClick={() => openModal(s, 'suspend')}
                              title="Suspend"
                              class="btn btn-error btn-soft btn-xs btn-square"
                            >
                              <PauseCircle class="w-3.5 h-3.5" />
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => openModal(s, 'renew')}
                              title="Reactivate"
                              class="btn btn-success btn-soft btn-xs btn-square"
                            >
                              <PlayCircle class="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => copyCheckoutLink(s.app_id, s.tenant_id)}
                            title="Copy Hosted Checkout Link"
                            class="btn btn-outline btn-xs"
                          >
                            {copiedId === rowKey ? (
                              <span class="text-success font-bold">Copied</span>
                            ) : (
                              <Copy class="w-3.5 h-3.5" />
                            )}
                          </button>
                          <a
                            href={`/pay/${encodeURIComponent(s.app_id)}/${encodeURIComponent(s.tenant_id)}`}
                            target="_blank"
                            rel="noreferrer"
                            title="Open Hosted Checkout Link"
                            class="btn btn-outline btn-xs btn-square"
                          >
                            <ExternalLink class="w-3.5 h-3.5" />
                          </a>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {draft && (
        <div class="modal modal-open">
          <div class="modal-box max-w-md border border-base-300">
            <h3 class="font-bold text-base mb-3">
              {draft.mode === 'suspend'
                ? 'Suspend Subscription'
                : draft.mode === 'change_plan'
                  ? 'Change Client Plan'
                  : 'Renew / Grant Subscription'}
            </h3>

            <form onSubmit={(e) => void handleSubmit(e)} class="space-y-3">
              <div class="grid grid-cols-2 gap-3">
                <label class="form-control w-full">
                  <div class="label py-1">
                    <span class="label-text text-xs font-medium">App</span>
                  </div>
                  <select
                    value={draft.appId}
                    onChange={(e) => {
                      const nextApp = (e.target as HTMLSelectElement).value;
                      const nextPlans = activePlansForApp(nextApp);
                      setDraft({
                        ...draft,
                        appId: nextApp,
                        planCode: nextPlans[0]?.plan_code ?? draft.planCode,
                        durationDays: nextPlans[0]
                          ? String(nextPlans[0].duration_days)
                          : draft.durationDays,
                      });
                    }}
                    class="select select-bordered select-sm w-full"
                  >
                    {apps.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                </label>

                <label class="form-control w-full">
                  <div class="label py-1">
                    <span class="label-text text-xs font-medium">Status</span>
                  </div>
                  <select
                    value={draft.status}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        status: (e.target as HTMLSelectElement).value as 'active' | 'suspended',
                      })
                    }
                    class="select select-bordered select-sm w-full"
                  >
                    <option value="active">Active</option>
                    <option value="suspended">Suspended</option>
                  </select>
                </label>
              </div>

              <label class="form-control w-full">
                <div class="label py-1">
                  <span class="label-text text-xs font-medium">Tenant ID (Organization / User ID)</span>
                </div>
                <input
                  type="text"
                  required
                  value={draft.tenantId}
                  onInput={(e) =>
                    setDraft({ ...draft, tenantId: (e.target as HTMLInputElement).value })
                  }
                  placeholder="e.g. org_abc123"
                  class="input input-bordered input-sm w-full"
                />
              </label>

              <div class="grid grid-cols-2 gap-3">
                <label class="form-control w-full">
                  <div class="label py-1">
                    <span class="label-text text-xs font-medium">Plan</span>
                  </div>
                  {modalPlans.length > 0 ? (
                    <select
                      value={draft.planCode}
                      onChange={(e) =>
                        handlePlanChangeInModal((e.target as HTMLSelectElement).value)
                      }
                      class="select select-bordered select-sm w-full"
                    >
                      {modalPlans.map((p) => (
                        <option key={p.id} value={p.plan_code}>
                          {p.name} (${p.price_usd})
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="text"
                      required
                      value={draft.planCode}
                      onInput={(e) =>
                        setDraft({ ...draft, planCode: (e.target as HTMLInputElement).value })
                      }
                      class="input input-bordered input-sm w-full"
                    />
                  )}
                </label>

                <label class="form-control w-full">
                  <div class="label py-1">
                    <span class="label-text text-xs font-medium">Duration (Days)</span>
                  </div>
                  <input
                    type="number"
                    min="1"
                    value={draft.durationDays}
                    onInput={(e) =>
                      setDraft({ ...draft, durationDays: (e.target as HTMLInputElement).value })
                    }
                    class="input input-bordered input-sm w-full"
                  />
                </label>
              </div>

              <label class="form-control w-full">
                <div class="label py-1">
                  <span class="label-text text-xs font-medium">
                    Manual Fee Collected USD (optional, creates invoice)
                  </span>
                </div>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={draft.amountUsd}
                  onInput={(e) =>
                    setDraft({ ...draft, amountUsd: (e.target as HTMLInputElement).value })
                  }
                  placeholder="Leave blank to update plan/status without invoice"
                  class="input input-bordered input-sm w-full"
                />
              </label>

              <label class="form-control w-full">
                <div class="label py-1">
                  <span class="label-text text-xs font-medium">Notes</span>
                </div>
                <input
                  type="text"
                  value={draft.notes}
                  onInput={(e) => setDraft({ ...draft, notes: (e.target as HTMLInputElement).value })}
                  placeholder="e.g. Upgraded to Campus Yearly"
                  class="input input-bordered input-sm w-full"
                />
              </label>

              <div class="modal-action">
                <button type="button" onClick={() => setDraft(null)} class="btn btn-ghost btn-sm">
                  Cancel
                </button>
                <button type="submit" disabled={saving} class="btn btn-primary btn-sm">
                  {saving ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
          <button
            type="button"
            class="modal-backdrop"
            aria-label="Close"
            onClick={() => setDraft(null)}
          />
        </div>
      )}
    </div>
  );
}
