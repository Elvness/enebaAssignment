import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Check, CheckCircle2, Copy, Download, Eye, EyeOff, KeyRound, Package } from 'lucide-react';
import { api } from '../api/client';
import type { Order } from '../types';

export const OrdersPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const highlightId = searchParams.get('highlight');

  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  useEffect(() => {
    api
      .getOrders()
      .then((res) => {
        setOrders(res.orders);
        // Auto-reveal keys for a freshly completed highlighted order
        if (highlightId) {
          const target = res.orders.find((o) => o.id === highlightId);
          if (target) {
            const initial: Record<string, boolean> = {};
            target.items.forEach((it) => {
              initial[it.id] = true;
            });
            setRevealed(initial);
          }
        }
      })
      .finally(() => setLoading(false));
  }, [highlightId]);

  const handleCopy = async (itemId: string, code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedId(itemId);
      window.setTimeout(() => setCopiedId((prev) => (prev === itemId ? null : prev)), 2000);
    } catch {
      // clipboard unavailable
    }
  };

  const handleDownloadReceipt = async (order: Order) => {
    setDownloadingId(order.id);
    try {
      const receiptText = await api.downloadOrderReceipt(order.id);
      const blob = new Blob([receiptText], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `invoice-${order.order_number}.txt`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      // ignore download error
    } finally {
      setDownloadingId(null);
    }
  };

  if (loading) {
    return (
      <div className="container" style={{ paddingTop: 32 }}>
        <div className="skeleton-card" style={{ height: 220 }} />
      </div>
    );
  }

  return (
    <div className="container" style={{ paddingTop: 28 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 22 }}>
        <div>
          <h1 style={{ fontSize: '1.6rem' }}>My Orders &amp; Digital Keys</h1>
          <p className="muted" style={{ margin: '4px 0 0', fontSize: '0.9rem' }}>
            All purchased keys are stored securely and available anytime.
          </p>
        </div>
        <Link to="/store" className="btn btn-secondary btn-sm">
          Continue Shopping
        </Link>
      </div>

      {orders.length === 0 ? (
        <div className="empty-state">
          <Package size={42} color="#fad318" style={{ marginBottom: 12 }} />
          <h2>No orders yet</h2>
          <p className="muted" style={{ marginBottom: 20 }}>
            Once you complete a purchase, your digital activation keys will appear right here.
          </p>
          <Link to="/store" className="btn btn-primary">
            Explore Catalog
          </Link>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          {orders.map((order) => {
            const isHighlighted = highlightId === order.id;

            return (
              <div
                key={order.id}
                className="surface-card"
                style={
                  isHighlighted
                    ? { borderColor: 'var(--eneba-green)', boxShadow: '0 0 0 1px var(--eneba-green)' }
                    : undefined
                }
              >
                {isHighlighted && (
                  <div
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 8,
                      color: 'var(--eneba-green)',
                      fontWeight: 700,
                      fontSize: '0.9rem',
                      marginBottom: 12,
                    }}
                  >
                    <CheckCircle2 size={18} /> Payment confirmed! Your digital keys are ready below.
                  </div>
                )}

                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: 12,
                    paddingBottom: 14,
                    borderBottom: '1px solid var(--eneba-border)',
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 800, fontSize: '1.05rem' }}>
                      Order #{order.order_number}
                    </div>
                    <div className="muted" style={{ fontSize: '0.82rem', marginTop: 2 }}>
                      {new Date(order.created_at).toLocaleString()} • Payment:{' '}
                      {order.payment_provider || 'simulated'} ({order.provider_reference || 'N/A'})
                    </div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <span className="pill pill-region" style={{ marginBottom: 4 }}>
                      {order.status}
                    </span>
                    <div style={{ fontWeight: 800, fontSize: '1.15rem' }}>
                      €{order.total.toFixed(2)}
                    </div>
                    {order.discount_code && (order.discount_amount ?? 0) > 0 && (
                      <div style={{ fontSize: '0.76rem', color: 'var(--eneba-green)', marginTop: 2 }}>
                        Code {order.discount_code} (-€{(order.discount_amount ?? 0).toFixed(2)})
                      </div>
                    )}
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      style={{ marginTop: 8 }}
                      disabled={downloadingId === order.id}
                      onClick={() => handleDownloadReceipt(order)}
                    >
                      <Download size={14} />{' '}
                      {downloadingId === order.id ? 'Downloading...' : 'Download Invoice'}
                    </button>
                  </div>
                </div>

                <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 16 }}>
                  {order.items.map((item) => {
                    const isShown = Boolean(revealed[item.id]);

                    return (
                      <div
                        key={item.id}
                        style={{
                          background: 'var(--eneba-bg-darker)',
                          borderRadius: 8,
                          padding: 16,
                          border: '1px solid var(--eneba-border)',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
                          <div>
                            <div style={{ fontWeight: 700 }}>{item.product_name}</div>
                            <div className="muted" style={{ fontSize: '0.82rem', marginTop: 3 }}>
                              Seller: {item.seller_name} • Region: {item.region_name || 'GLOBAL'}
                            </div>
                          </div>
                          <div style={{ fontWeight: 700 }}>€{item.unit_price.toFixed(2)}</div>
                        </div>

                        {item.digital_key && (
                          <div className="key-box">
                            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                              <KeyRound size={18} color="#fad318" />
                              <span className="key-code">
                                {isShown ? item.digital_key : 'ENB-•••••-•••••-•••••'}
                              </span>
                            </div>
                            <div style={{ display: 'flex', gap: 8 }}>
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={() =>
                                  setRevealed((prev) => ({ ...prev, [item.id]: !prev[item.id] }))
                                }
                              >
                                {isShown ? <EyeOff size={14} /> : <Eye size={14} />}
                                {isShown ? 'Hide' : 'Reveal Key'}
                              </button>
                              {isShown && (
                                <button
                                  type="button"
                                  className="btn btn-primary btn-sm"
                                  onClick={() => handleCopy(item.id, item.digital_key!)}
                                >
                                  {copiedId === item.id ? <Check size={14} /> : <Copy size={14} />}
                                  {copiedId === item.id ? 'Copied' : 'Copy'}
                                </button>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
