'use client';

import { useEffect, useRef, useState } from 'react';

type Provider = 'STRIPE' | 'PAYPAL';
type Kind = 'ONE_TIME' | 'SUBSCRIPTION';
type Options = { stripe: { oneTime: boolean; subscription: boolean }; paypal: { oneTime: boolean; subscription: boolean } };
type Payment = { id: string; provider: Provider; kind: Kind; status: string; checkoutUrl?: string };
type BillRequest = <T>(path: string, options?: { token?: string; post?: boolean; body?: object; signal?: AbortSignal }) => Promise<T>;

const labels = { STRIPE: 'Stripe', PAYPAL: 'PayPal' } as const;

export function Billing({ token, request }: { token: string; request: BillRequest }) {
  const [options, setOptions] = useState<Options>();
  const [items, setItems] = useState<Payment[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const key = useRef<{ id: string; provider: Provider; kind: Kind } | null>(null);

  useEffect(() => {
    const abort = new AbortController();
    const settings = { signal: abort.signal };
    request<Options>('/payments/options', settings).then(setOptions).catch(() => undefined);
    const refresh = () => request<Payment[]>('/payments', { token, ...settings }).then(setItems).catch(() => undefined);
    void refresh();
    const interval = setInterval(refresh, 5000);
    return () => { abort.abort(); clearInterval(interval); };
  }, [request, token]);

  async function checkout(provider: Provider, kind: Kind) {
    if (busy) return;
    if (key.current?.provider !== provider || key.current.kind !== kind) key.current = { id: crypto.randomUUID(), provider, kind };
    setBusy(true);
    setMessage('');
    try {
      const result = await request<{ url?: string }>('/payments/checkout', {
        post: true, token, body: { provider, kind, idempotencyKey: key.current.id },
      });
      if (result.url) window.location.assign(result.url);
      else {
        key.current = null;
        setMessage('This checkout has already been processed.');
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Checkout failed.');
    } finally { setBusy(false); }
  }

  async function change(id: string, action: 'capture' | 'cancel') {
    setBusy(true);
    setMessage('');
    try {
      const result = await request<{ status: string }>('/payments/' + id + '/' + action, { post: true, token });
      setItems((items) => items.map((item) => item.id === id ? { ...item, status: result.status } : item));
      setMessage(action === 'cancel' ? 'Subscription canceled.' : result.status === 'PAID' ? 'Payment completed.' : 'Payment is pending.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Payment request failed.');
    } finally { setBusy(false); }
  }

  if (!options) return null;
  const providers = [
    { provider: 'STRIPE' as const, ...options.stripe },
    { provider: 'PAYPAL' as const, ...options.paypal },
  ].filter((provider) => provider.oneTime || provider.subscription);
  if (!providers.length && !items.length) return null;

  return (
    <section className="panel" aria-labelledby="billing-title">
      <h2 id="billing-title">Support the library</h2>
      <p>Sandbox checkout. Use a provider test account.</p>
      <div className="billing-options">
        {providers.map(({ provider, oneTime, subscription }) => <div key={provider} className="integration-actions">
          {oneTime && <button type="button" className="secondary" disabled={busy} onClick={() => checkout(provider, 'ONE_TIME')}>
            {labels[provider]} · $5 one-time
          </button>}
          {subscription && <button type="button" className="secondary" disabled={busy} onClick={() => checkout(provider, 'SUBSCRIPTION')}>
            {labels[provider]} · Monthly
          </button>}
        </div>)}
      </div>
      {message && <p role="status">{message}</p>}
      <ul>
        {items.map((item) => <li key={item.id} className="reservation-actions">
          <span>{labels[item.provider]} · {item.kind === 'SUBSCRIPTION' ? 'Monthly' : 'One-time'} · {item.status.toLowerCase()}</span>
          {item.status === 'PENDING' && item.checkoutUrl && <a href={item.checkoutUrl}>Resume checkout</a>}
          {item.provider === 'PAYPAL' && item.kind === 'ONE_TIME' && item.status === 'PENDING' &&
            <button type="button" className="secondary" disabled={busy} onClick={() => change(item.id, 'capture')}>Complete approved payment</button>}
          {item.kind === 'SUBSCRIPTION' && ['ACTIVE', 'SUSPENDED'].includes(item.status) &&
            <button type="button" className="secondary" disabled={busy} onClick={() => change(item.id, 'cancel')}>Cancel subscription</button>}
        </li>)}
      </ul>
    </section>
  );
}
