import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { vi } from 'vitest';
import { api } from '../api/client';
import { SearchBar } from '../components/SearchBar';

describe('SearchBar (typo-tolerant live search)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('queries backend search with typos and displays live dropdown matches', async () => {
    const searchSpy = vi.spyOn(api, 'search').mockResolvedValue({
      query: 'eldn rng',
      results: [
        {
          id: 'p1',
          name: 'Elden Ring (PC) Steam Key',
          slug: 'elden-ring-steam',
          thumbnail_url: 'https://example.com/elden.jpg',
          product_type: 'game_key',
          category_name: 'RPG',
          min_price: 33.15,
          currency: 'EUR',
          platforms: [{ name: 'Steam', slug: 'steam' }],
          score: 0.72,
        },
      ],
    });

    render(
      <MemoryRouter>
        <SearchBar />
      </MemoryRouter>
    );

    const input = screen.getByLabelText('Search products');
    fireEvent.change(input, { target: { value: 'eldn rng' } });

    await waitFor(
      () => {
        expect(searchSpy).toHaveBeenCalledWith('eldn rng', 6);
        expect(screen.getByText('Elden Ring (PC) Steam Key')).toBeInTheDocument();
        expect(screen.getByText('€33.15')).toBeInTheDocument();
      },
      { timeout: 1500 }
    );
  });
});
