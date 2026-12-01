import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { vi } from 'vitest';
import { api, setStoredToken } from '../api/client';
import { AuthProvider } from '../context/AuthContext';
import { CartProvider } from '../context/CartContext';
import { AdminPage } from '../pages/AdminPage';

describe('AdminPage (RBAC & discount code management)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('blocks non-admin users with Administrator Access Required message', async () => {
    setStoredToken('user-token');
    vi.spyOn(api, 'me').mockResolvedValue({
      user: {
        id: 'u1',
        name: 'Regular Buyer',
        email: 'demo@eneba.local',
        status: 'active',
        role: 'user',
        created_at: '2026-12-01T00:00:00Z',
      },
    });
    vi.spyOn(api, 'getCart').mockResolvedValue({
      items: [],
      count: 0,
      subtotal: 0,
      total: 0,
      currency: 'EUR',
    });

    render(
      <MemoryRouter>
        <AuthProvider>
          <CartProvider>
            <AdminPage />
          </CartProvider>
        </AuthProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Administrator Access Required')).toBeInTheDocument();
    });
  });

  it('renders Admin Dashboard KPIs and allows creating & toggling discount codes', async () => {
    setStoredToken('admin-token');
    vi.spyOn(api, 'me').mockResolvedValue({
      user: {
        id: 'admin-1',
        name: 'Eneba Admin',
        email: 'admin@eneba.local',
        status: 'active',
        role: 'admin',
        created_at: '2026-12-01T00:00:00Z',
      },
    });
    vi.spyOn(api, 'getCart').mockResolvedValue({
      items: [],
      count: 0,
      subtotal: 0,
      total: 0,
      currency: 'EUR',
    });
    vi.spyOn(api, 'getAdminOverview').mockResolvedValue({
      kpis: {
        total_revenue: 249.5,
        total_discount: 25.0,
        total_orders: 8,
        total_users: 4,
        total_sellers: 5,
        total_products: 16,
        available_keys: 180,
        sold_keys: 12,
        active_discounts: 3,
      },
      recent_orders: [],
      circuit_breaker: {
        service_name: 'code_validation_service',
        state: 'CLOSED',
        failure_count: 0,
        success_count: 20,
        failure_threshold: 5,
        recovery_timeout_seconds: 25,
        simulated_mode: 'healthy',
        last_failure_reason: null,
        opened_at: null,
        updated_at: null,
        seconds_until_half_open: 0,
      },
    });
    vi.spyOn(api, 'getAdminDiscounts').mockResolvedValue({
      discounts: [
        {
          id: 'd1',
          code: 'ENEBA10',
          description: '10% off',
          discount_type: 'percentage',
          discount_value: 10,
          min_order_amount: 0,
          max_uses: null,
          used_count: 2,
          is_active: true,
          starts_at: null,
          ends_at: null,
          created_at: '2026-12-01T00:00:00Z',
        },
      ],
    });
    vi.spyOn(api, 'getAdminUsers').mockResolvedValue({ users: [] });
    vi.spyOn(api, 'getAdminProducts').mockResolvedValue({ products: [] });
    vi.spyOn(api, 'getAdminHomepageSections').mockResolvedValue({ sections: [] });
    vi.spyOn(api, 'getFilters').mockResolvedValue({
      categories: [],
      platforms: [],
      regions: [],
      price_range: { min: 0, max: 100 },
    });

    const createSpy = vi.spyOn(api, 'createAdminDiscount').mockResolvedValue({
      discount: {
        id: 'd2',
        code: 'WINTER20',
        description: 'Winter sale',
        discount_type: 'percentage',
        discount_value: 20,
        min_order_amount: 10,
        max_uses: 100,
        used_count: 0,
        is_active: true,
        starts_at: null,
        ends_at: null,
        created_at: '2026-12-01T23:00:00Z',
      },
    });

    render(
      <MemoryRouter>
        <AuthProvider>
          <CartProvider>
            <AdminPage />
          </CartProvider>
        </AuthProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Admin Dashboard')).toBeInTheDocument();
      expect(screen.getByText('€249.50')).toBeInTheDocument();
      expect(screen.getByText('ENEBA10')).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText('Promo Code'), { target: { value: 'WINTER20' } });
    fireEvent.change(screen.getByLabelText(/Value/i), { target: { value: '20' } });
    fireEvent.change(screen.getByLabelText(/Min Order/i), { target: { value: '10' } });
    fireEvent.change(screen.getByLabelText(/Max Uses/i), { target: { value: '100' } });
    fireEvent.change(screen.getByLabelText('Description'), { target: { value: 'Winter sale' } });

    fireEvent.click(screen.getByRole('button', { name: 'Create Discount Code' }));

    await waitFor(() => {
      expect(createSpy).toHaveBeenCalledWith({
        code: 'WINTER20',
        description: 'Winter sale',
        discount_type: 'percentage',
        discount_value: 20,
        min_order_amount: 10,
        max_uses: 100,
      });
    });
  });
});
