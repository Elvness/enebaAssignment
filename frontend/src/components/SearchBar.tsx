import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Search, X } from 'lucide-react';
import { api } from '../api/client';
import type { SearchResult } from '../types';

export const SearchBar: React.FC = () => {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setResults([]);
      setLoading(false);
      return;
    }

    const timer = window.setTimeout(() => {
      setLoading(true);
      api
        .search(trimmed, 6)
        .then((res) => {
          setResults(res.results);
          setOpen(true);
        })
        .catch(() => setResults([]))
        .finally(() => setLoading(false));
    }, 200);

    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = query.trim();
    setOpen(false);
    if (trimmed) {
      navigate(`/store?q=${encodeURIComponent(trimmed)}`);
    } else {
      navigate('/store');
    }
  };

  return (
    <div className="header-search-wrap" ref={containerRef}>
      <form className="search-form" onSubmit={handleSubmit}>
        <Search size={18} className="search-icon" />
        <input
          type="text"
          className="search-input"
          placeholder="Search games, top-ups, gift cards (typos OK, e.g. 'eldn rng')..."
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            if (e.target.value.trim().length >= 2) setOpen(true);
          }}
          onFocus={() => {
            if (results.length > 0) setOpen(true);
          }}
          aria-label="Search products"
        />
        {query && (
          <button
            type="button"
            className="search-clear"
            onClick={() => {
              setQuery('');
              setResults([]);
              setOpen(false);
            }}
            aria-label="Clear search"
          >
            <X size={16} />
          </button>
        )}
      </form>

      {open && query.trim().length >= 2 && (
        <div className="search-dropdown">
          {loading ? (
            <div style={{ padding: '14px', color: 'var(--eneba-text-muted)', fontSize: '0.88rem' }}>
              Searching catalog...
            </div>
          ) : results.length === 0 ? (
            <div style={{ padding: '14px', color: 'var(--eneba-text-muted)', fontSize: '0.88rem' }}>
              No close matches for &ldquo;{query.trim()}&rdquo;.
            </div>
          ) : (
            <>
              {results.map((item) => (
                <Link
                  key={item.id}
                  to={`/product/${item.slug}`}
                  className="search-dropdown-item"
                  onClick={() => setOpen(false)}
                >
                  <img
                    src={item.thumbnail_url || ''}
                    alt={item.name}
                    className="search-thumb"
                    loading="lazy"
                  />
                  <div className="search-item-info">
                    <div className="search-item-name">{item.name}</div>
                    <div className="search-item-meta">
                      {item.platforms.map((p) => p.name).join(' • ') || item.category_name || 'Digital Key'}
                    </div>
                  </div>
                  <div className="search-item-price">
                    {item.min_price !== null ? `€${item.min_price.toFixed(2)}` : 'Out of stock'}
                  </div>
                </Link>
              ))}
              <button
                type="button"
                className="search-dropdown-footer"
                onClick={handleSubmit}
              >
                See all results for &ldquo;{query.trim()}&rdquo;
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
};
