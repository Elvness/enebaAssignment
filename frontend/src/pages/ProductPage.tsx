import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Check, Globe, ShieldCheck, ShoppingCart, Star, Zap } from 'lucide-react';
import { api } from '../api/client';
import { useCart } from '../context/CartContext';
import type { Offer, ProductSummary } from '../types';

export const ProductPage: React.FC = () => {
  const { slug } = useParams<{ slug: string }>();
  const navigate = useNavigate();
  const { addItem, hasOffer } = useCart();

  const [product, setProduct] = useState<ProductSummary | null>(null);
  const [offers, setOffers] = useState<Offer[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [addingOfferId, setAddingOfferId] = useState<string | null>(null);

  useEffect(() => {
    if (!slug) return;
    setLoading(true);
    setError(null);
    api
      .getProduct(slug)
      .then((res) => {
        setProduct(res.product);
        setOffers(res.offers);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Product not found'))
      .finally(() => setLoading(false));
  }, [slug]);

  const handleAddOffer = async (offer: Offer) => {
    if (!product) return;
    setAddingOfferId(offer.id);
    try {
      await addItem({
        offer_id: offer.id,
        quantity: 1,
        price: offer.price,
        currency: offer.currency,
        available_keys: offer.available_keys,
        is_available: offer.available_keys > 0,
        product_id: product.id,
        product_name: product.name,
        product_slug: product.slug,
        thumbnail_url: product.thumbnail_url,
        seller_id: offer.seller.id,
        seller_name: offer.seller.name,
        seller_rating: offer.seller.rating,
        seller_verified: offer.seller.is_verified,
        region_name: offer.region.name,
        region_code: offer.region.code,
      });
    } finally {
      setAddingOfferId(null);
    }
  };

  if (loading) {
    return (
      <div className="container" style={{ paddingTop: 32 }}>
        <div className="skeleton-card" style={{ height: 420 }} />
      </div>
    );
  }

  if (error || !product) {
    return (
      <div className="container" style={{ paddingTop: 48 }}>
        <div className="empty-state">
          <h2>Product not found</h2>
          <p className="muted" style={{ marginBottom: 18 }}>
            {error || 'This product may have been removed.'}
          </p>
          <Link to="/store" className="btn btn-primary">
            Back to Store
          </Link>
        </div>
      </div>
    );
  }

  const bestOffer = offers.find((o) => o.available_keys > 0) || offers[0];

  return (
    <div className="container" style={{ paddingTop: 22 }}>
      <Link
        to="/store"
        className="muted"
        style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '0.9rem' }}
      >
        <ArrowLeft size={16} /> Back to Store
      </Link>

      <div className="product-detail-layout">
        <div>
          <img
            src={product.thumbnail_url || ''}
            alt={product.name}
            className="product-cover-large"
          />

          {bestOffer && bestOffer.available_keys > 0 && (
            <div className="surface-card" style={{ marginTop: 18 }}>
              <div style={{ fontSize: '0.78rem', color: 'var(--eneba-green)', fontWeight: 700 }}>
                FEATURED LOWEST PRICE
              </div>
              <div style={{ fontSize: '2rem', fontWeight: 800, margin: '6px 0' }}>
                €{bestOffer.price.toFixed(2)}
              </div>
              <div className="muted" style={{ fontSize: '0.85rem', marginBottom: 14 }}>
                Sold by <strong>{bestOffer.seller.name}</strong> • {bestOffer.region.name}
              </div>

              {hasOffer(bestOffer.id) ? (
                <button
                  type="button"
                  className="btn btn-secondary btn-full"
                  onClick={() => navigate('/cart')}
                >
                  <Check size={18} /> In Cart — Go to Checkout
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-primary btn-full"
                  disabled={addingOfferId === bestOffer.id}
                  onClick={() => handleAddOffer(bestOffer)}
                >
                  <ShoppingCart size={18} />
                  {addingOfferId === bestOffer.id ? 'Adding...' : 'Buy Now / Add to Cart'}
                </button>
              )}
            </div>
          )}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
          <div className="surface-card">
            <div className="product-platform-row" style={{ marginBottom: 10 }}>
              {product.platforms.map((pl) => (
                <span key={pl.slug} className="pill pill-platform">
                  {pl.name}
                </span>
              ))}
              {product.regions.map((rg) => (
                <span key={rg.code} className="pill pill-region">
                  <Globe size={11} /> {rg.name}
                </span>
              ))}
            </div>

            <h1 style={{ fontSize: '1.85rem', lineHeight: 1.2 }}>{product.name}</h1>

            <p style={{ color: 'var(--eneba-text-muted)', lineHeight: 1.65, marginTop: 14 }}>
              {product.description}
            </p>

            <div className="meta-grid">
              <div>
                <div className="meta-item-label">Category</div>
                <div className="meta-item-val">{product.category_name || 'Digital'}</div>
              </div>
              <div>
                <div className="meta-item-label">Developer</div>
                <div className="meta-item-val">{product.developer || '—'}</div>
              </div>
              <div>
                <div className="meta-item-label">Publisher</div>
                <div className="meta-item-val">{product.publisher || '—'}</div>
              </div>
              <div>
                <div className="meta-item-label">Release Date</div>
                <div className="meta-item-val">{product.release_date || '—'}</div>
              </div>
            </div>

            <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap', fontSize: '0.84rem' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: 'var(--eneba-green)' }}>
                <Zap size={15} /> Instant digital key delivery
              </span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: 'var(--eneba-text-muted)' }}>
                <ShieldCheck size={15} color="#fad318" /> Official activation code
              </span>
            </div>
          </div>

          <div className="surface-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h2 style={{ fontSize: '1.25rem' }}>Compare Seller Offers ({offers.length})</h2>
              <span className="muted" style={{ fontSize: '0.84rem' }}>
                Sorted by availability &amp; best price
              </span>
            </div>

            {offers.length === 0 ? (
              <p className="muted" style={{ marginTop: 16 }}>
                No active seller offers for this product right now.
              </p>
            ) : (
              <div className="offers-list">
                {offers.map((offer, idx) => {
                  const inCart = hasOffer(offer.id);
                  const outOfStock = offer.available_keys < 1;

                  return (
                    <div
                      key={offer.id}
                      className={`offer-row ${idx === 0 && !outOfStock ? 'best-offer' : ''}`}
                    >
                      <div>
                        <div className="seller-name">
                          <span>{offer.seller.name}</span>
                          {offer.seller.is_verified && (
                            <span className="verified-badge">
                              <ShieldCheck size={14} /> Verified
                            </span>
                          )}
                          {idx === 0 && !outOfStock && (
                            <span className="pill" style={{ background: 'var(--eneba-yellow)', color: '#1f0a4d' }}>
                              Best Price
                            </span>
                          )}
                        </div>
                        <div
                          className="muted"
                          style={{
                            display: 'flex',
                            gap: 14,
                            flexWrap: 'wrap',
                            fontSize: '0.82rem',
                            marginTop: 5,
                          }}
                        >
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                            <Star size={13} fill="#fad318" color="#fad318" />{' '}
                            {offer.seller.rating.toFixed(2)} / 5.00
                          </span>
                          <span>Region: {offer.region.name}</span>
                          <span style={{ color: outOfStock ? 'var(--eneba-danger)' : 'var(--eneba-green)' }}>
                            {outOfStock ? 'Out of stock' : `${offer.available_keys} keys in stock`}
                          </span>
                        </div>
                      </div>

                      <div className="offer-price-box">
                        <div className="offer-price">€{offer.price.toFixed(2)}</div>
                        {inCart ? (
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => navigate('/cart')}
                          >
                            <Check size={15} /> In Cart
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            disabled={outOfStock || addingOfferId === offer.id}
                            onClick={() => handleAddOffer(offer)}
                          >
                            <ShoppingCart size={15} />
                            {outOfStock ? 'Sold Out' : 'Add to Cart'}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
