import React, { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { LogIn, Sparkles } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export const LoginPage: React.FC = () => {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const redirect = searchParams.get('redirect') || '/';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await login(email, password);
      navigate(redirect, { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign in failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const fillDemo = () => {
    setEmail('demo@eneba.local');
    setPassword('Demo1234!');
  };

  const fillAdmin = () => {
    setEmail('admin@eneba.local');
    setPassword('Admin1234!');
  };

  return (
    <div className="container">
      <div className="auth-wrapper surface-card">
        <h1 style={{ fontSize: '1.6rem', marginBottom: 6 }}>Sign in to Eneba</h1>
        <p className="muted" style={{ fontSize: '0.9rem', marginBottom: 20 }}>
          Access checkout, saved cart, and your digital key library.
        </p>

        {error && <div className="form-error">{error}</div>}

        <form onSubmit={handleSubmit}>
          <div className="form-field">
            <label className="filter-label" htmlFor="login-email">
              Email
            </label>
            <input
              id="login-email"
              type="email"
              className="input-field"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              required
            />
          </div>

          <div className="form-field">
            <label className="filter-label" htmlFor="login-password">
              Password
            </label>
            <input
              id="login-password"
              type="password"
              className="input-field"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              required
            />
          </div>

          <button type="submit" className="btn btn-primary btn-full" disabled={submitting}>
            <LogIn size={17} /> {submitting ? 'Signing in...' : 'Sign In'}
          </button>

          <div style={{ textAlign: 'right', marginTop: 10 }}>
            <Link
              to="/forgot-password"
              style={{ color: 'var(--eneba-text-muted)', fontSize: '0.82rem' }}
            >
              Forgot your password?
            </Link>
          </div>
        </form>

        <button
          type="button"
          className="btn btn-secondary btn-full"
          style={{ marginTop: 12 }}
          onClick={fillDemo}
        >
          <Sparkles size={16} color="#fad318" /> Fill Demo Account (demo@eneba.local)
        </button>

        <button
          type="button"
          className="btn btn-secondary btn-full"
          style={{ marginTop: 8 }}
          onClick={fillAdmin}
        >
          <Sparkles size={16} color="#e41b88" /> Fill Admin Account (admin@eneba.local)
        </button>

        <p className="muted" style={{ textAlign: 'center', marginTop: 20, fontSize: '0.88rem' }}>
          New to Eneba?{' '}
          <Link
            to={`/register${redirect !== '/' ? `?redirect=${encodeURIComponent(redirect)}` : ''}`}
            style={{ color: 'var(--eneba-yellow)', fontWeight: 700 }}
          >
            Create an account
          </Link>
        </p>
      </div>
    </div>
  );
};
