export interface User {
  id: string;
  name: string;
  email: string;
  status: string;
  role?: 'user' | 'admin';
  created_at: string;
}

export interface Platform {
  id?: string;
  name: string;
  slug: string;
}

export interface Region {
  id?: string;
  name: string;
  code: string;
}

export interface Category {
  id: string;
  parent_id: string | null;
  name: string;
  slug: string;
}

export interface ProductSummary {
  id: string;
  name: string;
  slug: string;
  description?: string | null;
  developer?: string | null;
  publisher?: string | null;
  release_date?: string | null;
  product_type: string;
  thumbnail_url: string | null;
  category_name: string | null;
  category_slug: string | null;
  min_price: number | null;
  currency: string;
  offer_count: number;
  platforms: Platform[];
  regions: Region[];
}

export interface Offer {
  id: string;
  price: number;
  currency: string;
  condition: string;
  available_keys: number;
  seller: {
    id: string;
    name: string;
    slug: string;
    rating: number;
    is_verified: boolean;
  };
  region: {
    id: string;
    name: string;
    code: string;
  };
}

export interface HomepageItem {
  id: string;
  title: string;
  image_url: string | null;
  target_url: string;
  position: number;
  metadata: Record<string, string>;
  product: ProductSummary | null;
}

export interface HomepageSection {
  id: string;
  title: string;
  section_type: 'hero_banner' | 'category_strip' | 'product_grid' | 'deals_grid' | string;
  position: number;
  configuration: Record<string, unknown>;
  items: HomepageItem[];
}

export interface SearchResult {
  id: string;
  name: string;
  slug: string;
  thumbnail_url: string | null;
  product_type: string;
  category_name: string | null;
  min_price: number | null;
  currency: string;
  platforms: Platform[];
  score: number;
}

export interface CartItem {
  cart_item_id?: string;
  offer_id: string;
  quantity: number;
  price: number;
  currency: string;
  available_keys?: number;
  is_available?: boolean;
  product_id: string;
  product_name: string;
  product_slug: string;
  thumbnail_url: string | null;
  seller_id: string;
  seller_name: string;
  seller_rating: number;
  seller_verified: boolean;
  region_name: string;
  region_code: string;
}

export interface CartPayload {
  cart_id?: string;
  items: CartItem[];
  count: number;
  subtotal: number;
  total: number;
  currency: string;
}

export interface OrderItem {
  id: string;
  product_id: string;
  product_slug: string | null;
  product_name: string;
  thumbnail_url: string | null;
  seller_name: string;
  unit_price: number;
  quantity: number;
  region_name: string | null;
  delivery_status: string | null;
  delivered_at: string | null;
  digital_key: string | null;
}

export interface Order {
  id: string;
  order_number: string;
  status: string;
  subtotal: number;
  discount_code?: string | null;
  discount_amount?: number;
  total: number;
  currency: string;
  created_at: string;
  payment_provider: string | null;
  provider_reference: string | null;
  payment_status: string | null;
  paid_at: string | null;
  items: OrderItem[];
}

export interface FiltersMeta {
  categories: Category[];
  platforms: Platform[];
  regions: Region[];
  price_range: { min: number; max: number };
}

export interface PaginatedProducts {
  items: ProductSummary[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    total_pages: number;
  };
}

export interface SellerProfile {
  id: string;
  name: string;
  slug: string;
  rating: number;
  is_verified: boolean;
  is_active: boolean;
  created_at: string;
}

export interface SellerStats {
  total_offers: number;
  available_keys: number;
  sold_keys: number;
  total_imports: number;
}

export interface SellerOffer {
  id: string;
  price: number;
  currency: string;
  is_active: boolean;
  updated_at: string;
  product_id: string;
  product_name: string;
  product_slug: string;
  thumbnail_url: string | null;
  region_name: string;
  region_code: string;
  available_keys: number;
  sold_keys: number;
}

export interface ImportChunk {
  id: string;
  chunk_index: number;
  status: 'pending' | 'retrying' | 'processing' | 'completed' | 'failed';
  row_count: number;
  inserted_count: number;
  duplicate_count: number;
  failed_count: number;
  worker_id: string | null;
  attempts: number;
  max_attempts?: number;
  next_retry_at?: string | null;
  last_error?: string | null;
  errors: string[];
  started_at: string | null;
  completed_at: string | null;
}

export interface CircuitBreakerStatus {
  service_name: string;
  state: 'CLOSED' | 'OPEN' | 'HALF_OPEN';
  failure_count: number;
  success_count: number;
  failure_threshold: number;
  recovery_timeout_seconds: number;
  simulated_mode: 'healthy' | 'flaky' | 'outage';
  last_failure_reason: string | null;
  opened_at: string | null;
  updated_at: string | null;
  seconds_until_half_open: number;
}

export interface CompensationLog {
  id: string;
  entity_type: string;
  entity_id: string;
  action: string;
  reason: string;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface DiscountCode {
  id: string;
  code: string;
  description: string | null;
  discount_type: 'percentage' | 'fixed';
  discount_value: number;
  min_order_amount: number;
  max_uses: number | null;
  used_count: number;
  is_active: boolean;
  starts_at: string | null;
  ends_at: string | null;
  created_at: string;
}

export interface DiscountValidationResponse {
  valid: boolean;
  discount: DiscountCode;
  subtotal: number;
  discount_amount: number;
  final_total: number;
  currency: string;
}

export interface AdminUser {
  id: string;
  name: string;
  email: string;
  status: 'active' | 'suspended';
  role: 'user' | 'admin';
  seller_name: string | null;
  order_count: number;
  created_at: string;
}

export interface AdminRecentOrder {
  id: string;
  order_number: string;
  status: string;
  subtotal: number;
  discount_code: string | null;
  discount_amount: number;
  total: number;
  currency: string;
  created_at: string;
  buyer_name: string;
  buyer_email: string;
  item_count: number;
}

export interface AdminOverview {
  kpis: {
    total_revenue: number;
    total_discount: number;
    total_orders: number;
    total_users: number;
    total_sellers: number;
    total_products: number;
    available_keys: number;
    sold_keys: number;
    active_discounts: number;
  };
  recent_orders: AdminRecentOrder[];
  circuit_breaker: CircuitBreakerStatus;
}

export interface AdminProduct {
  id: string;
  name: string;
  slug: string;
  product_type: string;
  developer: string | null;
  publisher: string | null;
  release_date: string | null;
  thumbnail_url: string | null;
  category_name: string | null;
  is_active: boolean;
  offer_count: number;
  available_keys: number;
  created_at: string;
}

export interface AdminHomepageSection {
  id: string;
  title: string;
  section_type: string;
  position: number;
  is_active: boolean;
  configuration: Record<string, unknown>;
  item_count: number;
}

export interface UserSessionInfo {
  id: string;
  created_at: string;
  expires_at: string;
  is_current: boolean;
}

export interface ProfilePayload {
  user: User & {
    email_verified_at?: string | null;
    updated_at?: string;
  };
  stats: {
    total_orders: number;
    total_spent: number;
    total_saved: number;
    delivered_keys: number;
    active_sessions: number;
  };
  seller: {
    id: string;
    name: string;
    slug: string;
    rating: number;
    is_verified: boolean;
  } | null;
  sessions: UserSessionInfo[];
}

export interface ImportJob {
  id: string;
  filename: string;
  status: 'queued' | 'processing' | 'completed' | 'completed_with_errors' | 'failed';
  chunk_size: number;
  total_rows: number;
  processed_rows: number;
  inserted_rows: number;
  duplicate_rows: number;
  failed_rows: number;
  total_chunks: number;
  completed_chunks: number;
  failed_chunks: number;
  progress_percent: number;
  error_summary: string[];
  started_at: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
  chunks?: ImportChunk[];
}
