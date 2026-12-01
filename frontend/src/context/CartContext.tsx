import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api } from '../api/client';
import type { CartItem, CartPayload } from '../types';
import { useAuth } from './AuthContext';

const GUEST_CART_KEY = 'eneba_guest_cart_v1';

interface CartContextValue {
  cart: CartPayload;
  loading: boolean;
  toast: string | null;
  showToast: (message: string) => void;
  addItem: (item: CartItem) => Promise<void>;
  removeItem: (offerId: string) => Promise<void>;
  refreshCart: () => Promise<void>;
  clearLocalCart: () => void;
  hasOffer: (offerId: string) => boolean;
}

const emptyCart: CartPayload = {
  items: [],
  count: 0,
  subtotal: 0,
  total: 0,
  currency: 'EUR',
};

function readGuestCart(): CartItem[] {
  try {
    const raw = localStorage.getItem(GUEST_CART_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function buildGuestPayload(items: CartItem[]): CartPayload {
  const subtotal = Math.round(items.reduce((acc, i) => acc + i.price, 0) * 100) / 100;
  return {
    items,
    count: items.length,
    subtotal,
    total: subtotal,
    currency: 'EUR',
  };
}

const CartContext = createContext<CartContextValue | undefined>(undefined);

export const CartProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, loading: authLoading } = useAuth();
  const [cart, setCart] = useState<CartPayload>(emptyCart);
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => {
      setToast((prev) => (prev === message ? null : prev));
    }, 3200);
  }, []);

  const refreshCart = useCallback(async () => {
    if (!user) {
      setCart(buildGuestPayload(readGuestCart()));
      return;
    }
    setLoading(true);
    try {
      const data = await api.getCart();
      setCart(data);
    } catch {
      setCart(emptyCart);
    } finally {
      setLoading(false);
    }
  }, [user]);

  // Sync guest cart items into PostgreSQL cart right after signing in
  useEffect(() => {
    if (authLoading) return;

    if (user) {
      const guestItems = readGuestCart();
      if (guestItems.length > 0) {
        const offerIds = guestItems.map((i) => i.offer_id);
        setLoading(true);
        api
          .syncCart(offerIds)
          .then((data) => {
            localStorage.removeItem(GUEST_CART_KEY);
            setCart(data);
          })
          .catch(() => refreshCart())
          .finally(() => setLoading(false));
      } else {
        refreshCart();
      }
    } else {
      setCart(buildGuestPayload(readGuestCart()));
    }
  }, [user, authLoading, refreshCart]);

  const addItem = useCallback(
    async (item: CartItem) => {
      if (user) {
        const updated = await api.addToCart(item.offer_id);
        setCart(updated);
        showToast(`Added "${item.product_name}" to cart`);
        return;
      }

      const existing = readGuestCart();
      if (!existing.some((x) => x.offer_id === item.offer_id)) {
        const next = [item, ...existing];
        localStorage.setItem(GUEST_CART_KEY, JSON.stringify(next));
        setCart(buildGuestPayload(next));
      }
      showToast(`Added "${item.product_name}" to cart`);
    },
    [user, showToast]
  );

  const removeItem = useCallback(
    async (offerId: string) => {
      if (user) {
        const updated = await api.removeFromCart(offerId);
        setCart(updated);
        showToast('Removed item from cart');
        return;
      }

      const next = readGuestCart().filter((x) => x.offer_id !== offerId);
      localStorage.setItem(GUEST_CART_KEY, JSON.stringify(next));
      setCart(buildGuestPayload(next));
      showToast('Removed item from cart');
    },
    [user, showToast]
  );

  const clearLocalCart = useCallback(() => {
    localStorage.removeItem(GUEST_CART_KEY);
    setCart(emptyCart);
  }, []);

  const hasOffer = useCallback(
    (offerId: string) => cart.items.some((i) => i.offer_id === offerId),
    [cart.items]
  );

  return (
    <CartContext.Provider
      value={{
        cart,
        loading,
        toast,
        showToast,
        addItem,
        removeItem,
        refreshCart,
        clearLocalCart,
        hasOffer,
      }}
    >
      {children}
      {toast && <div className="eneba-toast">{toast}</div>}
    </CartContext.Provider>
  );
};

export function useCart(): CartContextValue {
  const ctx = useContext(CartContext);
  if (!ctx) {
    throw new Error('useCart must be used inside CartProvider');
  }
  return ctx;
}
