import type { OverviewResponse } from '../api';

export function RevenueCharts({
  revenueByApp,
  monthlyRevenue,
}: {
  revenueByApp: OverviewResponse['revenueByApp'];
  monthlyRevenue: OverviewResponse['monthlyRevenue'];
}) {
  const maxMonth = Math.max(1, ...monthlyRevenue.map((m) => m.total_usd));
  const maxApp = Math.max(1, ...revenueByApp.map((a) => a.total_usd));

  return (
    <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
      <div class="card bg-base-100 border border-base-300 shadow-sm">
        <div class="card-body">
          <div class="flex items-center justify-between gap-2">
            <div>
              <h3 class="card-title text-sm">Monthly Collections</h3>
              <p class="text-xs text-base-content/60">Completed revenue across all apps</p>
            </div>
            <span class="badge badge-success badge-soft badge-sm font-semibold">USD</span>
          </div>

          {monthlyRevenue.length === 0 ? (
            <div class="h-44 flex items-center justify-center text-xs text-base-content/50">
              No completed payments yet.
            </div>
          ) : (
            <div class="h-44 flex items-end gap-2 pt-4">
              {monthlyRevenue.map((m, idx) => {
                const pct = Math.max(10, Math.round((m.total_usd / maxMonth) * 100));
                return (
                  <div key={m.month} class="flex-1 flex flex-col items-center gap-1.5 h-full justify-end">
                    <span class="text-[10px] font-semibold text-base-content/70">${m.total_usd}</span>
                    <div
                      class="w-full max-w-[34px] rounded-t-box bg-success/85 hover:bg-success transition-colors animate-bar"
                      style={{ height: `${pct}%`, animationDelay: `${idx * 45}ms` }}
                    />
                    <span class="text-[10px] text-base-content/60">{m.month.slice(2)}</span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <div class="card bg-base-100 border border-base-300 shadow-sm">
        <div class="card-body">
          <div>
            <h3 class="card-title text-sm">Revenue by Application</h3>
            <p class="text-xs text-base-content/60">Share across connected products</p>
          </div>

          {revenueByApp.length === 0 ? (
            <div class="h-44 flex items-center justify-center text-xs text-base-content/50">
              No app revenue recorded yet.
            </div>
          ) : (
            <div class="space-y-3 pt-2">
              {revenueByApp.map((item) => {
                const pct = Math.max(8, Math.round((item.total_usd / maxApp) * 100));
                return (
                  <div key={item.app_id} class="space-y-1">
                    <div class="flex items-center justify-between text-xs">
                      <span class="font-semibold uppercase tracking-wide">{item.app_id}</span>
                      <span class="text-base-content/70">
                        ${item.total_usd.toLocaleString()} ({item.payments_count} tx)
                      </span>
                    </div>
                    <progress class="progress progress-primary w-full" value={pct} max={100} />
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
