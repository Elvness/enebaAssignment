import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { vi } from 'vitest';
import { api } from '../api/client';
import { AuthProvider } from '../context/AuthContext';
import { CartProvider } from '../context/CartContext';
import { SellerPage } from '../pages/SellerPage';

describe('SellerPage (seller onboarding, CSV queue, auto-retries & circuit breaker)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('shows seller onboarding when user has no seller account yet', async () => {
    vi.spyOn(api, 'getSellerMe').mockResolvedValue({ seller: null, stats: null, offers: [] });
    vi.spyOn(api, 'getSellerCatalog').mockResolvedValue({ products: [], regions: [] });

    render(
      <MemoryRouter>
        <AuthProvider>
          <CartProvider>
            <SellerPage />
          </CartProvider>
        </AuthProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Become an Eneba Seller')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Activate Seller Account/i })).toBeInTheDocument();
    });
  });

  it('renders active seller dashboard with auto-retry status and circuit breaker controls', async () => {
    vi.spyOn(api, 'getSellerMe').mockResolvedValue({
      seller: {
        id: 'sel-1',
        name: 'TurboKeys Digital',
        slug: 'turbokeys',
        rating: 5.0,
        is_verified: true,
        is_active: true,
        created_at: '2026-12-01T00:00:00Z',
      },
      stats: { total_offers: 2, available_keys: 500, sold_keys: 12, total_imports: 1 },
      offers: [],
    });
    vi.spyOn(api, 'getSellerCatalog').mockResolvedValue({
      products: [{ id: 'p1', name: 'Elden Ring', slug: 'elden-ring-steam' }],
      regions: [{ id: 'r1', name: 'GLOBAL', code: 'GLOBAL' }],
    });
    vi.spyOn(api, 'getImportJobs').mockResolvedValue({
      jobs: [
        {
          id: 'job-1',
          filename: 'bulk-2000.csv',
          status: 'processing',
          chunk_size: 250,
          total_rows: 2000,
          processed_rows: 1750,
          inserted_rows: 1750,
          duplicate_rows: 0,
          failed_rows: 0,
          total_chunks: 8,
          completed_chunks: 7,
          failed_chunks: 0,
          progress_percent: 88,
          error_summary: [],
          started_at: '2026-12-01T18:00:00Z',
          completed_at: null,
          created_at: '2026-12-01T18:00:00Z',
          updated_at: '2026-12-01T18:00:05Z',
        },
      ],
    });
    vi.spyOn(api, 'getResilienceStatus').mockResolvedValue({
      circuit_breaker: {
        service_name: 'code_validation_service',
        state: 'OPEN',
        failure_count: 5,
        success_count: 10,
        failure_threshold: 5,
        recovery_timeout_seconds: 25,
        simulated_mode: 'outage',
        last_failure_reason: '503 Service Unavailable',
        opened_at: '2026-12-01T18:00:01Z',
        updated_at: '2026-12-01T18:00:01Z',
        seconds_until_half_open: 18,
      },
      compensation_logs: [
        {
          id: 'log-1',
          entity_type: 'import_chunk',
          entity_id: 'chunk-8',
          action: 'rollback_and_auto_retry',
          reason: 'Circuit breaker OPEN',
          metadata: {},
          created_at: '2026-12-01T18:00:02Z',
        },
      ],
    });
    const modeSpy = vi.spyOn(api, 'setValidatorMode').mockResolvedValue({
      circuit_breaker: {
        service_name: 'code_validation_service',
        state: 'CLOSED',
        failure_count: 0,
        success_count: 10,
        failure_threshold: 5,
        recovery_timeout_seconds: 25,
        simulated_mode: 'healthy',
        last_failure_reason: null,
        opened_at: null,
        updated_at: '2026-12-01T18:01:00Z',
        seconds_until_half_open: 0,
      },
    });

    render(
      <MemoryRouter>
        <AuthProvider>
          <CartProvider>
            <SellerPage />
          </CartProvider>
        </AuthProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('TurboKeys Digital')).toBeInTheDocument();
      expect(screen.getByText('bulk-2000.csv')).toBeInTheDocument();
      expect(screen.getByText('rollback_and_auto_retry')).toBeInTheDocument();
      expect(screen.getByText('Auto-retry enabled')).toBeInTheDocument();
    });

    expect(screen.queryByRole('button', { name: /^Retry Failed$/i })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Validator: HEALTHY' }));
    await waitFor(() => {
      expect(modeSpy).toHaveBeenCalledWith('healthy');
    });
  });

  it('automatically retries uploadCsvImport on transient 503 failure before succeeding', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: 'Temporary 503' }), {
          status: 503,
          headers: { 'Content-Type': 'application/json' },
        })
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            job: {
              id: 'job-auto',
              filename: 'keys.csv',
              status: 'queued',
              chunk_size: 250,
              total_rows: 10,
              processed_rows: 0,
              inserted_rows: 0,
              duplicate_rows: 0,
              failed_rows: 0,
              total_chunks: 1,
              completed_chunks: 0,
              failed_chunks: 0,
              progress_percent: 0,
              error_summary: [],
              started_at: null,
              completed_at: null,
              created_at: '2026-12-01T19:00:00Z',
              updated_at: '2026-12-01T19:00:00Z',
            },
          }),
          { status: 202, headers: { 'Content-Type': 'application/json' } }
        )
      );

    const onRetry = vi.fn();
    const formData = new FormData();
    formData.append('file', new Blob(['digital_key\nENB-12345-67890'], { type: 'text/csv' }), 'keys.csv');

    const res = await api.uploadCsvImport(formData, {
      maxAttempts: 3,
      baseDelayMs: 10,
      onRetry,
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(res.job.id).toBe('job-auto');
  });
});
