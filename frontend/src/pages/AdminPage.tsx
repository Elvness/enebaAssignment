import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  LayoutGrid,
  Package,
  PlusCircle,
  Shield,
  ShieldAlert,
  Tag,
  Users,
  ShoppingBag,
  ToggleLeft,
  ToggleRight,
} from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import type {
  AdminHomepageSection,
  AdminOverview,
  AdminProduct,
  AdminUser,
  DiscountCode,
  FiltersMeta,
} from '../types';

type AdminTab = 'discounts' | 'products' | 'homepage' | 'orders' | 'users';

export const AdminPage: React.FC = () => {
  const { user } = useAuth();
  const { showToast } = useCart();

  const [tab, setTab] = useState<AdminTab>('discounts');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [discounts, setDiscounts] = useState<DiscountCode[]>([]);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [products, setProducts] = useState<AdminProduct[]>([]);
  const [sections, setSections] = useState<AdminHomepageSection[]>([]);
  const [filtersMeta, setFiltersMeta] = useState<FiltersMeta | null>(null);

  // Create discount form
  const [code, setCode] = useState('');
  const [description, setDescription] = useState('');
  const [discountType, setDiscountType] = useState<'percentage' | 'fixed'>('percentage');
  const [discountValue, setDiscountValue] = useState('15');
  const [minOrder, setMinOrder] = useState('0');
  const [maxUses, setMaxUses] = useState('');
  const [creating, setCreating] = useState(false);

  // Create product form
  const [prodName, setProdName] = useState('');
  const [prodSlug, setProdSlug] = useState('');
  const [prodCategoryId, setProdCategoryId] = useState('');
  const [prodType, setProdType] = useState('game_key');
  const [prodDev, setProdDev] = useState('');
  const [prodPub, setProdPub] = useState('');
  const [prodThumb, setProdThumb] = useState('');
  const [prodDesc, setProdDesc] = useState('');
  const [creatingProd, setCreatingProd] = useState(false);

  // Create homepage section form
  const [secTitle, setSecTitle] = useState('');
  const [secType, setSecType] = useState('product_grid');
  const [secPos, setSecPos] = useState('6');
  const [secSubtitle, setSecSubtitle] = useState('');
  const [creatingSec, setCreatingSec] = useState(false);

  const loadAll = useCallback(async () => {
    if (user?.role !== 'admin') {
      setLoading(false);
      return;
    }
    setError(null);
    try {
      const [ov, disc, usr, prods, secs, meta] = await Promise.all([
        api.getAdminOverview(),
        api.getAdminDiscounts(),
        api.getAdminUsers(),
        api.getAdminProducts().catch(() => ({ products: [] })),
        api.getAdminHomepageSections().catch(() => ({ sections: [] })),
        api.getFilters().catch(() => null),
      ]);
      setOverview(ov);
      setDiscounts(disc.discounts);
      setUsers(usr.users);
      setProducts(prods.products);
      setSections(secs.sections);
      setFiltersMeta(meta);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load admin dashboard.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  if (user?.role !== 'admin') {
    return (
      <div className="container" style={{ paddingTop: 48 }}>
        <div className="empty-state">
          <ShieldAlert size={42} color="#ff5c7c" style={{ marginBottom: 12 }} />
          <h2>Administrator Access Required</h2>
          <p className="muted">
            Your current account does not have admin privileges. Sign in with{' '}
            <code>admin@eneba.local</code> to access the Admin Dashboard.
          </p>
        </div>
      </div>
    );
  }

  const handleCreateDiscount = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setError(null);
    try {
      const res = await api.createAdminDiscount({
        code: code.trim().toUpperCase(),
        description: description.trim() || undefined,
        discount_type: discountType,
        discount_value: Number(discountValue),
        min_order_amount: Number(minOrder) || 0,
        max_uses: maxUses.trim() ? Number(maxUses) : null,
      });
      setDiscounts((prev) => [res.discount, ...prev]);
      setCode('');
      setDescription('');
      setMaxUses('');
      showToast(`Created discount code ${res.discount.code}`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create discount code.');
    } finally {
      setCreating(false);
    }
  };

  const handleToggleDiscount = async (id: string) => {
    try {
      const res = await api.toggleAdminDiscount(id);
      setDiscounts((prev) => prev.map((d) => (d.id === id ? res.discount : d)));
      showToast(
        `${res.discount.code} is now ${res.discount.is_active ? 'ACTIVE' : 'INACTIVE'}`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to toggle discount.');
    }
  };

  const handleToggleUserStatus = async (u: AdminUser) => {
    const nextStatus = u.status === 'active' ? 'suspended' : 'active';
    try {
      await api.updateAdminUser(u.id, { status: nextStatus });
      setUsers((prev) =>
        prev.map((row) => (row.id === u.id ? { ...row, status: nextStatus } : row))
      );
      showToast(`User ${u.email} marked ${nextStatus}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update user status.');
    }
  };

  const handleCreateProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingProd(true);
    setError(null);
    try {
      const res = await api.createAdminProduct({
        name: prodName.trim(),
        slug: prodSlug.trim() || undefined,
        category_id: prodCategoryId || undefined,
        product_type: prodType,
        developer: prodDev.trim() || undefined,
        publisher: prodPub.trim() || undefined,
        thumbnail_url: prodThumb.trim() || undefined,
        description: prodDesc.trim() || undefined,
      });
      setProducts((prev) => [res.product, ...prev]);
      setProdName('');
      setProdSlug('');
      setProdDev('');
      setProdPub('');
      setProdThumb('');
      setProdDesc('');
      showToast(`Created product "${res.product.name}"`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create product.');
    } finally {
      setCreatingProd(false);
    }
  };

  const handleToggleProduct = async (id: string) => {
    try {
      const res = await api.toggleAdminProduct(id);
      setProducts((prev) =>
        prev.map((p) => (p.id === id ? { ...p, is_active: res.product.is_active } : p))
      );
      showToast(`Product is now ${res.product.is_active ? 'ACTIVE' : 'HIDDEN'}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to toggle product.');
    }
  };

  const handleCreateSection = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingSec(true);
    setError(null);
    try {
      const res = await api.createAdminHomepageSection({
        title: secTitle.trim(),
        section_type: secType,
        position: Number(secPos) || 10,
        subtitle: secSubtitle.trim() || undefined,
      });
      setSections((prev) => [...prev, res.section]);
      setSecTitle('');
      setSecSubtitle('');
      showToast(`Created homepage section "${res.section.title}"`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create homepage section.');
    } finally {
      setCreatingSec(false);
    }
  };

  const handleToggleSection = async (id: string) => {
    try {
      const res = await api.toggleAdminHomepageSection(id);
      setSections((prev) =>
        prev.map((s) => (s.id === id ? { ...s, is_active: res.section.is_active } : s))
      );
      showToast(`Homepage block is now ${res.section.is_active ? 'VISIBLE' : 'HIDDEN'}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to toggle homepage section.');
    }
  };

  if (loading) {
    return (
      <div className="container" style={{ paddingTop: 32 }}>
        <div className="skeleton-card" style={{ height: 280 }} />
      </div>
    );
  }

  const kpis = overview?.kpis;

  return (
    <div className="container" style={{ paddingTop: 28 }}>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 12,
          marginBottom: 22,
        }}
      >
        <div>
          <h1 style={{ fontSize: '1.65rem', display: 'flex', alignItems: 'center', gap: 10 }}>
            <Shield size={24} color="#e41b88" /> Admin Dashboard
          </h1>
          <p className="muted" style={{ margin: '4px 0 0', fontSize: '0.9rem' }}>
            Platform analytics, discount code management, user moderation &amp; order oversight
          </p>
        </div>

        {overview?.circuit_breaker && (
          <span
            className="pill"
            style={{
              background:
                overview.circuit_breaker.state === 'OPEN'
                  ? 'rgba(255, 92, 124, 0.2)'
                  : 'rgba(35, 194, 153, 0.2)',
              color:
                overview.circuit_breaker.state === 'OPEN'
                  ? 'var(--eneba-danger)'
                  : 'var(--eneba-green)',
              padding: '6px 12px',
              fontSize: '0.78rem',
            }}
          >
            Validator Circuit: {overview.circuit_breaker.state}
          </span>
        )}
      </div>

      {error && <div className="form-error">{error}</div>}

      {/* KPI Cards */}
      {kpis && (
        <div className="seller-stats-grid">
          <div className="surface-card stat-tile">
            <div className="meta-item-label">Total Revenue</div>
            <div className="stat-value" style={{ color: 'var(--eneba-yellow)' }}>
              €{kpis.total_revenue.toFixed(2)}
            </div>
            <div className="muted" style={{ fontSize: '0.76rem', marginTop: 4 }}>
              Discounts saved: €{kpis.total_discount.toFixed(2)}
            </div>
          </div>
          <div className="surface-card stat-tile">
            <div className="meta-item-label">Completed Orders</div>
            <div className="stat-value">{kpis.total_orders.toLocaleString()}</div>
            <div className="muted" style={{ fontSize: '0.76rem', marginTop: 4 }}>
              Keys sold: {kpis.sold_keys.toLocaleString()}
            </div>
          </div>
          <div className="surface-card stat-tile">
            <div className="meta-item-label">Users &amp; Sellers</div>
            <div className="stat-value">{kpis.total_users.toLocaleString()}</div>
            <div className="muted" style={{ fontSize: '0.76rem', marginTop: 4 }}>
              Active sellers: {kpis.total_sellers}
            </div>
          </div>
          <div className="surface-card stat-tile">
            <div className="meta-item-label">Vault &amp; Promos</div>
            <div className="stat-value" style={{ color: 'var(--eneba-green)' }}>
              {kpis.available_keys.toLocaleString()}
            </div>
            <div className="muted" style={{ fontSize: '0.76rem', marginTop: 4 }}>
              Active discount codes: {kpis.active_discounts}
            </div>
          </div>
        </div>
      )}

      {/* Navigation Tabs */}
      <div style={{ display: 'flex', gap: 10, marginBottom: 20, flexWrap: 'wrap' }}>
        <button
          type="button"
          className={`btn btn-sm ${tab === 'discounts' ? 'btn-primary' : 'btn-secondary'}`}
          onClick={() => setTab('discounts')}
        >
          <Tag size={15} /> Discount Codes ({discounts.length})
        </button>
        <button
          type="button"
          className={`btn btn-sm ${tab === 'products' ? 'btn-primary' : 'btn-secondary'}`}
          onClick={() => setTab('products')}
        >
          <Package size={15} /> Products ({products.length})
        </button>
        <button
          type="button"
          className={`btn btn-sm ${tab === 'homepage' ? 'btn-primary' : 'btn-secondary'}`}
          onClick={() => setTab('homepage')}
        >
          <LayoutGrid size={15} /> Homepage CMS ({sections.length})
        </button>
        <button
          type="button"
          className={`btn btn-sm ${tab === 'orders' ? 'btn-primary' : 'btn-secondary'}`}
          onClick={() => setTab('orders')}
        >
          <ShoppingBag size={15} /> Recent Orders ({overview?.recent_orders.length ?? 0})
        </button>
        <button
          type="button"
          className={`btn btn-sm ${tab === 'users' ? 'btn-primary' : 'btn-secondary'}`}
          onClick={() => setTab('users')}
        >
          <Users size={15} /> Users ({users.length})
        </button>
      </div>

      {/* Tab 1: Discount Codes */}
      {tab === 'discounts' && (
        <div className="seller-main-grid">
          <form className="surface-card" onSubmit={handleCreateDiscount}>
            <h2 style={{ fontSize: '1.15rem', display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
              <PlusCircle size={18} color="#fad318" /> Create Discount Code
            </h2>

            <div className="form-field">
              <label className="filter-label" htmlFor="disc-code">
                Promo Code
              </label>
              <input
                id="disc-code"
                type="text"
                className="input-field"
                placeholder="e.g. SUMMER20"
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                required
              />
            </div>

            <div className="form-grid-2">
              <div className="form-field">
                <label className="filter-label" htmlFor="disc-type">
                  Type
                </label>
                <select
                  id="disc-type"
                  className="select-field"
                  value={discountType}
                  onChange={(e) => setDiscountType(e.target.value as 'percentage' | 'fixed')}
                >
                  <option value="percentage">Percentage (%)</option>
                  <option value="fixed">Fixed Amount (€)</option>
                </select>
              </div>
              <div className="form-field">
                <label className="filter-label" htmlFor="disc-value">
                  Value ({discountType === 'percentage' ? '%' : '€'})
                </label>
                <input
                  id="disc-value"
                  type="number"
                  step="0.01"
                  min="0.01"
                  max={discountType === 'percentage' ? '100' : undefined}
                  className="input-field"
                  value={discountValue}
                  onChange={(e) => setDiscountValue(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="form-grid-2">
              <div className="form-field">
                <label className="filter-label" htmlFor="disc-min">
                  Min Order (€)
                </label>
                <input
                  id="disc-min"
                  type="number"
                  step="0.01"
                  min="0"
                  className="input-field"
                  value={minOrder}
                  onChange={(e) => setMinOrder(e.target.value)}
                />
              </div>
              <div className="form-field">
                <label className="filter-label" htmlFor="disc-max">
                  Max Uses (optional)
                </label>
                <input
                  id="disc-max"
                  type="number"
                  min="1"
                  className="input-field"
                  placeholder="Unlimited"
                  value={maxUses}
                  onChange={(e) => setMaxUses(e.target.value)}
                />
              </div>
            </div>

            <div className="form-field">
              <label className="filter-label" htmlFor="disc-desc">
                Description
              </label>
              <input
                id="disc-desc"
                type="text"
                className="input-field"
                placeholder="Holiday promotion"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>

            <button type="submit" className="btn btn-primary btn-full" disabled={creating}>
              {creating ? 'Creating...' : 'Create Discount Code'}
            </button>
          </form>

          <div className="surface-card">
            <h2 style={{ fontSize: '1.15rem', marginBottom: 14 }}>All Promo Codes</h2>
            <div style={{ overflowX: 'auto' }}>
              <table className="seller-table">
                <thead>
                  <tr>
                    <th>Code</th>
                    <th>Discount</th>
                    <th>Min Order</th>
                    <th>Usage</th>
                    <th>Status</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {discounts.map((d) => (
                    <tr key={d.id}>
                      <td>
                        <strong style={{ color: 'var(--eneba-yellow)' }}>{d.code}</strong>
                        {d.description && (
                          <div className="muted" style={{ fontSize: '0.75rem' }}>
                            {d.description}
                          </div>
                        )}
                      </td>
                      <td>
                        {d.discount_type === 'percentage'
                          ? `${d.discount_value}%`
                          : `€${d.discount_value.toFixed(2)}`}
                      </td>
                      <td>€{d.min_order_amount.toFixed(2)}</td>
                      <td>
                        {d.used_count} / {d.max_uses ?? '∞'}
                      </td>
                      <td>
                        <span
                          className={`pill ${d.is_active ? 'status-pill-completed' : 'status-pill-failed'}`}
                        >
                          {d.is_active ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      <td>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => handleToggleDiscount(d.id)}
                        >
                          {d.is_active ? <ToggleRight size={15} /> : <ToggleLeft size={15} />}
                          {d.is_active ? 'Disable' : 'Enable'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: Catalog Products */}
      {tab === 'products' && (
        <div className="seller-main-grid">
          <form className="surface-card" onSubmit={handleCreateProduct}>
            <h2 style={{ fontSize: '1.15rem', display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
              <PlusCircle size={18} color="#fad318" /> Add New Catalog Product
            </h2>
            <div className="form-field">
              <label className="filter-label" htmlFor="prod-name">Product Name</label>
              <input
                id="prod-name"
                type="text"
                className="input-field"
                placeholder="e.g. Hades II (PC) Steam Key"
                value={prodName}
                onChange={(e) => setProdName(e.target.value)}
                required
              />
            </div>
            <div className="form-grid-2">
              <div className="form-field">
                <label className="filter-label" htmlFor="prod-slug">Slug (optional)</label>
                <input
                  id="prod-slug"
                  type="text"
                  className="input-field"
                  placeholder="hades-2-steam"
                  value={prodSlug}
                  onChange={(e) => setProdSlug(e.target.value)}
                />
              </div>
              <div className="form-field">
                <label className="filter-label" htmlFor="prod-type">Type</label>
                <select
                  id="prod-type"
                  className="select-field"
                  value={prodType}
                  onChange={(e) => setProdType(e.target.value)}
                >
                  <option value="game_key">Game Key</option>
                  <option value="gift_card">Gift Card</option>
                  <option value="subscription">Subscription</option>
                </select>
              </div>
            </div>
            <div className="form-field">
              <label className="filter-label" htmlFor="prod-cat">Category</label>
              <select
                id="prod-cat"
                className="select-field"
                value={prodCategoryId}
                onChange={(e) => setProdCategoryId(e.target.value)}
              >
                <option value="">Uncategorized</option>
                {filtersMeta?.categories.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>
            <div className="form-grid-2">
              <div className="form-field">
                <label className="filter-label" htmlFor="prod-dev">Developer</label>
                <input id="prod-dev" type="text" className="input-field" value={prodDev} onChange={(e) => setProdDev(e.target.value)} />
              </div>
              <div className="form-field">
                <label className="filter-label" htmlFor="prod-pub">Publisher</label>
                <input id="prod-pub" type="text" className="input-field" value={prodPub} onChange={(e) => setProdPub(e.target.value)} />
              </div>
            </div>
            <div className="form-field">
              <label className="filter-label" htmlFor="prod-thumb">Cover Image URL</label>
              <input id="prod-thumb" type="url" className="input-field" placeholder="https://..." value={prodThumb} onChange={(e) => setProdThumb(e.target.value)} />
            </div>
            <div className="form-field">
              <label className="filter-label" htmlFor="prod-desc">Description</label>
              <input id="prod-desc" type="text" className="input-field" value={prodDesc} onChange={(e) => setProdDesc(e.target.value)} />
            </div>
            <button type="submit" className="btn btn-primary btn-full" disabled={creatingProd}>
              {creatingProd ? 'Creating...' : 'Create Product'}
            </button>
          </form>

          <div className="surface-card">
            <h2 style={{ fontSize: '1.15rem', marginBottom: 14 }}>Catalog Products ({products.length})</h2>
            <div style={{ overflowX: 'auto' }}>
              <table className="seller-table">
                <thead>
                  <tr>
                    <th>Product</th>
                    <th>Offers</th>
                    <th>Keys</th>
                    <th>Status</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {products.map((p) => (
                    <tr key={p.id}>
                      <td>
                        <div style={{ fontWeight: 600 }}>{p.name}</div>
                        <div className="muted" style={{ fontSize: '0.75rem' }}>{p.slug}</div>
                      </td>
                      <td>{p.offer_count}</td>
                      <td>{p.available_keys}</td>
                      <td>
                        <span className={`pill ${p.is_active ? 'status-pill-completed' : 'status-pill-failed'}`}>
                          {p.is_active ? 'Active' : 'Hidden'}
                        </span>
                      </td>
                      <td>
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => handleToggleProduct(p.id)}>
                          {p.is_active ? 'Hide' : 'Show'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Tab 3: Homepage CMS */}
      {tab === 'homepage' && (
        <div className="seller-main-grid">
          <form className="surface-card" onSubmit={handleCreateSection}>
            <h2 style={{ fontSize: '1.15rem', display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
              <PlusCircle size={18} color="#fad318" /> Create Homepage Block
            </h2>
            <div className="form-field">
              <label className="filter-label" htmlFor="sec-title">Block Title</label>
              <input
                id="sec-title"
                type="text"
                className="input-field"
                placeholder="e.g. Weekend Flash Deals"
                value={secTitle}
                onChange={(e) => setSecTitle(e.target.value)}
                required
              />
            </div>
            <div className="form-grid-2">
              <div className="form-field">
                <label className="filter-label" htmlFor="sec-type">Block Type</label>
                <select id="sec-type" className="select-field" value={secType} onChange={(e) => setSecType(e.target.value)}>
                  <option value="product_grid">Product Grid</option>
                  <option value="deals_grid">Deals Grid</option>
                  <option value="hero_banner">Hero Banner</option>
                  <option value="category_strip">Category Strip</option>
                </select>
              </div>
              <div className="form-field">
                <label className="filter-label" htmlFor="sec-pos">Position</label>
                <input id="sec-pos" type="number" className="input-field" value={secPos} onChange={(e) => setSecPos(e.target.value)} />
              </div>
            </div>
            <div className="form-field">
              <label className="filter-label" htmlFor="sec-sub">Subtitle</label>
              <input id="sec-sub" type="text" className="input-field" placeholder="Curated deals updated live" value={secSubtitle} onChange={(e) => setSecSubtitle(e.target.value)} />
            </div>
            <button type="submit" className="btn btn-primary btn-full" disabled={creatingSec}>
              {creatingSec ? 'Creating...' : 'Create Homepage Block'}
            </button>
          </form>

          <div className="surface-card">
            <h2 style={{ fontSize: '1.15rem', marginBottom: 14 }}>Homepage Sections ({sections.length})</h2>
            <div style={{ overflowX: 'auto' }}>
              <table className="seller-table">
                <thead>
                  <tr>
                    <th>Pos</th>
                    <th>Title</th>
                    <th>Type</th>
                    <th>Items</th>
                    <th>Status</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {sections.map((s) => (
                    <tr key={s.id}>
                      <td>#{s.position}</td>
                      <td style={{ fontWeight: 600 }}>{s.title}</td>
                      <td><span className="pill pill-platform">{s.section_type}</span></td>
                      <td>{s.item_count}</td>
                      <td>
                        <span className={`pill ${s.is_active ? 'status-pill-completed' : 'status-pill-failed'}`}>
                          {s.is_active ? 'Visible' : 'Hidden'}
                        </span>
                      </td>
                      <td>
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => handleToggleSection(s.id)}>
                          {s.is_active ? 'Hide' : 'Show'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Tab 4: Recent Orders */}
      {tab === 'orders' && (
        <div className="surface-card">
          <h2 style={{ fontSize: '1.15rem', marginBottom: 14 }}>Recent Marketplace Orders</h2>
          {!overview || overview.recent_orders.length === 0 ? (
            <p className="muted">No orders placed yet.</p>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table className="seller-table">
                <thead>
                  <tr>
                    <th>Order #</th>
                    <th>Buyer</th>
                    <th>Items</th>
                    <th>Discount</th>
                    <th>Total</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {overview.recent_orders.map((ord) => (
                    <tr key={ord.id}>
                      <td style={{ fontWeight: 700 }}>{ord.order_number}</td>
                      <td>
                        <div>{ord.buyer_name}</div>
                        <div className="muted" style={{ fontSize: '0.75rem' }}>
                          {ord.buyer_email}
                        </div>
                      </td>
                      <td>{ord.item_count}</td>
                      <td>
                        {ord.discount_code ? (
                          <span style={{ color: 'var(--eneba-green)' }}>
                            {ord.discount_code} (-€{ord.discount_amount.toFixed(2)})
                          </span>
                        ) : (
                          <span className="muted">—</span>
                        )}
                      </td>
                      <td style={{ fontWeight: 700 }}>€{ord.total.toFixed(2)}</td>
                      <td>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: 'var(--eneba-green)' }}>
                          <CheckCircle2 size={14} /> {ord.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Tab 3: Users */}
      {tab === 'users' && (
        <div className="surface-card">
          <h2 style={{ fontSize: '1.15rem', marginBottom: 14 }}>Registered Users</h2>
          <div style={{ overflowX: 'auto' }}>
            <table className="seller-table">
              <thead>
                <tr>
                  <th>User</th>
                  <th>Role</th>
                  <th>Seller Store</th>
                  <th>Orders</th>
                  <th>Status</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u.id}>
                    <td>
                      <div style={{ fontWeight: 600 }}>{u.name}</div>
                      <div className="muted" style={{ fontSize: '0.76rem' }}>
                        {u.email}
                      </div>
                    </td>
                    <td>
                      <span
                        className="pill"
                        style={{
                          background:
                            u.role === 'admin'
                              ? 'rgba(228, 27, 136, 0.25)'
                              : 'rgba(255, 255, 255, 0.1)',
                          color: u.role === 'admin' ? '#ff88c8' : '#fff',
                        }}
                      >
                        {u.role}
                      </span>
                    </td>
                    <td>{u.seller_name || <span className="muted">—</span>}</td>
                    <td>{u.order_count}</td>
                    <td>
                      <span
                        className={`pill ${u.status === 'active' ? 'status-pill-completed' : 'status-pill-failed'}`}
                      >
                        {u.status}
                      </span>
                    </td>
                    <td>
                      {u.id !== user.id ? (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => handleToggleUserStatus(u)}
                        >
                          {u.status === 'active' ? 'Suspend' : 'Activate'}
                        </button>
                      ) : (
                        <span className="muted" style={{ fontSize: '0.78rem' }}>
                          Current Admin
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
