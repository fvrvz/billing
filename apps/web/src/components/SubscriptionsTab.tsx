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
  dark,
  onRenew,
}: {
  subscriptions: SubscriptionRow[];
  apps: Array<{ id: string; name: string }>;
  plans: PlanRow[];
  loading: boolean;
  dark: boolean;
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

  const cardCls = dark
    ? 'bg-slate-900 border-slate-800 text-slate-100'
    : 'bg-white border-slate-200 text-slate-900';
  const inputCls = dark
    ? 'bg-slate-950 border-slate-700 text-slate-100 placeholder:text-slate-500'
    : 'bg-white border-slate-200 text-slate-900 placeholder:text-slate-400';
  const mutedCls = dark ? 'text-slate-400' : 'text-slate-500';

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
    if (status === 'active') return 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30';
    if (status === 'suspended') return 'bg-rose-500/15 text-rose-500 border-rose-500/30';
    return 'bg-amber-500/15 text-amber-500 border-amber-500/30';
  };

  const modalPlans = draft ? activePlansForApp(draft.appId) : [];

  return (
    <div class="space-y-4 animate-enter">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 class="text-lg font-bold tracking-tight">App-Wise Client Subscriptions</h2>
          <p class={`text-xs ${mutedCls}`}>
            Switch plans, renew subscriptions, record manual fees, or suspend/reactivate tenants
          </p>
        </div>
        <button
          type="button"
          onClick={() => openModal(undefined, 'renew')}
          class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer transition-colors"
        >
          <CalendarPlus class="w-3.5 h-3.5" />
          <span>Grant / Renew Client</span>
        </button>
      </div>

      <div class="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setAppFilter('all')}
          class={`px-3.5 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer transition-colors ${
            appFilter === 'all'
              ? 'bg-blue-600 border-blue-600 text-white'
              : `${cardCls} hover:border-blue-500/40`
          }`}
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
              class={`px-3.5 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer transition-colors ${
                appFilter === a.id
                  ? 'bg-blue-600 border-blue-600 text-white'
                  : `${cardCls} hover:border-blue-500/40`
              }`}
            >
              {a.name} ({c.active}/{c.total})
            </button>
          );
        })}
      </div>

      <div class={`rounded-2xl border p-3 flex flex-wrap gap-2.5 items-center ${cardCls}`}>
        <div class="relative flex-1 min-w-[200px]">
          <Search class={`w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 ${mutedCls}`} />
          <input
            type="text"
            value={search}
            onInput={(e) => setSearch((e.target as HTMLInputElement).value)}
            placeholder="Search tenant ID, app, or plan..."
            class={`w-full pl-9 pr-3 py-2 rounded-xl border text-xs outline-none ${inputCls}`}
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter((e.target as HTMLSelectElement).value)}
          class={`px-3 py-2 rounded-xl border text-xs outline-none ${inputCls}`}
        >
          <option value="all">All Statuses</option>
          <option value="active">Active</option>
          <option value="suspended">Suspended</option>
          <option value="expired">Expired</option>
        </select>
      </div>

      {loading && subscriptions.length === 0 ? (
        <div class={`h-48 rounded-2xl border animate-pulse ${cardCls}`} />
      ) : filtered.length === 0 ? (
        <div class={`rounded-2xl border p-8 text-center ${cardCls}`}>
          <Users class={`w-8 h-8 mx-auto mb-2 ${mutedCls}`} />
          <p class="text-sm font-semibold">No matching subscriptions</p>
          <p class={`text-xs mt-1 ${mutedCls}`}>
            Try clearing filters or click &ldquo;Grant / Renew Client&rdquo; to activate one.
          </p>
        </div>
      ) : (
        <div class={`rounded-2xl border overflow-hidden ${cardCls}`}>
          <div class="overflow-x-auto">
            <table class="w-full text-left text-xs">
              <thead class={dark ? 'bg-slate-950/60 text-slate-400' : 'bg-slate-50 text-slate-500'}>
                <tr>
                  <th class="px-4 py-3 font-semibold">Tenant</th>
                  <th class="px-4 py-3 font-semibold">App</th>
                  <th class="px-4 py-3 font-semibold">Plan</th>
                  <th class="px-4 py-3 font-semibold">Status</th>
                  <th class="px-4 py-3 font-semibold">Period End</th>
                  <th class="px-4 py-3 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody class={dark ? 'divide-y divide-slate-800' : 'divide-y divide-slate-100'}>
                {filtered.map((s) => {
                  const rowKey = `${s.app_id}:${s.tenant_id}`;
                  return (
                    <tr
                      key={rowKey}
                      class={dark ? 'hover:bg-slate-800/40' : 'hover:bg-slate-50/80'}
                    >
                      <td class="px-4 py-3 font-mono font-semibold">{s.tenant_id}</td>
                      <td class="px-4 py-3">{s.app_id}</td>
                      <td class="px-4 py-3 font-mono">{s.plan_code}</td>
                      <td class="px-4 py-3">
                        <span
                          class={`inline-flex px-2 py-0.5 rounded-full border text-[11px] font-semibold capitalize ${statusBadge(s.status)}`}
                        >
                          {s.status}
                        </span>
                      </td>
                      <td class={`px-4 py-3 ${mutedCls}`}>
                        {s.ends_at ? new Date(s.ends_at).toLocaleDateString() : '—'}
                      </td>
                      <td class="px-4 py-3">
                        <div class="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => openModal(s, 'change_plan')}
                            class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-violet-500/15 text-violet-500 hover:bg-violet-500/25 font-semibold cursor-pointer"
                          >
                            <ArrowLeftRight class="w-3 h-3" />
                            <span>Plan</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => openModal(s, 'renew')}
                            class="px-2.5 py-1 rounded-lg bg-blue-600/15 text-blue-500 hover:bg-blue-600/25 font-semibold cursor-pointer"
                          >
                            Renew
                          </button>
                          {s.status === 'active' ? (
                            <button
                              type="button"
                              onClick={() => openModal(s, 'suspend')}
                              title="Suspend"
                              class="p-1.5 rounded-lg bg-rose-500/15 text-rose-500 hover:bg-rose-500/25 cursor-pointer"
                            >
                              <PauseCircle class="w-3.5 h-3.5" />
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => openModal(s, 'renew')}
                              title="Reactivate"
                              class="p-1.5 rounded-lg bg-emerald-500/15 text-emerald-500 hover:bg-emerald-500/25 cursor-pointer"
                            >
                              <PlayCircle class="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => copyCheckoutLink(s.app_id, s.tenant_id)}
                            title="Copy Hosted Checkout Link"
                            class={`p-1.5 rounded-lg border cursor-pointer ${dark ? 'border-slate-700 hover:bg-slate-800' : 'border-slate-200 hover:bg-slate-100'}`}
                          >
                            {copiedId === rowKey ? (
                              <span class="text-[10px] font-bold text-emerald-500">Copied</span>
                            ) : (
                              <Copy class="w-3.5 h-3.5" />
                            )}
                          </button>
                          <a
                            href={`/pay/${encodeURIComponent(s.app_id)}/${encodeURIComponent(s.tenant_id)}`}
                            target="_blank"
                            rel="noreferrer"
                            title="Open Hosted Checkout Link"
                            class={`p-1.5 rounded-lg border ${dark ? 'border-slate-700 hover:bg-slate-800' : 'border-slate-200 hover:bg-slate-100'}`}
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
        <div class="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSubmit}
            class={`w-full max-w-md rounded-2xl border p-5 space-y-3.5 shadow-xl animate-enter ${cardCls}`}
          >
            <h3 class="text-base font-bold">
              {draft.mode === 'suspend'
                ? 'Suspend Subscription'
                : draft.mode === 'change_plan'
                  ? 'Change Client Plan'
                  : 'Renew / Grant Subscription'}
            </h3>

            <div class="grid grid-cols-2 gap-3">
              <label class="block text-xs font-medium space-y-1">
                <span>App</span>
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
                  class={`w-full px-3 py-2 rounded-xl border text-xs ${inputCls}`}
                >
                  {apps.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </label>

              <label class="block text-xs font-medium space-y-1">
                <span>Status</span>
                <select
                  value={draft.status}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      status: (e.target as HTMLSelectElement).value as 'active' | 'suspended',
                    })
                  }
                  class={`w-full px-3 py-2 rounded-xl border text-xs ${inputCls}`}
                >
                  <option value="active">Active</option>
                  <option value="suspended">Suspended</option>
                </select>
              </label>
            </div>

            <label class="block text-xs font-medium space-y-1">
              <span>Tenant ID (Organization / User ID)</span>
              <input
                type="text"
                required
                value={draft.tenantId}
                onInput={(e) =>
                  setDraft({ ...draft, tenantId: (e.target as HTMLInputElement).value })
                }
                placeholder="e.g. org_abc123"
                class={`w-full px-3 py-2 rounded-xl border text-xs ${inputCls}`}
              />
            </label>

            <div class="grid grid-cols-2 gap-3">
              <label class="block text-xs font-medium space-y-1">
                <span>Plan</span>
                {modalPlans.length > 0 ? (
                  <select
                    value={draft.planCode}
                    onChange={(e) =>
                      handlePlanChangeInModal((e.target as HTMLSelectElement).value)
                    }
                    class={`w-full px-3 py-2 rounded-xl border text-xs ${inputCls}`}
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
                    class={`w-full px-3 py-2 rounded-xl border text-xs ${inputCls}`}
                  />
                )}
              </label>

              <label class="block text-xs font-medium space-y-1">
                <span>Duration (Days)</span>
                <input
                  type="number"
                  min="1"
                  value={draft.durationDays}
                  onInput={(e) =>
                    setDraft({ ...draft, durationDays: (e.target as HTMLInputElement).value })
                  }
                  class={`w-full px-3 py-2 rounded-xl border text-xs ${inputCls}`}
                />
              </label>
            </div>

            <label class="block text-xs font-medium space-y-1">
              <span>Manual Fee Collected USD (optional, creates invoice)</span>
              <input
                type="number"
                step="0.01"
                min="0"
                value={draft.amountUsd}
                onInput={(e) =>
                  setDraft({ ...draft, amountUsd: (e.target as HTMLInputElement).value })
                }
                placeholder="Leave blank to update plan/status without invoice"
                class={`w-full px-3 py-2 rounded-xl border text-xs ${inputCls}`}
              />
            </label>

            <label class="block text-xs font-medium space-y-1">
              <span>Notes</span>
              <input
                type="text"
                value={draft.notes}
                onInput={(e) => setDraft({ ...draft, notes: (e.target as HTMLInputElement).value })}
                placeholder="e.g. Upgraded to Campus Yearly"
                class={`w-full px-3 py-2 rounded-xl border text-xs ${inputCls}`}
              />
            </label>

            <div class="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDraft(null)}
                class={`px-3.5 py-2 rounded-xl border text-xs font-semibold cursor-pointer ${inputCls}`}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                class="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
              >
                {saving ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
