import React, { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CreditCard, Lock, ShieldCheck, Tag, Wallet, X } from 'lucide-react';
import { api } from '../api/client';
import { useCart } from '../context/CartContext';
import type { DiscountValidationResponse } from '../types';

const paymentMethods = [
  {
    id: 'simulated_card',
    label: 'Credit / Debit Card (Test Mode)',
    desc: 'Instant simulated card authorization — no real money charged.',
  },
  {
    id: 'eneba_wallet_test',
    label: 'Eneba Wallet (Demo Balance)',
    desc: 'Zero-fee simulated wallet payment.',
  },
  {
    id: 'paypal_sandbox',
    label: 'PayPal Sandbox',
    desc: 'Simulated PayPal Express approval.',
  },
];

export const CheckoutPage: React.FC = () => {
  const { cart, refreshCart, showToast } = useCart();
  const navigate = useNavigate();

  const [paymentMethod, setPaymentMethod] = useState('simulated_card');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Discount code state
  const [promoInput, setPromoInput] = useState('');
  const [appliedDiscount, setAppliedDiscount] = useState<DiscountValidationResponse | null>(null);
  const [promoLoading, setPromoLoading] = useState(false);
  const [promoError, setPromoError] = useState<string | null>(null);

  // Stable idempotency key per checkout session so accidental double-clicks never double-charge
  const idempotencyKey = useMemo(
    () => `chk-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
    []
  );

  if (cart.items.length === 0) {
    return (
      <div className="container" style={{ paddingTop: 48 }}>
        <div className="empty-state">
          <h2>Nothing to check out</h2>
          <p className="muted" style={{ marginBottom: 18 }}>
            Add a game key to your cart first.
          </p>
          <Link to="/store" className="btn btn-primary">
            Explore Store
          </Link>
        </div>
      </div>
    );
  }

  const discountAmount = appliedDiscount ? appliedDiscount.discount_amount : 0;
  const finalTotal = Math.max(0, Math.round((cart.subtotal - discountAmount) * 100) / 100);

  const handleApplyPromo = async () => {
    const code = promoInput.trim().toUpperCase();
    if (!code) return;
    setPromoLoading(true);
    setPromoError(null);
    try {
      const res = await api.validateDiscount(code, cart.subtotal);
      setAppliedDiscount(res);
      setPromoInput(res.discount.code);
      showToast(`Discount code ${res.discount.code} applied (-€${res.discount_amount.toFixed(2)})`);
    } catch (err) {
      setAppliedDiscount(null);
      setPromoError(err instanceof Error ? err.message : 'Invalid discount code.');
    } finally {
      setPromoLoading(false);
    }
  };

  const handleRemovePromo = () => {
    setAppliedDiscount(null);
    setPromoInput('');
    setPromoError(null);
  };

  const handlePay = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);

    try {
      const res = await api.checkout(
        paymentMethod,
        idempotencyKey,
        appliedDiscount?.discount.code
      );
      await refreshCart();
      showToast(`Order ${res.order.order_number} completed! Digital keys delivered.`);
      navigate(`/orders?highlight=${encodeURIComponent(res.order.id)}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Checkout failed. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="container two-col-layout">
      <form className="surface-card" onSubmit={handlePay}>
        <h1 style={{ fontSize: '1.5rem', marginBottom: 6 }}>Secure Checkout</h1>
        <p className="muted" style={{ fontSize: '0.9rem', marginBottom: 22 }}>
          Simulated payment environment — no real money is involved. Your digital keys will be
          decrypted and delivered immediately after payment.
        </p>

        {error && <div className="form-error">{error}</div>}

        <h2 style={{ fontSize: '1.05rem', marginBottom: 12 }}>Select Payment Method</h2>

        {paymentMethods.map((m) => (
          <label
            key={m.id}
            className={`payment-option ${paymentMethod === m.id ? 'selected' : ''}`}
          >
            <input
              type="radio"
              name="payment_method"
              value={m.id}
              checked={paymentMethod === m.id}
              onChange={() => setPaymentMethod(m.id)}
            />
            {m.id === 'eneba_wallet_test' ? (
              <Wallet size={20} color="#fad318" />
            ) : (
              <CreditCard size={20} color="#fad318" />
            )}
            <div>
              <div style={{ fontWeight: 700, fontSize: '0.95rem' }}>{m.label}</div>
              <div className="muted" style={{ fontSize: '0.8rem' }}>
                {m.desc}
              </div>
            </div>
          </label>
        ))}

        <div
          style={{
            marginTop: 22,
            padding: '12px 14px',
            borderRadius: 6,
            background: 'rgba(35, 194, 153, 0.1)',
            border: '1px solid rgba(35, 194, 153, 0.3)',
            fontSize: '0.84rem',
            display: 'flex',
            alignItems: 'center',
            gap: 10,
          }}
        >
          <ShieldCheck size={18} color="#23c299" />
          <span>
            Inventory keys are atomically reserved in PostgreSQL and delivered exclusively to your
            account.
          </span>
        </div>

        <button
          type="submit"
          className="btn btn-primary btn-full"
          style={{ marginTop: 22, padding: '14px 20px', fontSize: '1rem' }}
          disabled={submitting}
        >
          <Lock size={17} />
          {submitting
            ? 'Processing Payment & Unlocking Keys...'
            : `Pay €${finalTotal.toFixed(2)} Now`}
        </button>
      </form>

      <aside className="surface-card">
        <h2 style={{ fontSize: '1.15rem', marginBottom: 14 }}>Items in Your Order</h2>

        {cart.items.map((item) => (
          <div
            key={item.offer_id}
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              gap: 12,
              padding: '10px 0',
              borderBottom: '1px solid var(--eneba-border)',
              fontSize: '0.9rem',
            }}
          >
            <div>
              <div style={{ fontWeight: 600 }}>{item.product_name}</div>
              <div className="muted" style={{ fontSize: '0.78rem' }}>
                {item.seller_name} • {item.region_name}
              </div>
            </div>
            <div style={{ fontWeight: 700, whiteSpace: 'nowrap' }}>€{item.price.toFixed(2)}</div>
          </div>
        ))}

        {/* Discount Code Box */}
        <div
          style={{
            marginTop: 16,
            paddingTop: 14,
            borderTop: '1px solid var(--eneba-border)',
          }}
        >
          <label className="filter-label" htmlFor="promo-code-input" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <Tag size={14} color="#fad318" /> Discount Code
          </label>
          <div style={{ display: 'flex', gap: 8 }}>
            <input
              id="promo-code-input"
              type="text"
              className="input-field"
              placeholder="e.g. ENEBA10, SAVE5"
              value={promoInput}
              onChange={(e) => setPromoInput(e.target.value.toUpperCase())}
              disabled={promoLoading}
            />
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={handleApplyPromo}
              disabled={promoLoading || !promoInput.trim()}
            >
              {promoLoading ? '...' : 'Apply'}
            </button>
          </div>
          {promoError && (
            <div style={{ color: 'var(--eneba-danger)', fontSize: '0.8rem', marginTop: 6 }}>
              {promoError}
            </div>
          )}
          {appliedDiscount && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginTop: 8,
                padding: '6px 10px',
                borderRadius: 4,
                background: 'rgba(35, 194, 153, 0.14)',
                border: '1px solid rgba(35, 194, 153, 0.35)',
                fontSize: '0.82rem',
                color: 'var(--eneba-green)',
              }}
            >
              <span>
                <strong>{appliedDiscount.discount.code}</strong> applied (-€
                {appliedDiscount.discount_amount.toFixed(2)})
              </span>
              <button
                type="button"
                onClick={handleRemovePromo}
                aria-label="Remove discount code"
                style={{ background: 'none', border: 'none', color: '#fff', cursor: 'pointer', display: 'inline-flex' }}
              >
                <X size={14} />
              </button>
            </div>
          )}
        </div>

        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            marginTop: 14,
            fontSize: '0.9rem',
            color: 'var(--eneba-text-muted)',
          }}
        >
          <span>Subtotal</span>
          <span>€{cart.subtotal.toFixed(2)}</span>
        </div>

        {discountAmount > 0 && (
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              marginTop: 6,
              fontSize: '0.9rem',
              color: 'var(--eneba-green)',
            }}
          >
            <span>Discount ({appliedDiscount?.discount.code})</span>
            <span>-€{discountAmount.toFixed(2)}</span>
          </div>
        )}

        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            marginTop: 12,
            paddingTop: 12,
            borderTop: '1px solid var(--eneba-border)',
            fontSize: '1.25rem',
            fontWeight: 800,
          }}
        >
          <span>Total</span>
          <span style={{ color: 'var(--eneba-yellow)' }}>€{finalTotal.toFixed(2)}</span>
        </div>
      </aside>
    </div>
  );
};
