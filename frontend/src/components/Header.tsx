import React from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { LogOut, Package, Shield, ShoppingCart, Store, UploadCloud, User } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { SearchBar } from './SearchBar';

export const Header: React.FC = () => {
  const { user, logout } = useAuth();
  const { cart } = useCart();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate('/');
  };

  return (
    <header className="site-header">
      <div className="container">
        <div className="header-top">
          <Link to="/" className="brand-logo" aria-label="Eneba Home">
            <span className="brand-mark">E</span>
            <span>eneba</span>
          </Link>

          <SearchBar />

          <div className="header-actions">
            <Link to="/store" className="nav-link-btn">
              <Store size={18} />
              <span>Store</span>
            </Link>

            <Link to="/seller" className="nav-link-btn">
              <UploadCloud size={18} color="#fad318" />
              <span>Sell</span>
            </Link>

            <Link to="/cart" className="nav-link-btn cart-btn" aria-label="Shopping cart">
              <ShoppingCart size={20} />
              {cart.count > 0 && <span className="cart-badge">{cart.count}</span>}
            </Link>

            {user ? (
              <>
                {user.role === 'admin' && (
                  <Link to="/admin" className="nav-link-btn">
                    <Shield size={18} color="#e41b88" />
                    <span>Admin</span>
                  </Link>
                )}
                <Link to="/orders" className="nav-link-btn">
                  <Package size={18} />
                  <span>Orders</span>
                </Link>
                <Link to="/profile" className="nav-link-btn" title={`Profile (${user.email})`}>
                  <User size={18} />
                  <span>{user.name.split(' ')[0]}</span>
                </Link>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="nav-link-btn"
                  title="Sign out"
                  aria-label="Sign out"
                >
                  <LogOut size={18} />
                </button>
              </>
            ) : (
              <Link to="/login" className="nav-link-btn">
                <User size={18} />
                <span>Log in | Register</span>
              </Link>
            )}
          </div>
        </div>
      </div>

      <nav className="subnav" aria-label="Marketplace categories">
        <div className="container subnav-inner">
          <NavLink to="/store" end>
            All Games
          </NavLink>
          <Link to="/store?category=rpg">RPG</Link>
          <Link to="/store?category=action-adventure">Action &amp; Adventure</Link>
          <Link to="/store?category=indie">Indie</Link>
          <Link to="/store?category=sports-racing">Sports</Link>
          <Link to="/store?category=gift-cards">Gift Cards &amp; Subscriptions</Link>
          <Link to="/store?max_price=20&sort=price_asc">Deals Under €20</Link>
        </div>
      </nav>
    </header>
  );
};
