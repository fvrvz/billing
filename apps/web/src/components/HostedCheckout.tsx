import { useEffect, useState } from 'preact/hooks';
import QRCode from 'qrcode';
import { CheckCircle2, CreditCard, QrCode, ShieldCheck } from 'lucide-preact';
import { billingApi, type PlanRow } from '../api';

export function HostedCheckout({ appId, tenantId }: { appId: string; tenantId: string }) {
  const [plans, setPlans] = useState<PlanRow[]>([]);
  const [usdToInrRate, setUsdToInrRate] = useState<number>(85);
  const [selectedPlan, setSelectedPlan] = useState<string>('');
  const [method, setMethod] = useState<'upi' | 'paypal'>('upi');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [upiSession, setUpiSession] = useState<{
    referenceId: string;
    upiUri: string;
    amountInr: number;
    qrDataUrl: string;
  } | null>(null);
  const [utr, setUtr] = useState('');
  const [submitted, setSubmitted] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    billingApi
      .listPublicPlans(appId)
      .then((res) => {
        if (!active) return;
        setPlans(res.plans);
        if (typeof res.usdToInrRate === 'number' && res.usdToInrRate > 0) {
          setUsdToInrRate(res.usdToInrRate);
        }
        if (res.plans.length > 0) setSelectedPlan(res.plans[0].plan_code);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load plans');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [appId]);

  const activePlan = plans.find((p) => p.plan_code === selectedPlan) ?? null;

  const startPayPal = async () => {
    if (!selectedPlan) return;
    setBusy(true);
    setError(null);
    try {
      const res = await billingApi.createPayPalCheckout({
        appId,
        tenantId,
        planCode: selectedPlan,
        redirectUrl: window.location.href,
      });
      if (res.approveUrl) {
        window.location.href = res.approveUrl;
      } else {
        setError('PayPal approval URL unavailable');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'PayPal checkout failed');
    } finally {
      setBusy(false);
    }
  };

  const generateUpi = async () => {
    if (!selectedPlan) return;
    setBusy(true);
    setError(null);
    try {
      const res = await billingApi.createUpiIntent({
        appId,
        tenantId,
        planCode: selectedPlan,
      });
      const qrDataUrl = await QRCode.toDataURL(res.upiUri, { width: 220, margin: 1 });
      setUpiSession({
        referenceId: res.referenceId,
        upiUri: res.upiUri,
        amountInr: res.amountInr,
        qrDataUrl,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'UPI intent failed');
    } finally {
      setBusy(false);
    }
  };

  const submitUtr = async (e: Event) => {
    e.preventDefault();
    if (!upiSession || utr.trim().length < 6) return;
    setBusy(true);
    setError(null);
    try {
      await billingApi.submitUpiUtr(upiSession.referenceId, utr.trim());
      setSubmitted(upiSession.referenceId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'UTR submission failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div class="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-4">
      <div class="w-full max-w-lg rounded-3xl border border-slate-800 bg-slate-900/90 p-6 shadow-2xl space-y-5 animate-enter">
        <div class="flex items-center justify-between">
          <div>
            <span class="text-[11px] font-semibold uppercase tracking-wider text-blue-400">
              {appId} Billing
            </span>
            <h1 class="text-xl font-bold tracking-tight mt-0.5">Complete Subscription</h1>
            <p class="text-xs text-slate-400 font-mono mt-0.5">Tenant: {tenantId}</p>
          </div>
          <ShieldCheck class="w-7 h-7 text-emerald-400" />
        </div>

        {error && (
          <div class="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-300">
            {error}
          </div>
        )}

        {submitted ? (
          <div class="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-5 text-center space-y-2">
            <CheckCircle2 class="w-10 h-10 text-emerald-400 mx-auto" />
            <h2 class="text-base font-bold">UTR Submitted for Verification</h2>
            <p class="text-xs text-slate-300">
              Reference: <span class="font-mono font-semibold">{submitted}</span>
            </p>
            <p class="text-xs text-slate-400">
              Your subscription will activate automatically as soon as an admin confirms your payment.
            </p>
          </div>
        ) : loading ? (
          <div class="h-44 rounded-2xl bg-slate-800/60 animate-pulse" />
        ) : plans.length === 0 ? (
          <p class="text-xs text-slate-400">No active plans found for {appId}.</p>
        ) : (
          <>
            <div class="space-y-2">
              <p class="text-xs font-semibold text-slate-300">1. Choose Plan</p>
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {plans.map((p) => {
                  const active = p.plan_code === selectedPlan;
                  return (
                    <button
                      type="button"
                      key={p.plan_code}
                      onClick={() => {
                        setSelectedPlan(p.plan_code);
                        setUpiSession(null);
                      }}
                      class={`text-left rounded-2xl border p-3.5 transition-all cursor-pointer ${
                        active
                          ? 'border-blue-500 bg-blue-500/10'
                          : 'border-slate-800 bg-slate-950/60 hover:border-slate-700'
                      }`}
                    >
                      <div class="text-xs font-bold">{p.name}</div>
                      <div class="text-sm font-extrabold mt-1">
                        ₹{p.price_inr ?? Math.round(p.price_usd * usdToInrRate)}{' '}
                        <span class="text-xs font-normal text-slate-400">/ ${p.price_usd}</span>
                      </div>
                      <div class="text-[11px] text-slate-400 mt-0.5">{p.duration_days} days</div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div class="space-y-2.5">
              <p class="text-xs font-semibold text-slate-300">2. Payment Method</p>
              <div class="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setMethod('upi')}
                  class={`flex items-center justify-center gap-2 py-2.5 rounded-xl border text-xs font-semibold cursor-pointer ${
                    method === 'upi'
                      ? 'border-blue-500 bg-blue-600 text-white'
                      : 'border-slate-800 bg-slate-950 text-slate-300'
                  }`}
                >
                  <QrCode class="w-4 h-4" />
                  <span>Direct UPI (INR)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setMethod('paypal')}
                  class={`flex items-center justify-center gap-2 py-2.5 rounded-xl border text-xs font-semibold cursor-pointer ${
                    method === 'paypal'
                      ? 'border-blue-500 bg-blue-600 text-white'
                      : 'border-slate-800 bg-slate-950 text-slate-300'
                  }`}
                >
                  <CreditCard class="w-4 h-4" />
                  <span>PayPal (USD)</span>
                </button>
              </div>
            </div>

            {method === 'paypal' ? (
              <button
                type="button"
                disabled={busy || !activePlan}
                onClick={startPayPal}
                class="w-full py-3 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-semibold cursor-pointer"
              >
                {busy ? 'Redirecting to PayPal...' : `Pay $${activePlan?.price_usd ?? 0} with PayPal`}
              </button>
            ) : !upiSession ? (
              <button
                type="button"
                disabled={busy || !activePlan}
                onClick={generateUpi}
                class="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-sm font-semibold cursor-pointer"
              >
                {busy
                  ? 'Generating UPI QR...'
                  : `Generate UPI QR (₹${activePlan?.price_inr ?? Math.round((activePlan?.price_usd ?? 0) * usdToInrRate)})`}
              </button>
            ) : (
              <form onSubmit={submitUtr} class="rounded-2xl border border-slate-800 bg-slate-950/70 p-4 space-y-3">
                <div class="flex flex-col items-center gap-2">
                  <img
                    src={upiSession.qrDataUrl}
                    alt="Scan to pay via UPI"
                    class="w-44 h-44 rounded-xl bg-white p-2"
                  />
                  <a
                    href={upiSession.upiUri}
                    class="text-xs text-blue-400 hover:underline font-semibold"
                  >
                    Open in UPI App (₹{upiSession.amountInr})
                  </a>
                </div>
                <input
                  type="text"
                  required
                  minLength={6}
                  value={utr}
                  onInput={(e) => setUtr((e.target as HTMLInputElement).value)}
                  placeholder="Enter 12-digit UPI UTR / Transaction ID"
                  class="w-full px-3 py-2.5 rounded-xl border border-slate-700 bg-slate-900 text-xs text-white outline-none"
                />
                <button
                  type="submit"
                  disabled={busy || utr.trim().length < 6}
                  class="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
                >
                  {busy ? 'Submitting...' : 'Submit UTR for Approval'}
                </button>
              </form>
            )}
          </>
        )}
      </div>
    </div>
  );
}
