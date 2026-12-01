import React from 'react';
import { Link } from 'react-router-dom';
import { ShieldCheck, Zap, KeyRound } from 'lucide-react';

export const Footer: React.FC = () => {
  return (
    <footer className="site-footer">
      <div className="container footer-grid">
        <div>
          <div className="brand-logo" style={{ fontSize: '1.2rem', marginBottom: '6px' }}>
            <span className="brand-mark" style={{ width: 26, height: 26, fontSize: '0.85rem' }}>
              E
            </span>
            <span>eneba</span>
          </div>
          <div>Digital Gaming Marketplace • Eneba Intern Assignment 2027</div>
        </div>

        <div style={{ display: 'flex', gap: '20px', flexWrap: 'wrap' }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <Zap size={16} color="#fad318" /> Instant Digital Delivery
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <ShieldCheck size={16} color="#23c299" /> Verified Sellers
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <KeyRound size={16} color="#e41b88" /> Encrypted Key Vault
          </span>
        </div>

        <div style={{ display: 'flex', gap: '16px' }}>
          <Link to="/store">Store</Link>
          <Link to="/cart">Cart</Link>
          <Link to="/orders">My Keys</Link>
        </div>
      </div>
    </footer>
  );
};
