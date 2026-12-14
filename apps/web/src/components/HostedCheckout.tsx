import { useEffect, useState } from 'preact/hooks';
import QRCode from 'qrcode';
import { CheckCircle2, CreditCard, QrCode, ShieldCheck } from 'lucide-preact';
import { billingApi, type PlanRow } from '../api';
import { FaysoLogo } from './FaysoLogo';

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
    <div class="min-h-screen bg-base-200 flex flex-col items-center justify-center p-4 gap-4">
      <div class="card w-full max-w-lg bg-base-100 border border-base-300 shadow-2xl animate-enter">
        <div class="card-body gap-5">
          <div class="flex items-center justify-between gap-3">
            <div class="flex items-center gap-3">
              <FaysoLogo class="h-8 w-auto" />
              <div>
                <span class="badge badge-primary badge-soft badge-xs uppercase font-bold">
                  {appId} Billing
                </span>
                <h1 class="text-lg font-bold tracking-tight mt-0.5">Complete Subscription</h1>
                <p class="text-xs text-base-content/60 font-mono">Tenant: {tenantId}</p>
              </div>
            </div>
            <ShieldCheck class="w-7 h-7 text-success shrink-0" />
          </div>

          {error && (
            <div role="alert" class="alert alert-error text-xs py-2.5">
              <span>{error}</span>
            </div>
          )}

          {submitted ? (
            <div class="card bg-success/10 border border-success/30">
              <div class="card-body items-center text-center gap-2">
                <CheckCircle2 class="w-10 h-10 text-success" />
                <h2 class="text-base font-bold">UTR Submitted for Verification</h2>
                <p class="text-xs">
                  Reference: <span class="font-mono font-semibold">{submitted}</span>
                </p>
                <p class="text-xs text-base-content/70">
                  Your subscription will activate automatically as soon as an admin confirms your payment.
                </p>
              </div>
            </div>
          ) : loading ? (
            <div class="skeleton h-44 w-full rounded-box" />
          ) : plans.length === 0 ? (
            <p class="text-xs text-base-content/60">No active plans found for {appId}.</p>
          ) : (
            <>
              <div class="space-y-2">
                <p class="text-xs font-semibold text-base-content/80">1. Choose Plan</p>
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
                        class={`card text-left border transition-all cursor-pointer ${
                          active
                            ? 'border-primary bg-primary/10'
                            : 'border-base-300 bg-base-200 hover:border-base-content/30'
                        }`}
                      >
                        <div class="card-body p-3.5 gap-1">
                          <div class="text-xs font-bold">{p.name}</div>
                          <div class="text-sm font-extrabold">
                            ₹{p.price_inr ?? Math.round(p.price_usd * usdToInrRate)}{' '}
                            <span class="text-xs font-normal text-base-content/60">/ ${p.price_usd}</span>
                          </div>
                          <div class="text-[11px] text-base-content/60">{p.duration_days} days</div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div class="space-y-2.5">
                <p class="text-xs font-semibold text-base-content/80">2. Payment Method</p>
                <div class="join w-full">
                  <button
                    type="button"
                    onClick={() => setMethod('upi')}
                    class={`btn btn-sm join-item flex-1 ${
                      method === 'upi' ? 'btn-primary' : 'btn-outline'
                    }`}
                  >
                    <QrCode class="w-4 h-4" />
                    <span>Direct UPI (INR)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setMethod('paypal')}
                    class={`btn btn-sm join-item flex-1 ${
                      method === 'paypal' ? 'btn-primary' : 'btn-outline'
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
                  onClick={() => void startPayPal()}
                  class="btn btn-primary w-full"
                >
                  {busy ? 'Redirecting to PayPal...' : `Pay $${activePlan?.price_usd ?? 0} with PayPal`}
                </button>
              ) : !upiSession ? (
                <button
                  type="button"
                  disabled={busy || !activePlan}
                  onClick={() => void generateUpi()}
                  class="btn btn-success w-full"
                >
                  {busy
                    ? 'Generating UPI QR...'
                    : `Generate UPI QR (₹${activePlan?.price_inr ?? Math.round((activePlan?.price_usd ?? 0) * usdToInrRate)})`}
                </button>
              ) : (
                <form
                  onSubmit={(e) => void submitUtr(e)}
                  class="card bg-base-200 border border-base-300"
                >
                  <div class="card-body p-4 gap-3">
                    <div class="flex flex-col items-center gap-2">
                      <img
                        src={upiSession.qrDataUrl}
                        alt="Scan to pay via UPI"
                        class="w-44 h-44 rounded-box bg-white p-2"
                      />
                      <a
                        href={upiSession.upiUri}
                        class="link link-primary text-xs font-semibold"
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
                      class="input input-bordered input-sm w-full"
                    />
                    <button
                      type="submit"
                      disabled={busy || utr.trim().length < 6}
                      class="btn btn-success btn-sm w-full"
                    >
                      {busy ? 'Submitting...' : 'Submit UTR for Approval'}
                    </button>
                  </div>
                </form>
              )}
            </>
          )}
        </div>
      </div>
      <footer class="text-xs text-base-content/60">
        <a
          href="https://fayso.org"
          target="_blank"
          rel="noreferrer"
          class="inline-flex items-center gap-1.5 hover:text-base-content transition-colors"
        >
          <span>Powered by</span>
          <FaysoLogo class="h-4 w-auto" />
        </a>
      </footer>
    </div>
  );
}
