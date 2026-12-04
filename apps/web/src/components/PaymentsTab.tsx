import { useState } from 'preact/hooks';
import { Check, ExternalLink, X } from 'lucide-preact';
import { API_BASE, type PaymentRow } from '../api';

export function PaymentsTab({
  payments,
  dark,
  onVerify,
}: {
  payments: PaymentRow[];
  dark: boolean;
  onVerify: (id: string, approved: boolean) => Promise<void>;
}) {
  const [filter, setFilter] = useState<'all' | 'pending' | 'completed' | 'rejected'>('all');
  const [busyId, setBusyId] = useState<string | null>(null);

  const filtered = payments.filter((p) => (filter === 'all' ? true : p.status === filter));
  const cardCls = dark
    ? 'bg-slate-900 border-slate-800 text-slate-100'
    : 'bg-white border-slate-200 text-slate-900';
  const mutedCls = dark ? 'text-slate-400' : 'text-slate-500';

  const handleAction = async (id: string, approved: boolean) => {
    setBusyId(id);
    try {
      await onVerify(id, approved);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div class="space-y-4 animate-enter">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 class="text-lg font-bold tracking-tight">Payments &amp; UPI Verification</h2>
          <p class={`text-xs ${mutedCls}`}>Approve pending UTRs or download sequential invoices</p>
        </div>
        <div class="flex flex-wrap gap-1.5">
          {(['all', 'pending', 'completed', 'rejected'] as const).map((f) => (
            <button
              type="button"
              key={f}
              onClick={() => setFilter(f)}
              class={`px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer border transition-colors ${
                filter === f
                  ? 'bg-blue-600 text-white border-blue-600'
                  : dark
                    ? 'bg-slate-900 border-slate-700 text-slate-300'
                    : 'bg-white border-slate-200 text-slate-600'
              }`}
            >
              {f.toUpperCase()}
            </button>
          ))}
        </div>
      </div>

      <div class={`rounded-2xl border overflow-hidden shadow-xs ${cardCls}`}>
        <div class="overflow-x-auto">
          <table class="w-full text-left text-xs border-collapse">
            <thead>
              <tr class={`border-b ${dark ? 'border-slate-800 bg-slate-950/50 text-slate-400' : 'border-slate-200 bg-slate-50 text-slate-500'}`}>
                <th class="py-3 px-4">App / Tenant</th>
                <th class="py-3 px-4">Plan</th>
                <th class="py-3 px-4">Provider &amp; Ref</th>
                <th class="py-3 px-4">Amount</th>
                <th class="py-3 px-4">Status</th>
                <th class="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody class={`divide-y ${dark ? 'divide-slate-800' : 'divide-slate-100'}`}>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} class={`py-8 text-center ${mutedCls}`}>
                    No payments match this filter.
                  </td>
                </tr>
              ) : (
                filtered.map((p) => (
                  <tr key={p.id}>
                    <td class="py-3 px-4">
                      <div class="font-bold uppercase text-[11px]">{p.app_id}</div>
                      <div class={`font-mono text-[11px] ${mutedCls}`}>{p.tenant_id}</div>
                    </td>
                    <td class="py-3 px-4 font-semibold">
                      {p.plan_code}
                      <span class={`block text-[10.5px] font-normal ${mutedCls}`}>+{p.period_days}d</span>
                    </td>
                    <td class="py-3 px-4">
                      <span class="font-semibold uppercase">{p.provider}</span>
                      <div class={`font-mono text-[11px] ${mutedCls}`}>
                        {p.external_ref || p.reference_id}
                      </div>
                      {p.invoice_number ? (
                        <div class="text-[10.5px] text-emerald-500 font-semibold">{p.invoice_number}</div>
                      ) : null}
                    </td>
                    <td class="py-3 px-4 font-bold">
                      ${p.amount_usd}
                      {p.amount_inr ? (
                        <span class={`block text-[10.5px] font-normal ${mutedCls}`}>₹{p.amount_inr}</span>
                      ) : null}
                    </td>
                    <td class="py-3 px-4">
                      <span
                        class={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                          p.status === 'completed'
                            ? 'bg-emerald-500/15 text-emerald-500'
                            : p.status === 'pending'
                              ? 'bg-amber-500/15 text-amber-500'
                              : 'bg-rose-500/15 text-rose-500'
                        }`}
                      >
                        {p.status}
                      </span>
                    </td>
                    <td class="py-3 px-4 text-right">
                      <div class="inline-flex items-center gap-1.5">
                        {p.status === 'pending' ? (
                          <>
                            <button
                              type="button"
                              disabled={busyId === p.id}
                              onClick={() => handleAction(p.id, true)}
                              class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer"
                            >
                              <Check class="w-3.5 h-3.5" />
                              <span>Approve</span>
                            </button>
                            <button
                              type="button"
                              disabled={busyId === p.id}
                              onClick={() => handleAction(p.id, false)}
                              class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-semibold cursor-pointer"
                            >
                              <X class="w-3.5 h-3.5" />
                              <span>Reject</span>
                            </button>
                          </>
                        ) : null}
                        {p.status === 'completed' ? (
                          <a
                            href={`${API_BASE}/api/payments/${p.id}/receipt`}
                            target="_blank"
                            rel="noreferrer"
                            class={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border font-semibold ${
                              dark ? 'border-slate-700 hover:bg-slate-800' : 'border-slate-200 hover:bg-slate-50'
                            }`}
                          >
                            <span>Receipt</span>
                            <ExternalLink class="w-3 h-3" />
                          </a>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
