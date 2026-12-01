import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CheckCircle2,
  KeyRound,
  Lock,
  Monitor,
  Package,
  Save,
  Shield,
  Store,
  Trash2,
  User as UserIcon,
} from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import type { ProfilePayload } from '../types';

export const ProfilePage: React.FC = () => {
  const { refreshUser } = useAuth();
  const { showToast } = useCart();

  const [profile, setProfile] = useState<ProfilePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Edit details form
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);

  // Change password form
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);

  const loadProfile = useCallback(async () => {
    setError(null);
    try {
      const data = await api.getProfile();
      setProfile(data);
      setName(data.user.name);
      setEmail(data.user.email);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load your profile.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    setError(null);
    try {
      const res = await api.updateProfile(name.trim(), email.trim());
      setProfile((prev) => (prev ? { ...prev, user: { ...prev.user, ...res.user } } : prev));
      await refreshUser();
      showToast('Profile details updated!');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update profile.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPassword(true);
    setError(null);
    try {
      const res = await api.changePassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      showToast(res.message);
      await loadProfile();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to change password.');
    } finally {
      setSavingPassword(false);
    }
  };

  const handleRevokeSession = async (sessionId: string) => {
    try {
      await api.revokeSession(sessionId);
      setProfile((prev) =>
        prev
          ? {
              ...prev,
              sessions: prev.sessions.filter((s) => s.id !== sessionId),
              stats: { ...prev.stats, active_sessions: Math.max(0, prev.stats.active_sessions - 1) },
            }
          : prev
      );
      showToast('Session revoked.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not revoke session.');
    }
  };

  if (loading) {
    return (
      <div className="container" style={{ paddingTop: 32 }}>
        <div className="skeleton-card" style={{ height: 280 }} />
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="container" style={{ paddingTop: 48 }}>
        <div className="empty-state">
          <h2>Unable to load profile</h2>
          <p className="muted">{error || 'Please try signing in again.'}</p>
        </div>
      </div>
    );
  }

  const { user, stats, seller, sessions } = profile;

  return (
    <div className="container" style={{ paddingTop: 28 }}>
      {/* Header Summary */}
      <div
        className="surface-card"
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 18,
          marginBottom: 22,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <div
            style={{
              width: 58,
              height: 58,
              borderRadius: 12,
              background: 'linear-gradient(135deg, #fad318, #e41b88)',
              color: '#1f0a4d',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '1.5rem',
              fontWeight: 800,
              flexShrink: 0,
            }}
          >
            {user.name.slice(0, 1).toUpperCase()}
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <h1 style={{ fontSize: '1.55rem' }}>{user.name}</h1>
              <span
                className="pill"
                style={{
                  background:
                    user.role === 'admin'
                      ? 'rgba(228, 27, 136, 0.25)'
                      : 'rgba(255, 255, 255, 0.12)',
                  color: user.role === 'admin' ? '#ff88c8' : '#fff',
                }}
              >
                {user.role || 'user'}
              </span>
              <span className="pill status-pill-completed">{user.status}</span>
            </div>
            <div className="muted" style={{ fontSize: '0.88rem', marginTop: 4 }}>
              {user.email} • Member since {new Date(user.created_at).toLocaleDateString()}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <Link to="/orders" className="btn btn-secondary btn-sm">
            <Package size={15} /> My Orders &amp; Keys
          </Link>
          <Link to="/seller" className="btn btn-secondary btn-sm">
            <Store size={15} /> {seller ? `Seller: ${seller.name}` : 'Become a Seller'}
          </Link>
          {user.role === 'admin' && (
            <Link to="/admin" className="btn btn-primary btn-sm">
              <Shield size={15} /> Admin Dashboard
            </Link>
          )}
        </div>
      </div>

      {error && <div className="form-error">{error}</div>}

      {/* Account Stats */}
      <div className="seller-stats-grid">
        <div className="surface-card stat-tile">
          <div className="meta-item-label">Completed Orders</div>
          <div className="stat-value">{stats.total_orders}</div>
        </div>
        <div className="surface-card stat-tile">
          <div className="meta-item-label">Total Spent</div>
          <div className="stat-value" style={{ color: 'var(--eneba-yellow)' }}>
            €{stats.total_spent.toFixed(2)}
          </div>
        </div>
        <div className="surface-card stat-tile">
          <div className="meta-item-label">Promo Savings</div>
          <div className="stat-value" style={{ color: 'var(--eneba-green)' }}>
            €{stats.total_saved.toFixed(2)}
          </div>
        </div>
        <div className="surface-card stat-tile">
          <div className="meta-item-label">Delivered Keys</div>
          <div className="stat-value" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <KeyRound size={22} color="#e41b88" /> {stats.delivered_keys}
          </div>
        </div>
      </div>

      {/* Personal Details + Change Password */}
      <div className="seller-main-grid">
        <form className="surface-card" onSubmit={handleSaveProfile}>
          <h2 style={{ fontSize: '1.15rem', display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
            <UserIcon size={18} color="#fad318" /> Personal Information
          </h2>

          <div className="form-field">
            <label className="filter-label" htmlFor="profile-name">
              Display Name
            </label>
            <input
              id="profile-name"
              type="text"
              className="input-field"
              value={name}
              onChange={(e) => setName(e.target.value)}
              minLength={2}
              maxLength={100}
              required
            />
          </div>

          <div className="form-field">
            <label className="filter-label" htmlFor="profile-email">
              Email Address
            </label>
            <input
              id="profile-email"
              type="email"
              className="input-field"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>

          <div className="muted" style={{ fontSize: '0.8rem', marginBottom: 16 }}>
            Account ID: <code>{user.id}</code>
          </div>

          <button type="submit" className="btn btn-primary btn-full" disabled={savingProfile}>
            <Save size={16} /> {savingProfile ? 'Saving...' : 'Save Changes'}
          </button>
        </form>

        <form className="surface-card" onSubmit={handleChangePassword}>
          <h2 style={{ fontSize: '1.15rem', display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
            <Lock size={18} color="#fad318" /> Change Password
          </h2>

          <div className="form-field">
            <label className="filter-label" htmlFor="current-pass">
              Current Password
            </label>
            <input
              id="current-pass"
              type="password"
              className="input-field"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              required
            />
          </div>

          <div className="form-field">
            <label className="filter-label" htmlFor="new-pass">
              New Password (min 6 characters)
            </label>
            <input
              id="new-pass"
              type="password"
              className="input-field"
              minLength={6}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              required
            />
          </div>

          <button type="submit" className="btn btn-secondary btn-full" disabled={savingPassword}>
            <Lock size={16} /> {savingPassword ? 'Updating...' : 'Update Password'}
          </button>
        </form>
      </div>

      {/* Active Sessions */}
      <div className="surface-card" style={{ marginTop: 24 }}>
        <h2 style={{ fontSize: '1.15rem', display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
          <Monitor size={18} color="#23c299" /> Active Sessions ({sessions.length})
        </h2>

        {sessions.length === 0 ? (
          <p className="muted">No active sessions found.</p>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="seller-table">
              <thead>
                <tr>
                  <th>Session ID</th>
                  <th>Signed In</th>
                  <th>Expires</th>
                  <th>Status</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {sessions.map((s) => (
                  <tr key={s.id}>
                    <td>
                      <code>{s.id.slice(0, 12)}...</code>
                    </td>
                    <td>{new Date(s.created_at).toLocaleString()}</td>
                    <td>{new Date(s.expires_at).toLocaleString()}</td>
                    <td>
                      {s.is_current ? (
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: 'var(--eneba-green)' }}>
                          <CheckCircle2 size={14} /> Current Session
                        </span>
                      ) : (
                        <span className="muted">Active</span>
                      )}
                    </td>
                    <td>
                      {!s.is_current ? (
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          onClick={() => handleRevokeSession(s.id)}
                        >
                          <Trash2 size={13} /> Revoke
                        </button>
                      ) : (
                        <span className="muted" style={{ fontSize: '0.78rem' }}>
                          This device
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
