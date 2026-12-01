import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { RotateCcw, SlidersHorizontal } from 'lucide-react';
import { api } from '../api/client';
import { ProductCard } from '../components/ProductCard';
import type { FiltersMeta, PaginatedProducts } from '../types';

export const StorePage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const [filtersMeta, setFiltersMeta] = useState<FiltersMeta | null>(null);
  const [data, setData] = useState<PaginatedProducts | null>(null);
  const [loading, setLoading] = useState(true);

  const q = searchParams.get('q') || '';
  const category = searchParams.get('category') || '';
  const platform = searchParams.get('platform') || '';
  const region = searchParams.get('region') || '';
  const minPrice = searchParams.get('min_price') || '';
  const maxPrice = searchParams.get('max_price') || '';
  const sort = searchParams.get('sort') || 'popular';
  const page = Number(searchParams.get('page') || '1') || 1;

  const [localQuery, setLocalQuery] = useState(q);
  const [localMin, setLocalMin] = useState(minPrice);
  const [localMax, setLocalMax] = useState(maxPrice);

  useEffect(() => {
    setLocalQuery(q);
    setLocalMin(minPrice);
    setLocalMax(maxPrice);
  }, [q, minPrice, maxPrice]);

  useEffect(() => {
    api.getFilters().then(setFiltersMeta).catch(() => {});
  }, []);

  useEffect(() => {
    setLoading(true);
    api
      .getProducts({
        q,
        category,
        platform,
        region,
        min_price: minPrice,
        max_price: maxPrice,
        sort,
        page,
        limit: 12,
      })
      .then(setData)
      .catch(() => setData({ items: [], pagination: { page: 1, limit: 12, total: 0, total_pages: 1 } }))
      .finally(() => setLoading(false));
  }, [q, category, platform, region, minPrice, maxPrice, sort, page]);

  const updateParam = (key: string, value: string) => {
    const next = new URLSearchParams(searchParams);
    if (value) {
      next.set(key, value);
    } else {
      next.delete(key);
    }
    if (key !== 'page') {
      next.delete('page');
    }
    setSearchParams(next);
  };

  const applySearchAndPrice = (e: React.FormEvent) => {
    e.preventDefault();
    const next = new URLSearchParams(searchParams);
    if (localQuery.trim()) next.set('q', localQuery.trim());
    else next.delete('q');
    if (localMin.trim()) next.set('min_price', localMin.trim());
    else next.delete('min_price');
    if (localMax.trim()) next.set('max_price', localMax.trim());
    else next.delete('max_price');
    next.delete('page');
    setSearchParams(next);
  };

  const resetAll = () => {
    setSearchParams({});
  };

  const hasFilters = Boolean(q || category || platform || region || minPrice || maxPrice);

  return (
    <div className="container store-layout">
      <aside className="filter-panel">
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: 18,
          }}
        >
          <h2 style={{ fontSize: '1.05rem', display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <SlidersHorizontal size={17} /> Filters
          </h2>
          {hasFilters && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={resetAll}
              style={{ padding: '4px 9px' }}
            >
              <RotateCcw size={13} /> Clear
            </button>
          )}
        </div>

        <form onSubmit={applySearchAndPrice}>
          <div className="filter-group">
            <label className="filter-label" htmlFor="store-search">
              Search by name
            </label>
            <input
              id="store-search"
              type="text"
              className="input-field"
              placeholder="e.g. eldn ring, witcher..."
              value={localQuery}
              onChange={(e) => setLocalQuery(e.target.value)}
            />
          </div>

          <div className="filter-group">
            <label className="filter-label" htmlFor="filter-category">
              Category
            </label>
            <select
              id="filter-category"
              className="select-field"
              value={category}
              onChange={(e) => updateParam('category', e.target.value)}
            >
              <option value="">All Categories</option>
              {filtersMeta?.categories.map((c) => (
                <option key={c.id} value={c.slug}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div className="filter-group">
            <label className="filter-label" htmlFor="filter-platform">
              Platform
            </label>
            <select
              id="filter-platform"
              className="select-field"
              value={platform}
              onChange={(e) => updateParam('platform', e.target.value)}
            >
              <option value="">All Platforms</option>
              {filtersMeta?.platforms.map((p) => (
                <option key={p.slug} value={p.slug}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>

          <div className="filter-group">
            <label className="filter-label" htmlFor="filter-region">
              Region
            </label>
            <select
              id="filter-region"
              className="select-field"
              value={region}
              onChange={(e) => updateParam('region', e.target.value)}
            >
              <option value="">All Regions</option>
              {filtersMeta?.regions.map((r) => (
                <option key={r.code} value={r.code}>
                  {r.name}
                </option>
              ))}
            </select>
          </div>

          <div className="filter-group">
            <span className="filter-label">Price Range (€)</span>
            <div className="price-inputs">
              <input
                type="number"
                min="0"
                step="0.01"
                className="input-field"
                placeholder="Min"
                value={localMin}
                onChange={(e) => setLocalMin(e.target.value)}
              />
              <input
                type="number"
                min="0"
                step="0.01"
                className="input-field"
                placeholder="Max"
                value={localMax}
                onChange={(e) => setLocalMax(e.target.value)}
              />
            </div>
          </div>

          <button type="submit" className="btn btn-primary btn-full">
            Apply Filters
          </button>
        </form>
      </aside>

      <section>
        <div className="store-toolbar">
          <div>
            <h1 style={{ fontSize: '1.35rem' }}>
              {q ? `Search results for "${q}"` : 'Marketplace Catalog'}
            </h1>
            <div className="muted" style={{ fontSize: '0.85rem', marginTop: 2 }}>
              {data ? `${data.pagination.total} digital products found` : 'Loading catalog...'}
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <label htmlFor="sort-select" className="muted" style={{ fontSize: '0.85rem' }}>
              Sort by:
            </label>
            <select
              id="sort-select"
              className="select-field"
              style={{ width: 'auto', minWidth: 185 }}
              value={sort}
              onChange={(e) => updateParam('sort', e.target.value)}
            >
              <option value="popular">Most Popular / Relevance</option>
              <option value="price_asc">Price: Low to High</option>
              <option value="price_desc">Price: High to Low</option>
              <option value="newest">Newest Releases</option>
              <option value="name_asc">Name: A to Z</option>
            </select>
          </div>
        </div>

        {loading ? (
          <div className="skeleton-grid">
            {Array.from({ length: 8 }).map((_, idx) => (
              <div key={idx} className="skeleton-card" />
            ))}
          </div>
        ) : !data || data.items.length === 0 ? (
          <div className="empty-state">
            <h3>No products match your filters</h3>
            <p className="muted" style={{ marginBottom: 18 }}>
              Try adjusting your price range, region, or search query.
            </p>
            <button type="button" className="btn btn-primary" onClick={resetAll}>
              Reset Filters
            </button>
          </div>
        ) : (
          <>
            <div className="product-grid">
              {data.items.map((product) => (
                <ProductCard key={product.id} product={product} />
              ))}
            </div>

            {data.pagination.total_pages > 1 && (
              <div className="pagination">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={page <= 1}
                  onClick={() => updateParam('page', String(page - 1))}
                >
                  Previous
                </button>
                <span className="muted" style={{ fontSize: '0.9rem', padding: '0 10px' }}>
                  Page {data.pagination.page} of {data.pagination.total_pages}
                </span>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={page >= data.pagination.total_pages}
                  onClick={() => updateParam('page', String(page + 1))}
                >
                  Next
                </button>
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
};
