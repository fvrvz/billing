import { Activity, AlertTriangle, CheckCircle2, Clock, DollarSign, RefreshCw } from 'lucide-preact';
import type { OverviewResponse } from '../api';
import { RevenueCharts } from './RevenueCharts';

export function OverviewTab({
  data,
  loading,
  onRunCron,
  onOpenTab,
}: {
  data: OverviewResponse | null;
  loading: boolean;
  onRunCron: () => void;
  onOpenTab: (tab: 'payments' | 'subscriptions') => void;
}) {
  if (loading && !data) {
    return (
      <div class="space-y-4 animate-enter">
        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} class="skeleton h-28 w-full rounded-box" />
          ))}
        </div>
        <div class="skeleton h-60 w-full rounded-box" />
      </div>
    );
  }

  const k = data?.kpis;

  return (
    <div class="space-y-5 animate-enter">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 class="text-lg font-bold tracking-tight">Revenue &amp; Subscription Health</h2>
          <p class="text-xs text-base-content/60">Real-time metrics across all connected FaySo Labs apps</p>
        </div>
        <button type="button" onClick={onRunCron} class="btn btn-outline btn-sm">
          <RefreshCw class="w-3.5 h-3.5" />
          <span>Run Expiry Check</span>
        </button>
      </div>

      <div class="stats stats-vertical sm:stats-horizontal shadow-sm bg-base-100 border border-base-300 w-full">
        <div class="stat">
          <div class="stat-figure text-success">
            <DollarSign class="w-6 h-6" />
          </div>
          <div class="stat-title">Total Revenue</div>
          <div class="stat-value text-2xl">${(k?.totalRevenueUsd ?? 0).toLocaleString()}</div>
          <div class="stat-desc">{k?.completedPayments ?? 0} completed payments</div>
        </div>

        <div
          role="button"
          tabIndex={0}
          onClick={() => onOpenTab('subscriptions')}
          onKeyDown={(e) => e.key === 'Enter' && onOpenTab('subscriptions')}
          class="stat cursor-pointer hover:bg-base-200/50 transition-colors"
        >
          <div class="stat-figure text-primary">
            <CheckCircle2 class="w-6 h-6" />
          </div>
          <div class="stat-title">Active Subscriptions</div>
          <div class="stat-value text-2xl">{k?.activeSubscriptions ?? 0}</div>
          <div class="stat-desc">{k?.inactiveSubscriptions ?? 0} suspended / expired</div>
        </div>

        <div
          role="button"
          tabIndex={0}
          onClick={() => onOpenTab('payments')}
          onKeyDown={(e) => e.key === 'Enter' && onOpenTab('payments')}
          class="stat cursor-pointer hover:bg-base-200/50 transition-colors"
        >
          <div class="stat-figure text-warning">
            <Clock class="w-6 h-6" />
          </div>
          <div class="stat-title">Pending UPI UTRs</div>
          <div class="stat-value text-2xl">{k?.pendingApprovals ?? 0}</div>
          <div class="stat-desc">Tap to review &amp; approve</div>
        </div>

        <div class="stat">
          <div class="stat-figure text-error">
            <AlertTriangle class="w-6 h-6" />
          </div>
          <div class="stat-title">Expiring in 7d</div>
          <div class="stat-value text-2xl">{k?.expiringSoon ?? 0}</div>
          <div class="stat-desc">Upcoming renewals</div>
        </div>
      </div>

      <RevenueCharts
        revenueByApp={data?.revenueByApp ?? []}
        monthlyRevenue={data?.monthlyRevenue ?? []}
      />

      <div role="alert" class="alert bg-base-100 border border-base-300 shadow-sm">
        <Activity class="w-4 h-4 text-success shrink-0" />
        <div class="flex flex-wrap items-center gap-1.5 text-xs">
          <span class="text-base-content/70">Connected apps:</span>
          {(data?.apps ?? []).length === 0 ? (
            <span class="text-base-content/60">None</span>
          ) : (
            (data?.apps ?? []).map((a) => (
              <span key={a.id} class="badge badge-ghost badge-sm font-mono">
                {a.id}
              </span>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
