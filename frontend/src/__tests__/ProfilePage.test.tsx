import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { vi } from 'vitest';
import { api, setStoredToken } from '../api/client';
import { AuthProvider } from '../context/AuthContext';
import { CartProvider } from '../context/CartContext';
import { ProfilePage } from '../pages/ProfilePage';

describe('ProfilePage (user data, stats, update & sessions)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('displays user details, order stats, sessions, and allows updating profile info', async () => {
    setStoredToken('profile-token');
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
      items: [],
      count: 0,
      subtotal: 0,
      total: 0,
      currency: 'EUR',
    });
    vi.spyOn(api, 'getProfile').mockResolvedValue({
      user: {
        id: 'u1',
        name: 'Alex Gamer',
        email: 'demo@eneba.local',
        status: 'active',
        role: 'user',
        created_at: '2026-12-01T00:00:00Z',
      },
      stats: {
        total_orders: 3,
        total_spent: 84.5,
        total_saved: 9.25,
        delivered_keys: 4,
        active_sessions: 2,
      },
      seller: {
        id: 's1',
        name: 'AlexKeys',
        slug: 'alexkeys',
        rating: 5.0,
        is_verified: true,
      },
      sessions: [
        {
          id: 'sess-current-111111',
          created_at: '2026-12-01T20:00:00Z',
          expires_at: '2026-12-08T20:00:00Z',
          is_current: true,
        },
        {
          id: 'sess-other-222222',
          created_at: '2026-12-01T18:00:00Z',
          expires_at: '2026-12-08T18:00:00Z',
          is_current: false,
        },
      ],
    });
    const updateSpy = vi.spyOn(api, 'updateProfile').mockResolvedValue({
      user: {
        id: 'u1',
        name: 'Alex Pro',
        email: 'demo@eneba.local',
        status: 'active',
        role: 'user',
        created_at: '2026-12-01T00:00:00Z',
      },
      message: 'Profile updated successfully.',
    });
    const revokeSpy = vi.spyOn(api, 'revokeSession').mockResolvedValue({
      message: 'Session revoked.',
    });

    render(
      <MemoryRouter>
        <AuthProvider>
          <CartProvider>
            <ProfilePage />
          </CartProvider>
        </AuthProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Alex Gamer')).toBeInTheDocument();
      expect(screen.getByText('€84.50')).toBeInTheDocument();
      expect(screen.getByText('€9.25')).toBeInTheDocument();
      expect(screen.getByText('Current Session')).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText('Display Name'), { target: { value: 'Alex Pro' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Changes/i }));

    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith('Alex Pro', 'demo@eneba.local');
    });

    fireEvent.click(screen.getByRole('button', { name: /Revoke/i }));
    await waitFor(() => {
      expect(revokeSpy).toHaveBeenCalledWith('sess-other-222222');
    });
  });
});
