import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { vi } from 'vitest';
import { api } from '../api/client';
import { HomePage } from '../pages/HomePage';

describe('HomePage (database-driven blocks)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders hero_banner, category_strip, and product_grid dynamically from API', async () => {
    vi.spyOn(api, 'getHomepage').mockResolvedValue({
      sections: [
        {
          id: 'sec-1',
          title: 'Featured Spotlight',
          section_type: 'hero_banner',
          position: 1,
          configuration: { autoplayMs: 99999 },
          items: [
            {
              id: 'hero-1',
              title: 'Elden Ring — Dynamic Hero',
              image_url: 'https://example.com/hero.jpg',
              target_url: '/product/elden-ring-steam',
              position: 1,
              metadata: { eyebrow: 'GAME OF THE YEAR', ctaText: 'Shop Elden Ring' },
              product: {
                id: 'p1',
                name: 'Elden Ring',
                slug: 'elden-ring-steam',
                product_type: 'game_key',
                thumbnail_url: null,
                category_name: 'RPG',
                category_slug: 'rpg',
                min_price: 33.15,
                currency: 'EUR',
                offer_count: 3,
                platforms: [{ name: 'Steam', slug: 'steam' }],
                regions: [{ name: 'GLOBAL', code: 'GLOBAL' }],
              },
            },
          ],
        },
        {
          id: 'sec-2',
          title: 'Browse by Category',
          section_type: 'category_strip',
          position: 2,
          configuration: {},
          items: [
            {
              id: 'cat-1',
              title: 'RPG Adventures',
              image_url: null,
              target_url: '/store?category=rpg',
              position: 1,
              metadata: { icon: 'sparkles', tagline: 'Epic quests' },
              product: null,
            },
          ],
        },
        {
          id: 'sec-3',
          title: 'Top Best Sellers',
          section_type: 'product_grid',
          position: 3,
          configuration: { ctaLabel: 'Explore all games', ctaUrl: '/store' },
          items: [
            {
              id: 'grid-1',
              title: 'Cyberpunk 2077',
              image_url: null,
              target_url: '/product/cyberpunk-2077-ultimate',
              position: 1,
              metadata: { badge: 'HOT' },
              product: {
                id: 'p2',
                name: 'Cyberpunk 2077: Ultimate Edition',
                slug: 'cyberpunk-2077-ultimate',
                product_type: 'game_key',
                thumbnail_url: 'https://example.com/cp.jpg',
                category_name: 'RPG',
                category_slug: 'rpg',
                min_price: 37.4,
                currency: 'EUR',
                offer_count: 3,
                platforms: [{ name: 'GOG.com', slug: 'gog' }],
                regions: [{ name: 'GLOBAL', code: 'GLOBAL' }],
              },
            },
          ],
        },
      ],
    });

    render(
      <MemoryRouter>
        <HomePage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Elden Ring — Dynamic Hero')).toBeInTheDocument();
    });

    expect(screen.getByText('RPG Adventures')).toBeInTheDocument();
    expect(screen.getByText('Top Best Sellers')).toBeInTheDocument();
    expect(screen.getByText('Cyberpunk 2077: Ultimate Edition')).toBeInTheDocument();
    expect(screen.getByText('€37.40')).toBeInTheDocument();
  });

  it('shows an error fallback when homepage API fails', async () => {
    vi.spyOn(api, 'getHomepage').mockRejectedValue(new Error('Database unreachable'));

    render(
      <MemoryRouter>
        <HomePage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Unable to load homepage blocks')).toBeInTheDocument();
      expect(screen.getByText('Database unreachable')).toBeInTheDocument();
    });
  });
});
