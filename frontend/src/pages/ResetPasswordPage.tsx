import React, { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { CheckCircle2, Lock } from 'lucide-react';
import { api } from '../api/client';

export const ResetPasswordPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const [email, setEmail] = useState(searchParams.get('email') || '');
  const [token, setToken] = useState(searchParams.get('token') || '');
  const [newPassword, setNewPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await api.resetPassword(email.trim(), token.trim(), newPassword);
      setDone(true);
      window.setTimeout(() => navigate('/login'), 1800);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Password reset failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="container">
      <div className="auth-wrapper surface-card">
        <h1 style={{ fontSize: '1.55rem', marginBottom: 6 }}>Set New Password</h1>
        <p className="muted" style={{ fontSize: '0.9rem', marginBottom: 20 }}>
          Enter your reset token and choose a new password. All older sessions will be signed out.
        </p>

        {error && <div className="form-error">{error}</div>}

        {done ? (
          <div
            style={{
              background: 'rgba(35, 194, 153, 0.14)',
              border: '1px solid rgba(35, 194, 153, 0.4)',
              borderRadius: 6,
              padding: 16,
              color: 'var(--eneba-green)',
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              fontWeight: 700,
            }}
          >
            <CheckCircle2 size={20} /> Password updated! Redirecting to sign in...
          </div>
        ) : (
          <form onSubmit={handleSubmit}>
            <div className="form-field">
              <label className="filter-label" htmlFor="reset-email">
                Account Email
              </label>
              <input
                id="reset-email"
                type="email"
                className="input-field"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>

            <div className="form-field">
              <label className="filter-label" htmlFor="reset-token">
                Reset Token
              </label>
              <input
                id="reset-token"
                type="text"
                className="input-field"
                value={token}
                onChange={(e) => setToken(e.target.value)}
                required
              />
            </div>

            <div className="form-field">
              <label className="filter-label" htmlFor="reset-password">
                New Password (min 6 characters)
              </label>
              <input
                id="reset-password"
                type="password"
                className="input-field"
                minLength={6}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                required
              />
            </div>

            <button type="submit" className="btn btn-primary btn-full" disabled={submitting}>
              <Lock size={16} /> {submitting ? 'Updating Password...' : 'Update Password'}
            </button>
          </form>
        )}

        <p className="muted" style={{ textAlign: 'center', marginTop: 18, fontSize: '0.86rem' }}>
          <Link to="/login" style={{ color: 'var(--eneba-yellow)', fontWeight: 700 }}>
            Back to Sign In
          </Link>
        </p>
      </div>
    </div>
  );
};
