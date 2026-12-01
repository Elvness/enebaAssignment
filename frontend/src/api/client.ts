import type {
  AdminHomepageSection,
  AdminOverview,
  AdminProduct,
  AdminUser,
  CartPayload,
  CircuitBreakerStatus,
  CompensationLog,
  DiscountCode,
  DiscountValidationResponse,
  FiltersMeta,
  HomepageSection,
  ImportJob,
  Offer,
  Order,
  PaginatedProducts,
  ProductSummary,
  ProfilePayload,
  Region,
  SearchResult,
  SellerOffer,
  SellerProfile,
  SellerStats,
  User,
} from '../types';

function resolveApiBase(raw: string): string {
  const trimmed = raw.trim().replace(/\/$/, '');
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  // Render Blueprint `fromService.property: host` injects the bare service slug (e.g. "eneba-api" or "eneba-api-x1y2")
  const hostOnly = trimmed.split(':')[0];
  if (!hostOnly.includes('.') && hostOnly !== 'localhost') {
    return `https://${hostOnly}.onrender.com`;
  }
  return `https://${trimmed}`;
}

const API_BASE = resolveApiBase(import.meta.env.VITE_API_URL || '');
const TOKEN_STORAGE_KEY = 'eneba_auth_token';

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_STORAGE_KEY);
}

export function setStoredToken(token: string | null): void {
  if (token) {
    localStorage.setItem(TOKEN_STORAGE_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
  }
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  };

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(data.error || `Request failed (${res.status})`, res.status);
  }
  return data as T;
}

export const api = {
  // Auth
  register(name: string, email: string, password: string) {
    return request<{ user: User; token: string; expires_at: string }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ name, email, password }),
    });
  },
  login(email: string, password: string) {
    return request<{ user: User; token: string; expires_at: string }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
  },
  logout() {
    return request<{ message: string }>('/api/auth/logout', { method: 'POST' });
  },
  me() {
    return request<{ user: User }>('/api/auth/me');
  },
  forgotPassword(email: string) {
    return request<{ message: string; demo_reset_token?: string; expires_in_min?: number }>(
      '/api/auth/forgot-password',
      {
        method: 'POST',
        body: JSON.stringify({ email }),
      }
    );
  },
  resetPassword(email: string, token: string, newPassword: string) {
    return request<{ message: string }>('/api/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({ email, token, new_password: newPassword }),
    });
  },

  // User Profile & Sessions
  getProfile() {
    return request<ProfilePayload>('/api/profile');
  },
  updateProfile(name: string, email: string) {
    return request<{ user: User; message: string }>('/api/profile', {
      method: 'POST',
      body: JSON.stringify({ name, email }),
    });
  },
  changePassword(currentPassword: string, newPassword: string) {
    return request<{ message: string }>('/api/profile/password', {
      method: 'POST',
      body: JSON.stringify({ current_password: currentPassword, new_password: newPassword }),
    });
  },
  revokeSession(sessionId: string) {
    return request<{ message: string }>(`/api/profile/sessions/${encodeURIComponent(sessionId)}`, {
      method: 'DELETE',
    });
  },

  // Homepage
  getHomepage() {
    return request<{ sections: HomepageSection[] }>('/api/homepage');
  },

  // Store & Products
  getFilters() {
    return request<FiltersMeta>('/api/products/filters');
  },
  getProducts(params: Record<string, string | number | undefined>) {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== '') qs.set(k, String(v));
    });
    const query = qs.toString();
    return request<PaginatedProducts>(`/api/products${query ? `?${query}` : ''}`);
  },
  getProduct(slug: string) {
    return request<{ product: ProductSummary; offers: Offer[] }>(
      `/api/products/${encodeURIComponent(slug)}`
    );
  },

  // Typo-tolerant Search
  search(q: string, limit = 8) {
    const qs = new URLSearchParams({ q, limit: String(limit) });
    return request<{ query: string; results: SearchResult[] }>(`/api/search?${qs.toString()}`);
  },

  // Cart (authenticated)
  getCart() {
    return request<CartPayload>('/api/cart');
  },
  addToCart(offerId: string) {
    return request<CartPayload>('/api/cart/items', {
      method: 'POST',
      body: JSON.stringify({ offer_id: offerId }),
    });
  },
  removeFromCart(offerId: string) {
    return request<CartPayload>(`/api/cart/items/${encodeURIComponent(offerId)}`, {
      method: 'DELETE',
    });
  },
  syncCart(offerIds: string[]) {
    return request<CartPayload>('/api/cart/sync', {
      method: 'POST',
      body: JSON.stringify({ offer_ids: offerIds }),
    });
  },

  // Checkout, Discounts & Orders
  validateDiscount(code: string, subtotal?: number) {
    return request<DiscountValidationResponse>('/api/discounts/validate', {
      method: 'POST',
      body: JSON.stringify({ code, ...(subtotal !== undefined ? { subtotal } : {}) }),
    });
  },
  checkout(paymentMethod: string, idempotencyKey: string, discountCode?: string) {
    return request<{ order: Order }>('/api/checkout', {
      method: 'POST',
      body: JSON.stringify({
        payment_method: paymentMethod,
        idempotency_key: idempotencyKey,
        ...(discountCode ? { discount_code: discountCode } : {}),
      }),
    });
  },
  getOrders() {
    return request<{ orders: Order[] }>('/api/orders');
  },
  getOrder(id: string) {
    return request<{ order: Order }>(`/api/orders/${encodeURIComponent(id)}`);
  },
  async downloadOrderReceipt(id: string): Promise<string> {
    const token = getStoredToken();
    const headers: Record<string, string> = {};
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
    const res = await fetch(`${API_BASE}/api/orders/${encodeURIComponent(id)}/receipt`, {
      headers,
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new ApiError(data.error || `Failed to download receipt (${res.status})`, res.status);
    }
    return res.text();
  },

  // Admin Dashboard
  getAdminOverview() {
    return request<AdminOverview>('/api/admin/overview');
  },
  getAdminUsers() {
    return request<{ users: AdminUser[] }>('/api/admin/users');
  },
  updateAdminUser(id: string, payload: { status?: 'active' | 'suspended'; role?: 'user' | 'admin' }) {
    return request<{ user: User }>(`/api/admin/users/${encodeURIComponent(id)}/status`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  getAdminDiscounts() {
    return request<{ discounts: DiscountCode[] }>('/api/admin/discounts');
  },
  createAdminDiscount(payload: {
    code: string;
    description?: string;
    discount_type: 'percentage' | 'fixed';
    discount_value: number;
    min_order_amount?: number;
    max_uses?: number | null;
  }) {
    return request<{ discount: DiscountCode }>('/api/admin/discounts', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  toggleAdminDiscount(id: string) {
    return request<{ discount: DiscountCode }>(`/api/admin/discounts/${encodeURIComponent(id)}/toggle`, {
      method: 'POST',
    });
  },
  getAdminProducts() {
    return request<{ products: AdminProduct[] }>('/api/admin/products');
  },
  createAdminProduct(payload: {
    name: string;
    slug?: string;
    category_id?: string;
    description?: string;
    developer?: string;
    publisher?: string;
    release_date?: string;
    product_type?: string;
    thumbnail_url?: string;
    platform_ids?: string[];
    region_ids?: string[];
  }) {
    return request<{ product: AdminProduct }>('/api/admin/products', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  toggleAdminProduct(id: string) {
    return request<{ product: { id: string; is_active: boolean } }>(
      `/api/admin/products/${encodeURIComponent(id)}/toggle`,
      { method: 'POST' }
    );
  },
  getAdminHomepageSections() {
    return request<{ sections: AdminHomepageSection[] }>('/api/admin/homepage');
  },
  createAdminHomepageSection(payload: {
    title: string;
    section_type: string;
    position: number;
    subtitle?: string;
    cta_label?: string;
    cta_url?: string;
  }) {
    return request<{ section: AdminHomepageSection }>('/api/admin/homepage/sections', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  toggleAdminHomepageSection(id: string) {
    return request<{ section: { id: string; is_active: boolean } }>(
      `/api/admin/homepage/sections/${encodeURIComponent(id)}/toggle`,
      { method: 'POST' }
    );
  },
  addAdminHomepageItem(
    sectionId: string,
    payload: { product_id?: string; title?: string; target_url?: string; position?: number; badge?: string }
  ) {
    return request<{ item: { id: string } }>(
      `/api/admin/homepage/sections/${encodeURIComponent(sectionId)}/items`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  },

  // Seller Portal & Async Chunked CSV Imports
  getSellerMe() {
    return request<{
      seller: SellerProfile | null;
      stats: SellerStats | null;
      offers: SellerOffer[];
    }>('/api/seller/me');
  },
  registerSeller(storeName: string) {
    return request<{ seller: SellerProfile }>('/api/seller/register', {
      method: 'POST',
      body: JSON.stringify({ store_name: storeName }),
    });
  },
  getSellerCatalog() {
    return request<{
      products: Array<{ id: string; name: string; slug: string }>;
      regions: Region[];
    }>('/api/seller/catalog');
  },
  getImportJobs() {
    return request<{ jobs: ImportJob[] }>('/api/seller/imports');
  },
  getImportJob(id: string) {
    return request<{ job: ImportJob }>(`/api/seller/imports/${encodeURIComponent(id)}`);
  },
  getResilienceStatus() {
    return request<{
      circuit_breaker: CircuitBreakerStatus;
      compensation_logs: CompensationLog[];
    }>('/api/system/resilience');
  },
  setValidatorMode(mode: 'healthy' | 'flaky' | 'outage') {
    return request<{ circuit_breaker: CircuitBreakerStatus }>('/api/system/validator/mode', {
      method: 'POST',
      body: JSON.stringify({ mode }),
    });
  },
  async uploadCsvImport(
    formData: FormData,
    options?: {
      maxAttempts?: number;
      baseDelayMs?: number;
      onRetry?: (attempt: number, maxAttempts: number, delayMs: number, reason: string) => void;
    }
  ): Promise<{ job: ImportJob }> {
    const maxAttempts = options?.maxAttempts ?? 3;
    const baseDelayMs = options?.baseDelayMs ?? 1000;
    const token = getStoredToken();
    const headers: Record<string, string> = {};
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    let lastError: Error = new Error('Upload failed.');

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        const res = await fetch(`${API_BASE}/api/seller/imports`, {
          method: 'POST',
          headers,
          body: formData,
        });
        const data = await res.json().catch(() => ({}));

        if (res.ok) {
          return data as { job: ImportJob };
        }

        const errMsg = data.error || `Upload failed (${res.status})`;
        const isRetriable = res.status === 429 || res.status >= 500;
        lastError = new ApiError(errMsg, res.status);

        if (!isRetriable || attempt >= maxAttempts) {
          throw lastError;
        }

        const retryAfterSec = Number(res.headers.get('Retry-After') || '0');
        const delayMs =
          retryAfterSec > 0 ? retryAfterSec * 1000 : baseDelayMs * 2 ** (attempt - 1);
        options?.onRetry?.(attempt + 1, maxAttempts, delayMs, errMsg);
        await new Promise((resolve) => window.setTimeout(resolve, delayMs));
      } catch (err) {
        if (err instanceof ApiError && err.status < 500 && err.status !== 429) {
          throw err;
        }
        lastError = err instanceof Error ? err : new Error('Network error during upload.');
        if (attempt >= maxAttempts) {
          throw lastError;
        }
        const delayMs = baseDelayMs * 2 ** (attempt - 1);
        options?.onRetry?.(attempt + 1, maxAttempts, delayMs, lastError.message);
        await new Promise((resolve) => window.setTimeout(resolve, delayMs));
      }
    }

    throw lastError;
  },
};
