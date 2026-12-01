import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Download,
  FileSpreadsheet,
  Layers,
  ShieldAlert,
  ShieldCheck,
  Store,
  UploadCloud,
  Zap,
} from 'lucide-react';
import { api } from '../api/client';
import { useCart } from '../context/CartContext';
import type {
  CircuitBreakerStatus,
  CompensationLog,
  ImportJob,
  Region,
  SellerOffer,
  SellerProfile,
  SellerStats,
} from '../types';

export const SellerPage: React.FC = () => {
  const { showToast } = useCart();

  const [loading, setLoading] = useState(true);
  const [seller, setSeller] = useState<SellerProfile | null>(null);
  const [stats, setStats] = useState<SellerStats | null>(null);
  const [offers, setOffers] = useState<SellerOffer[]>([]);
  const [jobs, setJobs] = useState<ImportJob[]>([]);
  const [selectedJob, setSelectedJob] = useState<ImportJob | null>(null);
  const [breaker, setBreaker] = useState<CircuitBreakerStatus | null>(null);
  const [compLogs, setCompLogs] = useState<CompensationLog[]>([]);
  const [uploadRetryNote, setUploadRetryNote] = useState<string | null>(null);

  // Onboarding
  const [storeName, setStoreName] = useState('');
  const [registering, setRegistering] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Catalog options & CSV upload state
  const [products, setProducts] = useState<Array<{ id: string; name: string; slug: string }>>([]);
  const [regions, setRegions] = useState<Region[]>([]);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [chunkSize, setChunkSize] = useState('250');
  const [defaultProduct, setDefaultProduct] = useState('');
  const [defaultRegion, setDefaultRegion] = useState('GLOBAL');
  const [defaultPrice, setDefaultPrice] = useState('');
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const loadSellerData = useCallback(async () => {
    try {
      const [meRes, catRes] = await Promise.all([api.getSellerMe(), api.getSellerCatalog()]);
      setSeller(meRes.seller);
      setStats(meRes.stats);
      setOffers(meRes.offers);
      setProducts(catRes.products);
      setRegions(catRes.regions);

      if (meRes.seller) {
        const [jobsRes, resStatus] = await Promise.all([
          api.getImportJobs(),
          api.getResilienceStatus(),
        ]);
        setJobs(jobsRes.jobs);
        setBreaker(resStatus.circuit_breaker);
        setCompLogs(resStatus.compensation_logs);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load seller portal.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSellerData();
  }, [loadSellerData]);

  // Poll live progress while any job is queued or processing
  const hasActiveJob = jobs.some((j) => j.status === 'queued' || j.status === 'processing');

  useEffect(() => {
    if (!seller || !hasActiveJob) return;

    const timer = window.setInterval(async () => {
      try {
        const [jobsRes, meRes, resStatus] = await Promise.all([
          api.getImportJobs(),
          api.getSellerMe(),
          api.getResilienceStatus(),
        ]);
        setJobs(jobsRes.jobs);
        setStats(meRes.stats);
        setOffers(meRes.offers);
        setBreaker(resStatus.circuit_breaker);
        setCompLogs(resStatus.compensation_logs);

        if (selectedJob) {
          const detail = await api.getImportJob(selectedJob.id);
          setSelectedJob(detail.job);
        }
      } catch {
        // ignore transient polling error
      }
    }, 1200);

    return () => window.clearInterval(timer);
  }, [seller, hasActiveJob, selectedJob]);

  const handleRegisterSeller = async (e: React.FormEvent) => {
    e.preventDefault();
    setRegistering(true);
    setError(null);
    try {
      await api.registerSeller(storeName.trim());
      showToast('Seller account activated!');
      await loadSellerData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not activate seller account.');
    } finally {
      setRegistering(false);
    }
  };

  const enqueueFile = async (file: File) => {
    setUploading(true);
    setError(null);
    setUploadRetryNote(null);
    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('chunk_size', chunkSize);
      if (defaultProduct) formData.append('default_product_slug', defaultProduct);
      if (defaultRegion) formData.append('default_region_code', defaultRegion);
      if (defaultPrice) formData.append('default_price', defaultPrice);
      formData.append('default_currency', 'EUR');

      const res = await api.uploadCsvImport(formData, {
        maxAttempts: 3,
        baseDelayMs: 1000,
        onRetry: (attempt, maxAttempts, delayMs, reason) => {
          setUploadRetryNote(
            `Upload interrupted (${reason}) — automatically retrying attempt ${attempt}/${maxAttempts} in ${Math.round(delayMs / 1000)}s...`
          );
        },
      });
      setUploadRetryNote(null);
      showToast(
        `Queued ${res.job.total_rows.toLocaleString()} keys across ${res.job.total_chunks} chunks!`
      );
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';

      const detail = await api.getImportJob(res.job.id);
      setSelectedJob(detail.job);

      const jobsRes = await api.getImportJobs();
      setJobs(jobsRes.jobs);
    } catch (err) {
      setUploadRetryNote(null);
      setError(err instanceof Error ? err.message : 'CSV upload failed after automatic retries.');
    } finally {
      setUploading(false);
    }
  };

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile) {
      setError('Please choose a CSV file first.');
      return;
    }
    await enqueueFile(selectedFile);
  };

  const buildCsvText = (rowCount: number) => {
    const slugs =
      products.length > 0
        ? products.slice(0, 6).map((p) => p.slug)
        : ['elden-ring-steam', 'cyberpunk-2077-ultimate', 'witcher-3-complete-edition'];
    const regionCodes = ['GLOBAL', 'EU'];
    const prices = [12.99, 19.49, 29.99, 34.5, 42.0];
    const batchTag = Math.random().toString(36).slice(2, 6).toUpperCase();

    const lines = ['product_slug,region_code,price,currency,digital_key'];
    for (let i = 1; i <= rowCount; i++) {
      const slug = slugs[i % slugs.length];
      const reg = regionCodes[i % regionCodes.length];
      const price = prices[i % prices.length].toFixed(2);
      const seq = String(i).padStart(5, '0');
      lines.push(`${slug},${reg},${price},EUR,SLR-${batchTag}-${seq}-${((i * 7919) % 99999).toString().padStart(5, '0')}`);
    }
    return lines.join('\n');
  };

  const handleDownloadSample = () => {
    const csv = buildCsvText(20);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'eneba-sample-keys-20.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleBenchmarkUpload = async () => {
    const csv = buildCsvText(2000);
    const file = new File([csv], `bulk-keys-2000-${Date.now()}.csv`, { type: 'text/csv' });
    await enqueueFile(file);
  };

  const handleInspectJob = async (jobId: string) => {
    try {
      const res = await api.getImportJob(jobId);
      setSelectedJob(res.job);
    } catch {
      // ignore
    }
  };

  const handleSetValidatorMode = async (mode: 'healthy' | 'flaky' | 'outage') => {
    try {
      const res = await api.setValidatorMode(mode);
      setBreaker(res.circuit_breaker);
      showToast(`Code Validator mode set to: ${mode.toUpperCase()}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update validator mode.');
    }
  };

  if (loading) {
    return (
      <div className="container" style={{ paddingTop: 32 }}>
        <div className="skeleton-card" style={{ height: 260 }} />
      </div>
    );
  }

  // Step 1: Activate Seller Account
  if (!seller) {
    return (
      <div className="container">
        <div className="auth-wrapper surface-card" style={{ maxWidth: 520 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
            <Store size={26} color="#fad318" />
            <h1 style={{ fontSize: '1.6rem' }}>Become an Eneba Seller</h1>
          </div>
          <p className="muted" style={{ fontSize: '0.92rem', lineHeight: 1.55, marginBottom: 22 }}>
            Activate your seller account to list digital game keys, upload large CSV inventories,
            and process thousands of activation codes asynchronously with our chunked parallel
            worker pool.
          </p>

          {error && <div className="form-error">{error}</div>}
      {uploadRetryNote && (
        <div
          style={{
            background: 'rgba(250, 211, 24, 0.14)',
            border: '1px solid rgba(250, 211, 24, 0.45)',
            color: '#ffe885',
            padding: '10px 14px',
            borderRadius: 6,
            fontSize: '0.88rem',
            marginBottom: 16,
          }}
        >
          {uploadRetryNote}
        </div>
      )}

          <form onSubmit={handleRegisterSeller}>
            <div className="form-field">
              <label className="filter-label" htmlFor="store-name">
                Seller Store Name
              </label>
              <input
                id="store-name"
                type="text"
                className="input-field"
                placeholder="e.g. TurboKeys Digital"
                value={storeName}
                onChange={(e) => setStoreName(e.target.value)}
                minLength={3}
                maxLength={150}
                required
              />
            </div>

            <button type="submit" className="btn btn-primary btn-full" disabled={registering}>
              <Zap size={17} /> {registering ? 'Activating Store...' : 'Activate Seller Account'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  // Step 2: Full Seller Dashboard
  return (
    <div className="container" style={{ paddingTop: 28 }}>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 14,
          marginBottom: 22,
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <h1 style={{ fontSize: '1.65rem' }}>{seller.name}</h1>
            {seller.is_verified && (
              <span className="verified-badge">
                <ShieldCheck size={16} /> Verified Seller
              </span>
            )}
          </div>
          <p className="muted" style={{ margin: '4px 0 0', fontSize: '0.9rem' }}>
            Bulk CSV Key Uploader • Chunked PostgreSQL Queue • Parallel Background Worker Pool
          </p>
        </div>

        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-secondary btn-sm" onClick={handleDownloadSample}>
            <Download size={15} /> Sample CSV (20 keys)
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={uploading}
            onClick={handleBenchmarkUpload}
          >
            <Cpu size={15} /> {uploading ? 'Queueing...' : 'Test Big Upload (2,000 keys)'}
          </button>
        </div>
      </div>

      {error && <div className="form-error">{error}</div>}
      {uploadRetryNote && (
        <div
          style={{
            background: 'rgba(250, 211, 24, 0.14)',
            border: '1px solid rgba(250, 211, 24, 0.45)',
            color: '#ffe885',
            padding: '10px 14px',
            borderRadius: 6,
            fontSize: '0.88rem',
            marginBottom: 16,
          }}
        >
          {uploadRetryNote}
        </div>
      )}

      {/* Stats Row */}
      <div className="seller-stats-grid">
        <div className="surface-card stat-tile">
          <div className="meta-item-label">Active Offers</div>
          <div className="stat-value">{stats?.total_offers ?? 0}</div>
        </div>
        <div className="surface-card stat-tile">
          <div className="meta-item-label">Available Keys in Vault</div>
          <div className="stat-value" style={{ color: 'var(--eneba-green)' }}>
            {(stats?.available_keys ?? 0).toLocaleString()}
          </div>
        </div>
        <div className="surface-card stat-tile">
          <div className="meta-item-label">Keys Sold</div>
          <div className="stat-value" style={{ color: 'var(--eneba-yellow)' }}>
            {(stats?.sold_keys ?? 0).toLocaleString()}
          </div>
        </div>
        <div className="surface-card stat-tile">
          <div className="meta-item-label">CSV Import Jobs</div>
          <div className="stat-value">{stats?.total_imports ?? 0}</div>
        </div>
      </div>

      {/* Upload Form + Queue Monitor */}
      <div className="seller-main-grid">
        <form className="surface-card" onSubmit={handleUploadSubmit}>
          <h2 style={{ fontSize: '1.2rem', display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
            <UploadCloud size={20} color="#fad318" /> Upload Game Access Codes (CSV)
          </h2>
          <p className="muted" style={{ fontSize: '0.84rem', marginTop: 0, marginBottom: 16 }}>
            Expected columns: <code>product_slug, region_code, price, currency, digital_key</code>
            {' '}— or upload a single-column <code>digital_key</code> CSV using the default fields below.
          </p>

          <div className="form-field">
            <label className="filter-label" htmlFor="csv-file">
              CSV File (up to 25 MB, streamed &amp; chunked)
            </label>
            <input
              ref={fileInputRef}
              id="csv-file"
              type="file"
              accept=".csv,text/csv"
              className="input-field"
              onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
            />
          </div>

          <div className="form-grid-2">
            <div className="form-field">
              <label className="filter-label" htmlFor="chunk-size">
                Chunk Size (rows / worker task)
              </label>
              <select
                id="chunk-size"
                className="select-field"
                value={chunkSize}
                onChange={(e) => setChunkSize(e.target.value)}
              >
                <option value="100">100 rows / chunk (max parallelism)</option>
                <option value="250">250 rows / chunk (recommended)</option>
                <option value="500">500 rows / chunk (large files)</option>
                <option value="1000">1,000 rows / chunk (very large files)</option>
              </select>
            </div>

            <div className="form-field">
              <label className="filter-label" htmlFor="default-price">
                Default Price € (optional)
              </label>
              <input
                id="default-price"
                type="number"
                step="0.01"
                min="0"
                className="input-field"
                placeholder="e.g. 24.99"
                value={defaultPrice}
                onChange={(e) => setDefaultPrice(e.target.value)}
              />
            </div>
          </div>

          <div className="form-grid-2">
            <div className="form-field">
              <label className="filter-label" htmlFor="default-product">
                Default Product (for key-only CSV)
              </label>
              <select
                id="default-product"
                className="select-field"
                value={defaultProduct}
                onChange={(e) => setDefaultProduct(e.target.value)}
              >
                <option value="">Use product_slug column from CSV</option>
                {products.map((p) => (
                  <option key={p.id} value={p.slug}>
                    {p.name} ({p.slug})
                  </option>
                ))}
              </select>
            </div>

            <div className="form-field">
              <label className="filter-label" htmlFor="default-region">
                Default Region
              </label>
              <select
                id="default-region"
                className="select-field"
                value={defaultRegion}
                onChange={(e) => setDefaultRegion(e.target.value)}
              >
                {regions.map((r) => (
                  <option key={r.code} value={r.code}>
                    {r.name} ({r.code})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <button type="submit" className="btn btn-primary btn-full" disabled={uploading}>
            <FileSpreadsheet size={17} />
            {uploading ? 'Streaming & Chunking CSV...' : 'Enqueue CSV Import'}
          </button>
        </form>

        {/* Queue & Worker Monitor */}
        <div className="surface-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
            <h2 style={{ fontSize: '1.2rem', display: 'flex', alignItems: 'center', gap: 8 }}>
              <Activity size={20} color="#23c299" /> Background Queue &amp; Workers
            </h2>
            {hasActiveJob && (
              <span className="pill" style={{ background: 'rgba(250, 211, 24, 0.2)', color: '#fad318' }}>
                Live Polling
              </span>
            )}
          </div>

          {jobs.length === 0 ? (
            <p className="muted" style={{ fontSize: '0.9rem' }}>
              No CSV imports yet. Upload a CSV or click <strong>Test Big Upload (2,000 keys)</strong> to watch
              parallel background workers process chunks in real time.
            </p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {jobs.slice(0, 6).map((job) => (
                <div
                  key={job.id}
                  className={`job-card ${selectedJob?.id === job.id ? 'selected' : ''}`}
                  onClick={() => handleInspectJob(job.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => e.key === 'Enter' && handleInspectJob(job.id)}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center' }}>
                    <strong style={{ fontSize: '0.92rem' }}>{job.filename}</strong>
                    <span className={`pill status-pill-${job.status}`}>{job.status}</span>
                  </div>

                  <div className="progress-track">
                    <div
                      className="progress-fill"
                      style={{ width: `${job.progress_percent}%` }}
                    />
                  </div>

                  <div className="job-metrics">
                    <span>
                      Chunks: <strong>{job.completed_chunks}/{job.total_chunks}</strong> ({job.chunk_size}/chunk)
                    </span>
                    <span style={{ color: 'var(--eneba-green)' }}>
                      +{job.inserted_rows.toLocaleString()} added
                    </span>
                    {job.duplicate_rows > 0 && (
                      <span className="muted">{job.duplicate_rows} dupes</span>
                    )}
                    {job.failed_rows > 0 && (
                      <span style={{ color: 'var(--eneba-danger)' }}>{job.failed_rows} failed</span>
                    )}
                    {(job.status === 'processing' || job.status === 'queued') && (
                      <span style={{ marginLeft: 'auto', color: 'var(--eneba-yellow)', fontSize: '0.75rem' }}>
                        Auto-retry enabled
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {selectedJob && selectedJob.chunks && selectedJob.chunks.length > 0 && (
            <div style={{ marginTop: 18, paddingTop: 14, borderTop: '1px solid var(--eneba-border)' }}>
              <div style={{ fontSize: '0.86rem', fontWeight: 700, marginBottom: 10, display: 'flex', alignItems: 'center', gap: 6 }}>
                <Layers size={15} color="#fad318" /> Chunk Worker Breakdown — {selectedJob.filename}
              </div>
              <div className="chunk-grid">
                {selectedJob.chunks.map((c) => (
                  <div key={c.id} className={`chunk-pill chunk-${c.status}`}>
                    <div style={{ fontWeight: 700 }}>#{c.chunk_index + 1}</div>
                    <div style={{ fontSize: '0.72rem' }}>
                      {c.status === 'retrying'
                        ? `retry ${c.attempts}/${c.max_attempts ?? 5}`
                        : c.worker_id || 'queued'}
                    </div>
                    <div style={{ fontSize: '0.72rem', opacity: 0.85 }}>
                      {c.inserted_count}/{c.row_count}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Circuit Breaker & Compensating Operations Panel */}
      {breaker && (
        <div className="surface-card" style={{ marginTop: 24 }}>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 12,
              marginBottom: 14,
            }}
          >
            <div>
              <h2 style={{ fontSize: '1.2rem', display: 'flex', alignItems: 'center', gap: 8 }}>
                {breaker.state === 'OPEN' ? (
                  <ShieldAlert size={20} color="#ff5c7c" />
                ) : (
                  <AlertTriangle size={20} color="#fad318" />
                )}
                Code Validation Circuit Breaker &amp; Compensations
              </h2>
              <p className="muted" style={{ fontSize: '0.84rem', margin: '4px 0 0' }}>
                State: <strong>{breaker.state}</strong> • Failures:{' '}
                <strong>
                  {breaker.failure_count}/{breaker.failure_threshold}
                </strong>
                {breaker.state === 'OPEN' && breaker.seconds_until_half_open > 0
                  ? ` • Half-open probe in ${breaker.seconds_until_half_open}s`
                  : ''}
                {' • '}Per-user rate limits active on all API endpoints.
              </p>
            </div>

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {(['healthy', 'flaky', 'outage'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  className={`btn btn-sm ${breaker.simulated_mode === m ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => handleSetValidatorMode(m)}
                >
                  Validator: {m.toUpperCase()}
                </button>
              ))}
            </div>
          </div>

          {compLogs.length === 0 ? (
            <p className="muted" style={{ fontSize: '0.86rem', margin: 0 }}>
              No compensating rollbacks or retries recorded yet. Switch validator to{' '}
              <strong>FLAKY</strong> or <strong>OUTAGE</strong> and trigger a bulk upload to watch
              the circuit breaker trip, chunks defer with exponential backoff, and compensating
              operations log here.
            </p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {compLogs.slice(0, 6).map((log) => (
                <div
                  key={log.id}
                  style={{
                    background: 'var(--eneba-bg-darker)',
                    border: '1px solid var(--eneba-border)',
                    borderRadius: 6,
                    padding: '10px 12px',
                    fontSize: '0.82rem',
                    display: 'flex',
                    justifyContent: 'space-between',
                    gap: 12,
                    flexWrap: 'wrap',
                  }}
                >
                  <div>
                    <span className="pill" style={{ background: 'rgba(250, 211, 24, 0.16)', color: '#fad318', marginRight: 8 }}>
                      {log.action}
                    </span>
                    <span className="muted">{log.reason}</span>
                  </div>
                  <span className="muted" style={{ fontSize: '0.76rem' }}>
                    {new Date(log.created_at).toLocaleTimeString()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Seller Active Offers Table */}
      <div className="surface-card" style={{ marginTop: 24 }}>
        <h2 style={{ fontSize: '1.2rem', marginBottom: 14 }}>Your Listed Offers ({offers.length})</h2>
        {offers.length === 0 ? (
          <p className="muted" style={{ fontSize: '0.9rem' }}>
            Upload a CSV of digital keys above and your offers will automatically appear here and on
            the public marketplace!
          </p>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="seller-table">
              <thead>
                <tr>
                  <th>Product</th>
                  <th>Region</th>
                  <th>Price</th>
                  <th>Available Keys</th>
                  <th>Sold</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {offers.map((offer) => (
                  <tr key={offer.id}>
                    <td>
                      <Link
                        to={`/product/${offer.product_slug}`}
                        style={{ color: 'var(--eneba-yellow)', fontWeight: 600 }}
                      >
                        {offer.product_name}
                      </Link>
                    </td>
                    <td>
                      <span className="pill pill-region">{offer.region_code}</span>
                    </td>
                    <td style={{ fontWeight: 700 }}>€{offer.price.toFixed(2)}</td>
                    <td style={{ color: 'var(--eneba-green)', fontWeight: 700 }}>
                      {offer.available_keys.toLocaleString()}
                    </td>
                    <td>{offer.sold_keys.toLocaleString()}</td>
                    <td>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: 'var(--eneba-green)' }}>
                        <CheckCircle2 size={14} /> Active
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
