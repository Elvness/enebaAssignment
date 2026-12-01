import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, KeyRound, Mail } from 'lucide-react';
import { api } from '../api/client';

export const ForgotPasswordPage: React.FC = () => {
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [demoToken, setDemoToken] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setMessage(null);
    setDemoToken(null);

    try {
      const res = await api.forgotPassword(email.trim());
      setMessage(res.message);
      if (res.demo_reset_token) {
        setDemoToken(res.demo_reset_token);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to process request.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="container">
      <div className="auth-wrapper surface-card">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
          <KeyRound size={22} color="#fad318" />
          <h1 style={{ fontSize: '1.55rem' }}>Reset Password</h1>
        </div>
        <p className="muted" style={{ fontSize: '0.9rem', marginBottom: 20 }}>
          Enter your account email and we will generate a secure password reset token.
        </p>

        {error && <div className="form-error">{error}</div>}
        {message && (
          <div
            style={{
              background: 'rgba(35, 194, 153, 0.14)',
              border: '1px solid rgba(35, 194, 153, 0.4)',
              borderRadius: 6,
              padding: '12px 14px',
              marginBottom: 18,
              fontSize: '0.88rem',
            }}
          >
            <div style={{ color: 'var(--eneba-green)', fontWeight: 700 }}>{message}</div>
            {demoToken && (
              <div style={{ marginTop: 10 }}>
                <div className="muted" style={{ fontSize: '0.78rem', marginBottom: 4 }}>
                  Demo Reset Token (no SMTP required):
                </div>
                <code
                  style={{
                    display: 'block',
                    padding: '6px 8px',
                    background: '#120630',
                    borderRadius: 4,
                    color: '#fad318',
                    wordBreak: 'break-all',
                    marginBottom: 10,
                  }}
                >
                  {demoToken}
                </code>
                <Link
                  to={`/reset-password?email=${encodeURIComponent(email.trim())}&token=${encodeURIComponent(demoToken)}`}
                  className="btn btn-primary btn-sm"
                >
                  Continue to Reset Password <ArrowRight size={14} />
                </Link>
              </div>
            )}
          </div>
        )}

        <form onSubmit={handleSubmit}>
          <div className="form-field">
            <label className="filter-label" htmlFor="forgot-email">
              Account Email
            </label>
            <input
              id="forgot-email"
              type="email"
              className="input-field"
              placeholder="demo@eneba.local"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>

          <button type="submit" className="btn btn-primary btn-full" disabled={submitting}>
            <Mail size={16} /> {submitting ? 'Generating Token...' : 'Request Reset Token'}
          </button>
        </form>

        <p className="muted" style={{ textAlign: 'center', marginTop: 18, fontSize: '0.86rem' }}>
          Remembered your password?{' '}
          <Link to="/login" style={{ color: 'var(--eneba-yellow)', fontWeight: 700 }}>
            Back to Sign In
          </Link>
        </p>
      </div>
    </div>
  );
};
