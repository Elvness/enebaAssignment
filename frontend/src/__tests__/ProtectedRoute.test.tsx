import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { vi } from 'vitest';
import { api, setStoredToken } from '../api/client';
import { ProtectedRoute } from '../components/ProtectedRoute';
import { AuthProvider } from '../context/AuthContext';

describe('ProtectedRoute (authentication guard)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('redirects unauthenticated guests to /login', async () => {
    render(
      <MemoryRouter initialEntries={['/checkout']}>
        <AuthProvider>
          <Routes>
            <Route path="/login" element={<div>Login Screen</div>} />
            <Route
              path="/checkout"
              element={
                <ProtectedRoute>
                  <div>Secret Checkout</div>
                </ProtectedRoute>
              }
            />
          </Routes>
        </AuthProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Login Screen')).toBeInTheDocument();
    });
    expect(screen.queryByText('Secret Checkout')).not.toBeInTheDocument();
  });

  it('allows signed-in users into protected routes', async () => {
    setStoredToken('valid-test-token');
    vi.spyOn(api, 'me').mockResolvedValue({
      user: {
        id: 'u1',
        name: 'Alex Gamer',
        email: 'demo@eneba.local',
        status: 'active',
        created_at: '2026-12-01T00:00:00Z',
      },
    });

    render(
      <MemoryRouter initialEntries={['/checkout']}>
        <AuthProvider>
          <Routes>
            <Route path="/login" element={<div>Login Screen</div>} />
            <Route
              path="/checkout"
              element={
                <ProtectedRoute>
                  <div>Secret Checkout</div>
                </ProtectedRoute>
              }
            />
          </Routes>
        </AuthProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Secret Checkout')).toBeInTheDocument();
    });
  });
});
