import React from 'react';
import { Link } from 'react-router-dom';
import type { ProductSummary } from '../types';

interface ProductCardProps {
  product: ProductSummary;
  badge?: string;
  cashback?: string;
}

export const ProductCard: React.FC<ProductCardProps> = ({ product, badge, cashback }) => {
  const primaryPlatform = product.platforms?.[0]?.name || 'Digital';
  const primaryRegion = product.regions?.[0]?.name || 'GLOBAL';

  return (
    <Link to={`/product/${product.slug}`} className="product-card">
      <div className="product-card-media">
        <img
          src={
            product.thumbnail_url ||
            'https://images.unsplash.com/photo-1542751371-adc38448a05e?auto=format&fit=crop&w=600&q=80'
          }
          alt={product.name}
          className="product-card-img"
          loading="lazy"
        />
        {badge && <span className="product-card-badge">{badge}</span>}
        {cashback && <span className="product-card-cashback">CASHBACK {cashback}</span>}
      </div>

      <div className="product-card-body">
        <div className="product-platform-row">
          <span className="pill pill-platform">{primaryPlatform}</span>
          <span className="pill pill-region">{primaryRegion}</span>
        </div>

        <h3 className="product-card-title">{product.name}</h3>

        <div className="product-card-footer">
          <div>
            <span className="price-from">From</span>
            <span className="price-value">
              {product.min_price !== null ? `€${product.min_price.toFixed(2)}` : 'Sold out'}
            </span>
          </div>
          <span className="offers-count">
            {product.offer_count > 0
              ? `${product.offer_count} ${product.offer_count === 1 ? 'offer' : 'offers'}`
              : 'Unavailable'}
          </span>
        </div>
      </div>
    </Link>
  );
};
