import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { vi } from 'vitest';
import { api, setStoredToken } from '../api/client';
import { AuthProvider } from '../context/AuthContext';
import { CartProvider } from '../context/CartContext';
import { CheckoutPage } from '../pages/CheckoutPage';

describe('CheckoutPage (discount code validation & purchase)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('applies a valid discount code, updates the total, and submits discount_code on checkout', async () => {
    setStoredToken('buyer-token');
    vi.spyOn(api, 'me').mockResolvedValue({
      user: {
        id: 'u1',
        name: 'Alex Gamer',
        email: 'demo@eneba.local',
        status: 'active',
        role: 'user',
        created_at: '2026-12-01T00:00:00Z',
      },
    });
    vi.spyOn(api, 'getCart').mockResolvedValue({
      cart_id: 'c1',
      items: [
        {
          cart_item_id: 'ci1',
          offer_id: 'off1',
          quantity: 1,
          price: 40.0,
          currency: 'EUR',
          available_keys: 5,
          is_available: true,
          product_id: 'p1',
          product_name: 'Elden Ring (PC) Steam Key',
          product_slug: 'elden-ring-steam',
          thumbnail_url: null,
          seller_id: 's1',
          seller_name: 'NordicKeys',
          seller_rating: 4.96,
          seller_verified: true,
          region_name: 'GLOBAL',
          region_code: 'GLOBAL',
        },
      ],
      count: 1,
      subtotal: 40.0,
      total: 40.0,
      currency: 'EUR',
    });

    const validateSpy = vi.spyOn(api, 'validateDiscount').mockResolvedValue({
      valid: true,
      discount: {
        id: 'd1',
        code: 'ENEBA10',
        description: '10% off',
        discount_type: 'percentage',
        discount_value: 10,
        min_order_amount: 0,
        max_uses: null,
        used_count: 1,
        is_active: true,
        starts_at: null,
        ends_at: null,
        created_at: '2026-12-01T00:00:00Z',
      },
      subtotal: 40.0,
      discount_amount: 4.0,
      final_total: 36.0,
      currency: 'EUR',
    });

    const checkoutSpy = vi.spyOn(api, 'checkout').mockResolvedValue({
      order: {
        id: 'ord-1',
        order_number: 'ENB-20261201-ABC123',
        status: 'completed',
        subtotal: 40.0,
        discount_code: 'ENEBA10',
        discount_amount: 4.0,
        total: 36.0,
        currency: 'EUR',
        created_at: '2026-12-01T23:00:00Z',
        payment_provider: 'simulated_card',
        provider_reference: 'SIM-123',
        payment_status: 'paid',
        paid_at: '2026-12-01T23:00:00Z',
        items: [],
      },
    });

    render(
      <MemoryRouter>
        <AuthProvider>
          <CartProvider>
            <CheckoutPage />
          </CartProvider>
        </AuthProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Pay €40.00 Now')).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText(/Discount Code/i), { target: { value: 'eneba10' } });
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));

    await waitFor(() => {
      expect(validateSpy).toHaveBeenCalledWith('ENEBA10', 40);
      expect(screen.getByText('Pay €36.00 Now')).toBeInTheDocument();
      expect(screen.getByText('-€4.00')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Pay €36.00 Now' }));

    await waitFor(() => {
      expect(checkoutSpy).toHaveBeenCalledWith('simulated_card', expect.any(String), 'ENEBA10');
    });
  });
});
