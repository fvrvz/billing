import { Activity, AlertTriangle, CheckCircle2, Clock, DollarSign, RefreshCw } from 'lucide-preact';
import type { OverviewResponse } from '../api';
import { RevenueCharts } from './RevenueCharts';

export function OverviewTab({
  data,
  loading,
  dark,
  onRunCron,
  onOpenTab,
}: {
  data: OverviewResponse | null;
  loading: boolean;
  dark: boolean;
  onRunCron: () => void;
  onOpenTab: (tab: 'payments' | 'subscriptions') => void;
}) {
  const cardCls = dark
    ? 'bg-slate-900 border-slate-800 text-slate-100'
    : 'bg-white border-slate-200 text-slate-900';
  const mutedCls = dark ? 'text-slate-400' : 'text-slate-500';

  if (loading && !data) {
    return (
      <div class="space-y-4 animate-enter">
        <div class="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} class={`h-24 rounded-2xl border animate-pulse ${cardCls}`} />
          ))}
        </div>
        <div class={`h-56 rounded-2xl border animate-pulse ${cardCls}`} />
      </div>
    );
  }

  const k = data?.kpis;
  const tiles = [
    {
      label: 'Total Revenue',
      value: `$${(k?.totalRevenueUsd ?? 0).toLocaleString()}`,
      sub: `${k?.completedPayments ?? 0} completed payments`,
      icon: DollarSign,
      color: 'text-emerald-500',
    },
    {
      label: 'Active Subscriptions',
      value: String(k?.activeSubscriptions ?? 0),
      sub: `${k?.inactiveSubscriptions ?? 0} suspended / expired`,
      icon: CheckCircle2,
      color: 'text-blue-500',
      onClick: () => onOpenTab('subscriptions'),
    },
    {
      label: 'Pending UPI UTRs',
      value: String(k?.pendingApprovals ?? 0),
      sub: 'Tap to review & approve',
      icon: Clock,
      color: 'text-amber-500',
      onClick: () => onOpenTab('payments'),
    },
    {
      label: 'Expiring in 7d',
      value: String(k?.expiringSoon ?? 0),
      sub: 'Upcoming renewals',
      icon: AlertTriangle,
      color: 'text-rose-500',
    },
  ];

  return (
    <div class="space-y-5 animate-enter">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 class="text-lg font-bold tracking-tight">Revenue &amp; Subscription Health</h2>
          <p class={`text-xs ${mutedCls}`}>Real-time metrics across all connected apps</p>
        </div>
        <button
          type="button"
          onClick={onRunCron}
          class={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold cursor-pointer transition-colors ${
            dark
              ? 'bg-slate-900 border-slate-700 hover:bg-slate-800 text-slate-200'
              : 'bg-white border-slate-200 hover:bg-slate-50 text-slate-700'
          }`}
        >
          <RefreshCw class="w-3.5 h-3.5" />
          <span>Run Expiry Check</span>
        </button>
      </div>

      <div class="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {tiles.map((t) => {
          const Icon = t.icon;
          return (
            <button
              type="button"
              key={t.label}
              onClick={t.onClick}
              class={`text-left rounded-2xl border p-4 shadow-xs transition-transform hover:-translate-y-0.5 ${cardCls} ${t.onClick ? 'cursor-pointer' : 'cursor-default'}`}
            >
              <div class="flex items-center justify-between mb-2">
                <span class={`text-xs font-medium ${mutedCls}`}>{t.label}</span>
                <Icon class={`w-4 h-4 ${t.color}`} />
              </div>
              <div class="text-2xl font-extrabold tracking-tight">{t.value}</div>
              <div class={`text-[11px] mt-1 ${mutedCls}`}>{t.sub}</div>
            </button>
          );
        })}
      </div>

      <RevenueCharts
        revenueByApp={data?.revenueByApp ?? []}
        monthlyRevenue={data?.monthlyRevenue ?? []}
        dark={dark}
      />

      <div class={`rounded-2xl border p-4 flex items-center gap-3 ${cardCls}`}>
        <Activity class="w-4 h-4 text-emerald-500 shrink-0" />
        <p class={`text-xs ${mutedCls}`}>
          Connected apps: <strong class={dark ? 'text-white' : 'text-slate-900'}>{(data?.apps ?? []).map((a) => a.id).join(', ') || 'None'}</strong>
        </p>
      </div>
    </div>
  );
}
