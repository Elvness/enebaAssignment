import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { vi } from 'vitest';
import { api } from '../api/client';
import { AuthProvider } from '../context/AuthContext';
import { CartProvider } from '../context/CartContext';
import { ProductPage } from '../pages/ProductPage';

describe('ProductPage (multi-seller offers & cart flow)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('displays seller offers for comparison and adds chosen offer to cart', async () => {
    vi.spyOn(api, 'getProduct').mockResolvedValue({
      product: {
        id: 'p1',
        name: 'Elden Ring (PC) Steam Key',
        slug: 'elden-ring-steam',
        description: 'Rise, Tarnished.',
        developer: 'FromSoftware',
        publisher: 'Bandai Namco',
        release_date: '2022-02-25',
        product_type: 'game_key',
        thumbnail_url: 'https://example.com/elden.jpg',
        category_name: 'RPG',
        category_slug: 'rpg',
        min_price: 33.15,
        currency: 'EUR',
        offer_count: 2,
        platforms: [{ name: 'Steam', slug: 'steam' }],
        regions: [{ name: 'GLOBAL', code: 'GLOBAL' }],
      },
      offers: [
        {
          id: 'offer-1',
          price: 33.15,
          currency: 'EUR',
          condition: 'digital',
          available_keys: 5,
          seller: { id: 's1', name: 'KeyForge EU', slug: 'keyforge', rating: 4.92, is_verified: true },
          region: { id: 'r1', name: 'EUROPE', code: 'EU' },
        },
        {
          id: 'offer-2',
          price: 36.2,
          currency: 'EUR',
          condition: 'digital',
          available_keys: 3,
          seller: { id: 's2', name: 'PixelVault Digital', slug: 'pixelvault', rating: 4.89, is_verified: true },
          region: { id: 'r2', name: 'GLOBAL', code: 'GLOBAL' },
        },
      ],
    });

    render(
      <MemoryRouter initialEntries={['/product/elden-ring-steam']}>
        <AuthProvider>
          <CartProvider>
            <Routes>
              <Route path="/product/:slug" element={<ProductPage />} />
            </Routes>
          </CartProvider>
        </AuthProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Elden Ring (PC) Steam Key')).toBeInTheDocument();
      expect(screen.getByText('Compare Seller Offers (2)')).toBeInTheDocument();
    });

    expect(screen.getAllByText('KeyForge EU').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('PixelVault Digital')).toBeInTheDocument();
    expect(screen.getByText('Best Price')).toBeInTheDocument();

    const addButtons = screen.getAllByRole('button', { name: /Add to Cart/i });
    fireEvent.click(addButtons[0]);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /In Cart — Go to Checkout/i })).toBeInTheDocument();
    });
  });
});
