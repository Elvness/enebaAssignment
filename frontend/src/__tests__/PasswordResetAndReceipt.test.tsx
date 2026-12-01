import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { vi } from 'vitest';
import { api } from '../api/client';
import { ForgotPasswordPage } from '../pages/ForgotPasswordPage';
import { OrdersPage } from '../pages/OrdersPage';
import { ResetPasswordPage } from '../pages/ResetPasswordPage';

describe('Password Reset Flow & Invoice Receipt Download', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('requests a password reset token and displays continuation link', async () => {
    const forgotSpy = vi.spyOn(api, 'forgotPassword').mockResolvedValue({
      message: 'Password reset token generated (valid for 30 minutes).',
      demo_reset_token: 'demo-token-abc123',
      expires_in_min: 30,
    });

    render(
      <MemoryRouter>
        <ForgotPasswordPage />
      </MemoryRouter>
    );

    fireEvent.change(screen.getByLabelText('Account Email'), {
      target: { value: 'demo@eneba.local' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Request Reset Token/i }));

    await waitFor(() => {
      expect(forgotSpy).toHaveBeenCalledWith('demo@eneba.local');
      expect(screen.getByText('demo-token-abc123')).toBeInTheDocument();
      expect(screen.getByText(/Continue to Reset Password/i)).toBeInTheDocument();
    });
  });

  it('submits reset token and new password on ResetPasswordPage', async () => {
    const resetSpy = vi.spyOn(api, 'resetPassword').mockResolvedValue({
      message: 'Password updated successfully.',
    });

    render(
      <MemoryRouter initialEntries={['/reset-password?email=demo%40eneba.local&token=tok123']}>
        <ResetPasswordPage />
      </MemoryRouter>
    );

    fireEvent.change(screen.getByLabelText(/New Password/i), {
      target: { value: 'NewStrongPass99!' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Update Password/i }));

    await waitFor(() => {
      expect(resetSpy).toHaveBeenCalledWith('demo@eneba.local', 'tok123', 'NewStrongPass99!');
      expect(screen.getByText(/Password updated!/i)).toBeInTheDocument();
    });
  });

  it('triggers invoice receipt download on OrdersPage', async () => {
    vi.spyOn(api, 'getOrders').mockResolvedValue({
      orders: [
        {
          id: 'ord-99',
          order_number: 'ENB-20261201-XYZ999',
          status: 'completed',
          subtotal: 30.0,
          discount_code: 'ENEBA10',
          discount_amount: 3.0,
          total: 27.0,
          currency: 'EUR',
          created_at: '2026-12-01T23:00:00Z',
          payment_provider: 'simulated_card',
          provider_reference: 'SIM-99',
          payment_status: 'paid',
          paid_at: '2026-12-01T23:00:00Z',
          items: [
            {
              id: 'oi-1',
              product_id: 'p1',
              product_slug: 'elden-ring-steam',
              product_name: 'Elden Ring (PC) Steam Key',
              thumbnail_url: null,
              seller_name: 'NordicKeys',
              unit_price: 30.0,
              quantity: 1,
              region_name: 'GLOBAL',
              delivery_status: 'delivered',
              delivered_at: '2026-12-01T23:00:00Z',
              digital_key: 'ENB-11111-22222-33333',
            },
          ],
        },
      ],
    });
    const receiptSpy = vi.spyOn(api, 'downloadOrderReceipt').mockResolvedValue('INVOICE / RECEIPT');
    Object.defineProperty(URL, 'createObjectURL', {
      writable: true,
      value: vi.fn(() => 'blob:test'),
    });
    Object.defineProperty(URL, 'revokeObjectURL', {
      writable: true,
      value: vi.fn(),
    });

    render(
      <MemoryRouter>
        <OrdersPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Order #ENB-20261201-XYZ999')).toBeInTheDocument();
      expect(screen.getByText(/Code ENEBA10/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Download Invoice/i }));

    await waitFor(() => {
      expect(receiptSpy).toHaveBeenCalledWith('ord-99');
    });
  });
});
