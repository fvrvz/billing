import type { OverviewResponse } from '../api';

export function RevenueCharts({
  revenueByApp,
  monthlyRevenue,
  dark,
}: {
  revenueByApp: OverviewResponse['revenueByApp'];
  monthlyRevenue: OverviewResponse['monthlyRevenue'];
  dark: boolean;
}) {
  const maxMonth = Math.max(1, ...monthlyRevenue.map((m) => m.total_usd));
  const maxApp = Math.max(1, ...revenueByApp.map((a) => a.total_usd));
  const cardCls = dark
    ? 'bg-slate-900 border-slate-800 text-slate-100'
    : 'bg-white border-slate-200 text-slate-900';
  const mutedCls = dark ? 'text-slate-400' : 'text-slate-500';

  return (
    <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
      <div class={`rounded-2xl border p-5 shadow-xs ${cardCls}`}>
        <div class="flex items-center justify-between mb-4">
          <div>
            <h3 class="text-sm font-bold">Monthly Collections</h3>
            <p class={`text-xs ${mutedCls}`}>Completed revenue across all apps</p>
          </div>
          <span class="text-xs font-semibold px-2.5 py-1 rounded-full bg-emerald-500/10 text-emerald-500">
            USD
          </span>
        </div>

        {monthlyRevenue.length === 0 ? (
          <div class={`h-44 flex items-center justify-center text-xs ${mutedCls}`}>
            No completed payments yet.
          </div>
        ) : (
          <div class="h-44 flex items-end gap-2 pt-4">
            {monthlyRevenue.map((m, idx) => {
              const pct = Math.max(10, Math.round((m.total_usd / maxMonth) * 100));
              return (
                <div key={m.month} class="flex-1 flex flex-col items-center gap-1.5 h-full justify-end">
                  <span class={`text-[10px] font-semibold ${mutedCls}`}>${m.total_usd}</span>
                  <div
                    class="w-full max-w-[34px] rounded-t-lg bg-emerald-500/85 hover:bg-emerald-400 transition-colors animate-bar"
                    style={{ height: `${pct}%`, animationDelay: `${idx * 45}ms` }}
                  />
                  <span class={`text-[10px] ${mutedCls}`}>{m.month.slice(2)}</span>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div class={`rounded-2xl border p-5 shadow-xs ${cardCls}`}>
        <div class="flex items-center justify-between mb-4">
          <div>
            <h3 class="text-sm font-bold">Revenue by Application</h3>
            <p class={`text-xs ${mutedCls}`}>Share across connected products</p>
          </div>
        </div>

        {revenueByApp.length === 0 ? (
          <div class={`h-44 flex items-center justify-center text-xs ${mutedCls}`}>
            No app revenue recorded yet.
          </div>
        ) : (
          <div class="space-y-3 pt-1">
            {revenueByApp.map((item) => {
              const pct = Math.max(8, Math.round((item.total_usd / maxApp) * 100));
              return (
                <div key={item.app_id} class="space-y-1">
                  <div class="flex items-center justify-between text-xs">
                    <span class="font-semibold uppercase tracking-wide">{item.app_id}</span>
                    <span class={mutedCls}>
                      ${item.total_usd.toLocaleString()} ({item.payments_count} tx)
                    </span>
                  </div>
                  <div class={`h-2.5 rounded-full overflow-hidden ${dark ? 'bg-slate-800' : 'bg-slate-100'}`}>
                    <div
                      class="h-full rounded-full bg-blue-500 transition-all duration-500"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
