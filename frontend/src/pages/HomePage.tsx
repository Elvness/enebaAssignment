import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Gamepad2, Gift, Sparkles, Swords, Trophy } from 'lucide-react';
import { api } from '../api/client';
import { ProductCard } from '../components/ProductCard';
import type { HomepageSection } from '../types';

const iconMap: Record<string, React.ReactNode> = {
  swords: <Swords size={22} />,
  sparkles: <Sparkles size={22} />,
  trophy: <Trophy size={22} />,
  gamepad: <Gamepad2 size={22} />,
  gift: <Gift size={22} />,
};

const HeroBannerBlock: React.FC<{ section: HomepageSection }> = ({ section }) => {
  const [activeIdx, setActiveIdx] = useState(0);
  const slides = section.items;

  useEffect(() => {
    if (slides.length <= 1) return;
    const ms = Number(section.configuration?.autoplayMs) || 6000;
    const timer = window.setInterval(() => {
      setActiveIdx((prev) => (prev + 1) % slides.length);
    }, ms);
    return () => window.clearInterval(timer);
  }, [slides.length, section.configuration]);

  if (slides.length === 0) return null;
  const current = slides[activeIdx] || slides[0];

  return (
    <section className="hero-section">
      <div className="container">
        <div className="hero-card">
          {current.image_url && (
            <img src={current.image_url} alt={current.title} className="hero-bg" />
          )}
          <div className="hero-overlay" />
          <div className="hero-content">
            {current.metadata?.eyebrow && (
              <div className="hero-eyebrow">
                <span>{current.metadata.eyebrow}</span>
                {current.metadata.discountTag && (
                  <span style={{ color: '#fad318' }}>{current.metadata.discountTag}</span>
                )}
              </div>
            )}
            <h1 className="hero-title">{current.title}</h1>
            {current.metadata?.description && (
              <p className="hero-desc">{current.metadata.description}</p>
            )}
            <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', alignItems: 'center' }}>
              <Link to={current.target_url} className="btn btn-primary">
                {current.metadata?.ctaText || 'View Offers'} <ArrowRight size={17} />
              </Link>
              {current.product?.min_price != null && (
                <span style={{ fontWeight: 800, fontSize: '1.15rem' }}>
                  From €{current.product.min_price.toFixed(2)}
                </span>
              )}
            </div>
          </div>

          {slides.length > 1 && (
            <div className="hero-dots" role="tablist" aria-label="Featured slides">
              {slides.map((slide, idx) => (
                <button
                  key={slide.id}
                  type="button"
                  className={`hero-dot ${idx === activeIdx ? 'active' : ''}`}
                  onClick={() => setActiveIdx(idx)}
                  aria-label={`Slide ${idx + 1}: ${slide.title}`}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
};

const CategoryStripBlock: React.FC<{ section: HomepageSection }> = ({ section }) => (
  <section className="section-block">
    <div className="container">
      <div className="section-header">
        <div>
          <h2 className="section-title">{section.title}</h2>
          {typeof section.configuration?.subtitle === 'string' && (
            <p className="section-subtitle">{section.configuration.subtitle}</p>
          )}
        </div>
      </div>

      <div className="category-grid">
        {section.items.map((item) => (
          <Link key={item.id} to={item.target_url} className="category-card">
            <div
              className="category-icon-box"
              style={{ background: item.metadata?.accent || '#4618ac' }}
            >
              {iconMap[item.metadata?.icon || 'gamepad'] || <Gamepad2 size={22} />}
            </div>
            <div>
              <div className="category-name">{item.title}</div>
              {item.metadata?.tagline && (
                <div className="category-tagline">{item.metadata.tagline}</div>
              )}
            </div>
          </Link>
        ))}
      </div>
    </div>
  </section>
);

const ProductSectionBlock: React.FC<{ section: HomepageSection }> = ({ section }) => {
  const ctaLabel = typeof section.configuration?.ctaLabel === 'string' ? section.configuration.ctaLabel : null;
  const ctaUrl = typeof section.configuration?.ctaUrl === 'string' ? section.configuration.ctaUrl : '/store';

  return (
    <section className="section-block">
      <div className="container">
        <div className="section-header">
          <div>
            <h2 className="section-title">{section.title}</h2>
            {typeof section.configuration?.subtitle === 'string' && (
              <p className="section-subtitle">{section.configuration.subtitle}</p>
            )}
          </div>
          {ctaLabel && (
            <Link to={ctaUrl} className="section-cta">
              {ctaLabel} <ArrowRight size={16} />
            </Link>
          )}
        </div>

        <div className="product-grid">
          {section.items
            .filter((item) => item.product !== null)
            .map((item) => (
              <ProductCard
                key={item.id}
                product={item.product!}
                badge={item.metadata?.badge}
                cashback={item.metadata?.cashback}
              />
            ))}
        </div>
      </div>
    </section>
  );
};

export const HomePage: React.FC = () => {
  const [sections, setSections] = useState<HomepageSection[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .getHomepage()
      .then((res) => setSections(res.sections))
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load homepage'))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="container" style={{ paddingTop: '28px' }}>
        <div className="skeleton-card" style={{ height: 340, marginBottom: 32 }} />
        <div className="skeleton-grid">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="skeleton-card" />
          ))}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="container" style={{ paddingTop: '48px' }}>
        <div className="empty-state">
          <h2>Unable to load homepage blocks</h2>
          <p className="muted">{error}</p>
        </div>
      </div>
    );
  }

  return (
    <div>
      {sections.map((section) => {
        switch (section.section_type) {
          case 'hero_banner':
            return <HeroBannerBlock key={section.id} section={section} />;
          case 'category_strip':
            return <CategoryStripBlock key={section.id} section={section} />;
          case 'product_grid':
          case 'deals_grid':
          default:
            return <ProductSectionBlock key={section.id} section={section} />;
        }
      })}
    </div>
  );
};
