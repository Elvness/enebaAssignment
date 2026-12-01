import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, ShoppingBag, Trash2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';

export const CartPage: React.FC = () => {
  const { cart, removeItem } = useCart();
  const { user } = useAuth();
  const navigate = useNavigate();

  if (cart.items.length === 0) {
    return (
      <div className="container" style={{ paddingTop: 48 }}>
        <div className="empty-state">
          <ShoppingBag size={42} color="#fad318" style={{ marginBottom: 12 }} />
          <h2>Your cart is empty</h2>
          <p className="muted" style={{ marginBottom: 20 }}>
            Explore thousands of digital keys, DLCs, and gift cards from verified sellers.
          </p>
          <Link to="/store" className="btn btn-primary">
            Browse Store
          </Link>
        </div>
      </div>
    );
  }

  const handleCheckoutClick = () => {
    if (!user) {
      navigate('/login?redirect=/checkout');
    } else {
      navigate('/checkout');
    }
  };

  return (
    <div className="container two-col-layout">
      <div className="surface-card">
        <h1 style={{ fontSize: '1.5rem', marginBottom: 16 }}>
          Shopping Cart ({cart.count})
        </h1>

        {cart.items.map((item) => (
          <div key={item.offer_id} className="cart-item-row">
            <img
              src={item.thumbnail_url || ''}
              alt={item.product_name}
              className="cart-thumb"
            />
            <div style={{ flex: 1, minWidth: 0 }}>
              <Link
                to={`/product/${item.product_slug}`}
                style={{ fontWeight: 700, fontSize: '1rem', display: 'block' }}
              >
                {item.product_name}
              </Link>
              <div className="muted" style={{ fontSize: '0.84rem', marginTop: 4 }}>
                Seller: <strong>{item.seller_name}</strong> • Region: {item.region_name}
              </div>
              <div className="muted" style={{ fontSize: '0.78rem', marginTop: 2 }}>
                Digital Key • Qty: {item.quantity}
              </div>
            </div>

            <div style={{ textAlign: 'right' }}>
              <div style={{ fontWeight: 800, fontSize: '1.2rem', marginBottom: 8 }}>
                €{item.price.toFixed(2)}
              </div>
              <button
                type="button"
                className="btn btn-danger btn-sm"
                onClick={() => removeItem(item.offer_id)}
              >
                <Trash2 size={14} /> Remove
              </button>
            </div>
          </div>
        ))}
      </div>

      <aside className="surface-card">
        <h2 style={{ fontSize: '1.2rem', marginBottom: 16 }}>Order Summary</h2>

        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            marginBottom: 10,
            color: 'var(--eneba-text-muted)',
          }}
        >
          <span>Items ({cart.count})</span>
          <span>€{cart.subtotal.toFixed(2)}</span>
        </div>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            marginBottom: 16,
            color: 'var(--eneba-green)',
            fontSize: '0.9rem',
          }}
        >
          <span>Instant digital delivery</span>
          <span>FREE</span>
        </div>

        <div
          style={{
            borderTop: '1px solid var(--eneba-border)',
            paddingTop: 14,
            marginBottom: 20,
            display: 'flex',
            justifyContent: 'space-between',
            fontSize: '1.3rem',
            fontWeight: 800,
          }}
        >
          <span>Total</span>
          <span style={{ color: 'var(--eneba-yellow)' }}>€{cart.total.toFixed(2)}</span>
        </div>

        <button
          type="button"
          className="btn btn-primary btn-full"
          onClick={handleCheckoutClick}
        >
          {user ? 'Proceed to Checkout' : 'Sign in to Checkout'} <ArrowRight size={17} />
        </button>

        {!user && (
          <p className="muted" style={{ fontSize: '0.8rem', marginTop: 12, textAlign: 'center' }}>
            Your cart items will be preserved automatically when you sign in.
          </p>
        )}
      </aside>
    </div>
  );
};
