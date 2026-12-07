import { useState } from 'preact/hooks';
import { Check, ExternalLink, X } from 'lucide-preact';
import { API_BASE, type PaymentRow } from '../api';

export function PaymentsTab({
  payments,
  onVerify,
}: {
  payments: PaymentRow[];
  onVerify: (id: string, approved: boolean) => Promise<void>;
}) {
  const [filter, setFilter] = useState<'all' | 'pending' | 'completed' | 'rejected'>('all');
  const [busyId, setBusyId] = useState<string | null>(null);

  const filtered = payments.filter((p) => (filter === 'all' ? true : p.status === filter));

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
          <p class="text-xs text-base-content/60">Approve pending UTRs or download sequential invoices</p>
        </div>
        <div role="tablist" class="tabs tabs-box tabs-sm">
          {(['all', 'pending', 'completed', 'rejected'] as const).map((f) => (
            <button
              type="button"
              role="tab"
              key={f}
              onClick={() => setFilter(f)}
              class={`tab uppercase text-xs font-semibold ${filter === f ? 'tab-active' : ''}`}
            >
              {f}
            </button>
          ))}
        </div>
      </div>

      <div class="card bg-base-100 border border-base-300 shadow-sm overflow-hidden">
        <div class="overflow-x-auto">
          <table class="table table-zebra table-sm">
            <thead>
              <tr>
                <th>App / Tenant</th>
                <th>Plan</th>
                <th>Provider &amp; Ref</th>
                <th>Amount</th>
                <th>Status</th>
                <th class="text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} class="py-8 text-center text-base-content/60">
                    No payments match this filter.
                  </td>
                </tr>
              ) : (
                filtered.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <div class="font-bold uppercase text-[11px]">{p.app_id}</div>
                      <div class="font-mono text-[11px] text-base-content/60">{p.tenant_id}</div>
                    </td>
                    <td class="font-semibold">
                      {p.plan_code}
                      <span class="block text-[10.5px] font-normal text-base-content/60">
                        +{p.period_days}d
                      </span>
                    </td>
                    <td>
                      <span class="font-semibold uppercase">{p.provider}</span>
                      <div class="font-mono text-[11px] text-base-content/60">
                        {p.external_ref || p.reference_id}
                      </div>
                      {p.invoice_number ? (
                        <div class="text-[10.5px] text-success font-semibold">{p.invoice_number}</div>
                      ) : null}
                    </td>
                    <td class="font-bold">
                      ${p.amount_usd}
                      {p.amount_inr ? (
                        <span class="block text-[10.5px] font-normal text-base-content/60">
                          ₹{p.amount_inr}
                        </span>
                      ) : null}
                    </td>
                    <td>
                      <span
                        class={`badge badge-sm uppercase font-bold ${
                          p.status === 'completed'
                            ? 'badge-success badge-soft'
                            : p.status === 'pending'
                              ? 'badge-warning badge-soft'
                              : 'badge-error badge-soft'
                        }`}
                      >
                        {p.status}
                      </span>
                    </td>
                    <td class="text-right">
                      <div class="inline-flex items-center gap-1.5">
                        {p.status === 'pending' ? (
                          <>
                            <button
                              type="button"
                              disabled={busyId === p.id}
                              onClick={() => void handleAction(p.id, true)}
                              class="btn btn-success btn-xs"
                            >
                              <Check class="w-3.5 h-3.5" />
                              <span>Approve</span>
                            </button>
                            <button
                              type="button"
                              disabled={busyId === p.id}
                              onClick={() => void handleAction(p.id, false)}
                              class="btn btn-error btn-xs"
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
                            class="btn btn-outline btn-xs"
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
