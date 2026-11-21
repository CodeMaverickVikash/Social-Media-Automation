import React, { useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';

type BrandSummary = { id: string; name: string; location: string; managed: boolean };
type Asset = {
  path: string;
  url: string;
  type: string;
  name: string;
  size: number;
  sizeFormatted: string;
  category: 'logo' | 'photo' | 'model' | 'element' | 'font' | 'video' | 'other';
  mtime: number;
};
type Notice = { tone: 'success' | 'error'; message: string } | null;

const imagePattern = /^image\//;
const videoPattern = /^video\//;

function App(): React.JSX.Element {
  const [brands, setBrands] = useState<BrandSummary[]>([]);
  const [selectedId, setSelectedId] = useState('monavi');
  const [config, setConfig] = useState<Record<string, any> | null>(null);
  const [draft, setDraft] = useState('');
  const [assets, setAssets] = useState<Asset[]>([]);
  const [activeView, setActiveView] = useState<'overview' | 'identity' | 'library' | 'automation'>('overview');
  const [identityMode, setIdentityMode] = useState<'visual' | 'json'>('visual');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [query, setQuery] = useState('');
  const [notice, setNotice] = useState<Notice>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [brandToDelete, setBrandToDelete] = useState<string | null>(null);
  const [assetToPreview, setAssetToPreview] = useState<Asset | null>(null);
  const [assetToDelete, setAssetToDelete] = useState<Asset | null>(null);
  const [uploadFolder, setUploadFolder] = useState<'assets' | 'logo' | 'fonts'>('assets');
  const [copiedPath, setCopiedPath] = useState<string | null>(null);
  const [copiedColor, setCopiedColor] = useState<string | null>(null);
  const [isDraggingFile, setIsDraggingFile] = useState(false);

  const [newBrand, setNewBrand] = useState({
    name: '',
    id: '',
    category: 'Ethnic & Contemporary Fashion',
    preset: 'couture',
  });

  const selectedBrand = brands.find((brand) => brand.id === selectedId);
  const brandName = asText(config?.name, selectedBrand?.name ?? 'Brand');
  const wordmark = asText(config?.wordmark, brandName.toUpperCase());

  const colorEntries = useMemo(() => readColorEntries(config), [config]);
  const productCount = useMemo(() => Object.keys(asObject(config?.products)).length, [config]);

  const filteredAssets = useMemo(() => {
    return assets.filter((asset) => {
      const matchesQuery =
        !query ||
        asset.path.toLowerCase().includes(query.toLowerCase()) ||
        asset.name.toLowerCase().includes(query.toLowerCase());
      const matchesCategory = categoryFilter === 'all' || asset.category === categoryFilter;
      return matchesQuery && matchesCategory;
    });
  }, [assets, query, categoryFilter]);

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = {
      all: assets.length,
      logo: 0,
      photo: 0,
      model: 0,
      element: 0,
      font: 0,
      video: 0,
      other: 0,
    };
    for (const a of assets) {
      if (counts[a.category] !== undefined) counts[a.category]++;
      else counts.other++;
    }
    return counts;
  }, [assets]);

  // Initial load
  useEffect(() => {
    void loadBrands();
  }, []);

  useEffect(() => {
    if (selectedId) void loadBrand(selectedId);
  }, [selectedId]);

  // Keyboard accessibility: Escape closes any open modal
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setIsCreating(false);
        setBrandToDelete(null);
        setAssetToDelete(null);
        setAssetToPreview(null);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Notice auto-dismiss timer (4 seconds for success notices)
  useEffect(() => {
    if (notice && notice.tone === 'success') {
      const timer = setTimeout(() => setNotice(null), 4000);
      return () => clearTimeout(timer);
    }
  }, [notice]);

  async function api<T>(url: string, options?: RequestInit): Promise<T> {
    const response = await fetch(url, options);
    const payload = (await response.json()) as T & { error?: string };
    if (!response.ok) throw new Error(payload.error ?? 'The local Brand Web request failed.');
    return payload;
  }

  async function loadBrands(nextId?: string): Promise<void> {
    try {
      const result = await api<{ brands: BrandSummary[] }>('/api/brands');
      setBrands(result.brands);
      const preferred = nextId ?? selectedId;
      if (!result.brands.some((brand) => brand.id === preferred)) {
        setSelectedId(result.brands[0]?.id ?? 'monavi');
      }
    } catch (error) {
      showError(error);
    }
  }

  async function loadBrand(id: string): Promise<void> {
    try {
      const [brandResult, assetResult] = await Promise.all([
        api<{ id: string; config: Record<string, any> }>(`/api/brands/${id}`),
        api<{ assets: Asset[] }>(`/api/brands/${id}/assets`),
      ]);
      setConfig(brandResult.config);
      setDraft(JSON.stringify(brandResult.config, null, 2));
      setAssets(assetResult.assets);
      setNotice(null);
    } catch (error) {
      showError(error);
    }
  }

  async function saveConfigObject(newConfig: Record<string, any>): Promise<void> {
    setIsSaving(true);
    try {
      const result = await api<{ config: Record<string, any> }>(`/api/brands/${selectedId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newConfig),
      });
      setConfig(result.config);
      setDraft(JSON.stringify(result.config, null, 2));
      setNotice({ tone: 'success', message: 'Brand configuration saved locally.' });
      await loadBrands(selectedId);
    } catch (error) {
      showError(error);
    } finally {
      setIsSaving(false);
    }
  }

  async function saveRawJson(): Promise<void> {
    let parsed: Record<string, any>;
    try {
      parsed = JSON.parse(draft) as Record<string, any>;
      if (!parsed || Array.isArray(parsed) || typeof parsed !== 'object') {
        throw new Error('Brand configuration must be a valid JSON object.');
      }
    } catch (error) {
      showError(error);
      return;
    }
    await saveConfigObject(parsed);
  }

  async function createBrand(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    try {
      const result = await api<{ id: string }>('/api/brands', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newBrand),
      });
      setIsCreating(false);
      setNewBrand({ name: '', id: '', category: 'Ethnic & Contemporary Fashion', preset: 'couture' });
      await loadBrands(result.id);
      setSelectedId(result.id);
      setActiveView('overview');
      setNotice({
        tone: 'success',
        message: `Workspace created for "${newBrand.name}". You can now upload assets and customize its brand profile.`,
      });
    } catch (error) {
      showError(error);
    }
  }

  async function deleteBrand(id: string): Promise<void> {
    try {
      await api(`/api/brands/${id}`, { method: 'DELETE' });
      setBrandToDelete(null);
      setNotice({ tone: 'success', message: `Brand "${id}" removed successfully.` });
      await loadBrands('monavi');
      setSelectedId('monavi');
    } catch (error) {
      showError(error);
    }
  }

  async function deleteAsset(asset: Asset): Promise<void> {
    try {
      await api(`/api/brands/${selectedId}/assets`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: asset.path }),
      });
      setAssetToDelete(null);
      if (assetToPreview?.path === asset.path) setAssetToPreview(null);
      setNotice({ tone: 'success', message: `Asset "${asset.name}" deleted.` });
      await loadBrand(selectedId);
    } catch (error) {
      showError(error);
    }
  }

  async function uploadAssets(files: FileList | null): Promise<void> {
    if (!files?.length) return;
    try {
      for (const file of Array.from(files)) {
        if (file.size > 25 * 1024 * 1024) throw new Error(`${file.name} is larger than 25 MB.`);
        const base64 = await fileToBase64(file);
        await api(`/api/brands/${selectedId}/assets`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ fileName: file.name, base64, folder: uploadFolder }),
        });
      }
      await loadBrand(selectedId);
      setNotice({
        tone: 'success',
        message: `${files.length} asset${files.length === 1 ? '' : 's'} added to ${uploadFolder} folder.`,
      });
    } catch (error) {
      showError(error);
    }
  }

  function copyPathToClipboard(pathStr: string): void {
    void navigator.clipboard.writeText(pathStr);
    setCopiedPath(pathStr);
    setTimeout(() => setCopiedPath(null), 2200);
  }

  function copyColorToClipboard(hex: string): void {
    void navigator.clipboard.writeText(hex);
    setCopiedColor(hex);
    setTimeout(() => setCopiedColor(null), 1800);
  }

  function exportBrandKit(): void {
    if (!config) return;
    const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(config, null, 2));
    const dlAnchor = document.createElement('a');
    dlAnchor.setAttribute('href', dataStr);
    dlAnchor.setAttribute('download', `${selectedId}-brand.json`);
    dlAnchor.click();
    setNotice({ tone: 'success', message: `Exported ${selectedId}-brand.json successfully.` });
  }

  function showError(error: unknown): void {
    setNotice({ tone: 'error', message: error instanceof Error ? error.message : 'An error occurred.' });
  }

  if (!config) return <main className="loading">Opening your local brand workspaces…</main>;

  return (
    <main className="app-shell">
      {/* Sidebar Navigation */}
      <aside className="sidebar" aria-label="Brand Web navigation">
        <div className="studio-mark">
          <span>BW</span>
          <div>
            <strong>Brand Web Studio</strong>
            <small className="studio-tag">Multi-Brand OS</small>
          </div>
        </div>

        <div className="sidebar-section">
          <div className="sidebar-section-header">
            <p className="sidebar-label">Workspaces ({brands.length})</p>
          </div>
          <div className="brand-list" role="listbox" aria-label="Brand Workspaces">
            {brands.map((brand) => (
              <div key={brand.id} className="brand-item-row">
                <button
                  className={`brand-switcher ${brand.id === selectedId ? 'is-active' : ''}`}
                  onClick={() => setSelectedId(brand.id)}
                  aria-selected={brand.id === selectedId}
                >
                  <span className="brand-initial">{brand.name.slice(0, 1)}</span>
                  <span className="brand-text">
                    <strong>{brand.name}</strong>
                    <small>{brand.id === 'monavi' ? 'Primary Boutique' : 'Custom Workspace'}</small>
                  </span>
                </button>
                {brand.id !== 'monavi' && (
                  <button
                    className="brand-delete-btn"
                    title={`Delete ${brand.name}`}
                    onClick={() => setBrandToDelete(brand.id)}
                    aria-label={`Delete brand ${brand.name}`}
                  >
                    ×
                  </button>
                )}
              </div>
            ))}
          </div>
          <button className="new-brand" onClick={() => setIsCreating(true)} aria-label="Add new brand workspace">
            <span>+</span> Add Other Brand
          </button>
        </div>

        <nav className="main-nav" aria-label="Main Navigation">
          <button
            className={activeView === 'overview' ? 'active' : ''}
            onClick={() => setActiveView('overview')}
            aria-current={activeView === 'overview' ? 'page' : undefined}
          >
            <Icon name="spark" /> Overview
          </button>
          <button
            className={activeView === 'identity' ? 'active' : ''}
            onClick={() => setActiveView('identity')}
            aria-current={activeView === 'identity' ? 'page' : undefined}
          >
            <Icon name="sliders" /> Brand Profile &amp; Colors
          </button>
          <button
            className={activeView === 'library' ? 'active' : ''}
            onClick={() => setActiveView('library')}
            aria-current={activeView === 'library' ? 'page' : undefined}
          >
            <Icon name="image" /> Asset Library <em>{assets.length}</em>
          </button>
          <button
            className={activeView === 'automation' ? 'active' : ''}
            onClick={() => setActiveView('automation')}
            aria-current={activeView === 'automation' ? 'page' : undefined}
          >
            <Icon name="code" /> Automation Bridge
          </button>
        </nav>

        <div className="local-note">
          <Icon name="lock" />
          <span>
            <strong>Local &amp; Secure:</strong> Operating purely offline on <code>127.0.0.1</code>. Assets live in{' '}
            <code>brands/</code> or <code>brand/</code>.
          </span>
        </div>
      </aside>

      {/* Main Workspace Area */}
      <section className="workspace">
        <header className="topbar">
          <div>
            <nav className="breadcrumb" aria-label="Breadcrumb">
              <span>Brands</span> <span>/</span> <strong>{brandName}</strong>
            </nav>
            <h1>
              {activeView === 'overview'
                ? 'Workspace Overview'
                : activeView === 'identity'
                ? 'Brand Profile & Design Tokens'
                : activeView === 'library'
                ? 'Asset Library'
                : 'CLI Automation Bridge'}
            </h1>
          </div>
          <div className="top-actions">
            <span className="saved-state" title="Status">
              <i /> {selectedId === 'monavi' ? 'Monavi Primary' : 'Local Workspace'}
            </span>
            <button className="outline-button" onClick={exportBrandKit} title="Download brand.json configuration">
              <Icon name="download" /> Export Brand Kit (JSON)
            </button>
            <button className="outline-button" onClick={() => void loadBrand(selectedId)} title="Reload workspace">
              Refresh Workspace
            </button>
          </div>
        </header>

        {notice && (
          <div className={`notice ${notice.tone}`} role="alert">
            <div className="notice-content">
              <span className="notice-icon">
                <Icon name={notice.tone === 'success' ? 'check' : 'alert'} />
              </span>
              <span>{notice.message}</span>
            </div>
            <button onClick={() => setNotice(null)} aria-label="Dismiss notice">
              ×
            </button>
          </div>
        )}

        {/* View Routing */}
        {activeView === 'overview' && (
          <Overview
            config={config}
            brandName={brandName}
            wordmark={wordmark}
            colors={colorEntries}
            assets={assets}
            productCount={productCount}
            onOpenLibrary={() => setActiveView('library')}
            onOpenDetails={() => setActiveView('identity')}
            onSelectAsset={(a) => setAssetToPreview(a)}
            onCopyColor={copyColorToClipboard}
            copiedColor={copiedColor}
          />
        )}

        {activeView === 'identity' && (
          <BrandProfileView
            config={config}
            draft={draft}
            setDraft={setDraft}
            mode={identityMode}
            setMode={setIdentityMode}
            isSaving={isSaving}
            onSaveConfig={(updated) => void saveConfigObject(updated)}
            onSaveRawJson={() => void saveRawJson()}
            onCopyColor={copyColorToClipboard}
            copiedColor={copiedColor}
          />
        )}

        {activeView === 'library' && (
          <AssetLibrary
            assets={filteredAssets}
            allAssets={assets}
            query={query}
            setQuery={setQuery}
            categoryFilter={categoryFilter}
            setCategoryFilter={setCategoryFilter}
            categoryCounts={categoryCounts}
            uploadFolder={uploadFolder}
            setUploadFolder={setUploadFolder}
            onUpload={uploadAssets}
            onSelectAsset={(a) => setAssetToPreview(a)}
            onDeleteAsset={(a) => setAssetToDelete(a)}
            onCopyPath={copyPathToClipboard}
            copiedPath={copiedPath}
            brandId={selectedId}
            isDragging={isDraggingFile}
            setIsDragging={setIsDraggingFile}
          />
        )}

        {activeView === 'automation' && (
          <AutomationBridge
            brandId={selectedId}
            brandName={brandName}
            config={config}
            assets={assets}
            onCopy={copyPathToClipboard}
            copiedPath={copiedPath}
          />
        )}
      </section>

      {/* Create Brand Modal */}
      {isCreating && (
        <CreateBrandModal
          brand={newBrand}
          setBrand={setNewBrand}
          onClose={() => setIsCreating(false)}
          onSubmit={createBrand}
        />
      )}

      {/* Delete Brand Confirmation Modal */}
      {brandToDelete && (
        <ConfirmModal
          title={`Delete Brand "${brandToDelete}"?`}
          description="This will permanently delete this brand folder and all its uploaded assets from your local disk. This action cannot be undone."
          confirmLabel="Delete Brand Permanently"
          tone="danger"
          onConfirm={() => void deleteBrand(brandToDelete)}
          onClose={() => setBrandToDelete(null)}
        />
      )}

      {/* Delete Asset Confirmation Modal */}
      {assetToDelete && (
        <ConfirmModal
          title={`Delete "${assetToDelete.name}"?`}
          description={`Are you sure you want to delete "${assetToDelete.path}"? This will remove the file from your local storage.`}
          confirmLabel="Delete Asset"
          tone="danger"
          onConfirm={() => void deleteAsset(assetToDelete)}
          onClose={() => setAssetToDelete(null)}
        />
      )}

      {/* Asset Preview Modal */}
      {assetToPreview && (
        <AssetPreviewModal
          asset={assetToPreview}
          brandId={selectedId}
          onClose={() => setAssetToPreview(null)}
          onDelete={() => {
            const target = assetToPreview;
            setAssetToPreview(null);
            setAssetToDelete(target);
          }}
          onCopyPath={copyPathToClipboard}
          copiedPath={copiedPath}
        />
      )}
    </main>
  );
}

/* =========================================================================
   OVERVIEW VIEW
   ========================================================================= */

function Overview({
  config,
  brandName,
  wordmark,
  colors,
  assets,
  productCount,
  onOpenLibrary,
  onOpenDetails,
  onSelectAsset,
  onCopyColor,
  copiedColor,
}: {
  config: Record<string, any>;
  brandName: string;
  wordmark: string;
  colors: { key: string; name: string; hex: string; role: string }[];
  assets: Asset[];
  productCount: number;
  onOpenLibrary: () => void;
  onOpenDetails: () => void;
  onSelectAsset: (a: Asset) => void;
  onCopyColor: (hex: string) => void;
  copiedColor: string | null;
}): React.JSX.Element {
  const category = asText(config.category, 'Fashion & Lifestyle');
  const tagline = asText(config.tagline, 'Bespoke craftsmanship & contemporary aesthetics.');
  const photoCount = assets.filter((a) => imagePattern.test(a.type)).length;
  const fontCount = assets.filter((a) => a.category === 'font').length;

  const bgGradient = colors[1]?.hex || '#FAF7F2';
  const textColor = colors[0]?.hex || '#1C1613';
  const accentColor = colors[2]?.hex || '#B8860B';

  return (
    <div className="overview animate-fade-in">
      {/* Editorial Bento Hero */}
      <section className="brand-hero">
        <div className="brand-hero-copy">
          <span className="hero-category-badge">{category}</span>
          <h2>{brandName}</h2>
          <p className="hero-tagline">{tagline}</p>
          <div className="hero-buttons">
            <button className="primary-button" onClick={onOpenDetails}>
              Edit Brand Profile <span>→</span>
            </button>
            <button className="outline-button" onClick={onOpenLibrary}>
              View All Assets <span>↗</span>
            </button>
          </div>
        </div>
        <div className="brand-hero-art" aria-hidden="true">
          <div className="art-card">
            <div className="art-chrome-bar">
              <span className="chrome-dot" />
              <span className="chrome-dot" />
              <span className="chrome-dot" />
              <span className="chrome-title">{brandName.toLowerCase()}.specimen</span>
            </div>
            <div className="art-card-body">
              <span className="art-meta-label">Identity Wordmark</span>
              <div className="art-wordmark">{wordmark}</div>
              <div className="art-swatches-strip">
                {colors.slice(0, 4).map((c) => (
                  <div key={c.key} className="art-swatch-chip" title={`${c.name}: ${c.hex}`}>
                    <span className="chip-dot" style={{ backgroundColor: c.hex }} />
                    <span className="chip-label">{c.name}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Metrics Row */}
      <section className="signal-row" aria-label="Brand library metrics">
        <div className="signal-item">
          <strong>{assets.length}</strong>
          <span>Total Brand Assets</span>
        </div>
        <div className="signal-item">
          <strong>{photoCount}</strong>
          <span>High-Res Images</span>
        </div>
        <div className="signal-item">
          <strong>{fontCount}</strong>
          <span>Typography Fonts</span>
        </div>
        <div className="signal-item">
          <strong>{productCount || '—'}</strong>
          <span>{productCount ? 'Catalogue Items' : 'No Products Added'}</span>
        </div>
      </section>

      {/* Overview 2-Column Grid */}
      <div className="overview-grid">
        {/* Left: Recent Assets */}
        <section className="panel asset-preview">
          <div className="section-heading">
            <h3>Recent Assets &amp; Media</h3>
            <button className="text-button" onClick={onOpenLibrary}>
              View all ({assets.length}) <span>→</span>
            </button>
          </div>
          <div className="asset-strip">
            {assets.slice(0, 4).map((asset) => (
              <div key={asset.path} className="asset-card-mini" onClick={() => onSelectAsset(asset)}>
                <AssetThumbnail asset={asset} />
                <span className="mini-name" title={asset.name}>
                  {asset.name}
                </span>
              </div>
            ))}
            {assets.length === 0 && (
              <div className="empty-state">
                <Icon name="image" />
                <p>No assets uploaded yet in this workspace.</p>
                <button className="outline-button" onClick={onOpenLibrary}>
                  Upload First Asset
                </button>
              </div>
            )}
          </div>
        </section>

        {/* Right: Color Swatches & Typography */}
        <section className="panel identity-card">
          <div className="section-heading">
            <h3>Core Color Palette</h3>
            <button className="text-button" onClick={onOpenDetails}>
              Edit Palette <span>→</span>
            </button>
          </div>

          <div className="swatches-grid">
            {colors.slice(0, 6).map((c) => (
              <div
                key={c.key}
                className="swatch-item interactive"
                onClick={() => onCopyColor(c.hex)}
                title="Click to copy HEX code"
              >
                <i style={{ backgroundColor: c.hex }} />
                <div className="swatch-info">
                  <strong>{c.name}</strong>
                  <code>{copiedColor === c.hex ? 'Copied!' : c.hex}</code>
                  <small>{c.role}</small>
                </div>
              </div>
            ))}
          </div>

          {/* Typography Specimen Box */}
          <div className="type-sample-box">
            <div className="type-meta">
              <span>Heading: {asText(asObject(config.typography?.heading)?.family, 'Playfair Display')}</span>
              <span>Body: {asText(asObject(config.typography?.body)?.family, 'Montserrat')}</span>
            </div>
            <strong
              className="type-heading-preview"
              style={{ fontFamily: asText(asObject(config.typography?.heading)?.family, 'StudioDisplay, serif') }}
            >
              {wordmark}
            </strong>
            <p
              className="type-body-preview"
              style={{ fontFamily: asText(asObject(config.typography?.body)?.family, 'StudioSans, sans-serif') }}
            >
              Exquisite craftsmanship, authentic hand-embroidery, and refined contemporary silhouettes.
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}

/* =========================================================================
   BRAND PROFILE VIEW (VISUAL FORM + RAW JSON)
   ========================================================================= */

function BrandProfileView({
  config,
  draft,
  setDraft,
  mode,
  setMode,
  isSaving,
  onSaveConfig,
  onSaveRawJson,
  onCopyColor,
  copiedColor,
}: {
  config: Record<string, any>;
  draft: string;
  setDraft: (v: string) => void;
  mode: 'visual' | 'json';
  setMode: (m: 'visual' | 'json') => void;
  isSaving: boolean;
  onSaveConfig: (updated: Record<string, any>) => void;
  onSaveRawJson: () => void;
  onCopyColor: (hex: string) => void;
  copiedColor: string | null;
}): React.JSX.Element {
  const [formData, setFormData] = useState<Record<string, any>>(() => JSON.parse(JSON.stringify(config)));
  const [newProductName, setNewProductName] = useState('');
  const [newProductCategory, setNewProductCategory] = useState('');

  useEffect(() => {
    setFormData(JSON.parse(JSON.stringify(config)));
  }, [config]);

  // Check if form has unsaved modifications
  const isDirty = useMemo(() => {
    return JSON.stringify(formData) !== JSON.stringify(config);
  }, [formData, config]);

  function handleSaveVisual() {
    onSaveConfig(formData);
  }

  function updateColor(key: string, field: 'hex' | 'role', val: string) {
    setFormData((prev) => {
      const copy = { ...prev };
      if (!copy.colors) copy.colors = {};
      if (!copy.colors.core) copy.colors.core = {};
      if (!copy.colors.core[key]) copy.colors.core[key] = { hex: '#000000', role: '' };
      copy.colors.core[key] = { ...copy.colors.core[key], [field]: val };
      return copy;
    });
  }

  function addColor() {
    const name = prompt('Enter a key name for this new color (e.g. "marigold", "emerald", "neutral"):');
    if (!name) return;
    const cleanKey = name.toLowerCase().replace(/[^a-z0-9]/g, '_');
    setFormData((prev) => {
      const copy = { ...prev };
      if (!copy.colors) copy.colors = {};
      if (!copy.colors.core) copy.colors.core = {};
      copy.colors.core[cleanKey] = { hex: '#B8860B', role: `${name} accent` };
      return copy;
    });
  }

  function removeColor(key: string) {
    setFormData((prev) => {
      const copy = { ...prev };
      if (copy.colors?.core?.[key]) {
        const nextCore = { ...copy.colors.core };
        delete nextCore[key];
        copy.colors.core = nextCore;
      }
      return copy;
    });
  }

  function addProduct() {
    if (!newProductName.trim()) return;
    const key = newProductName.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    setFormData((prev) => {
      const copy = { ...prev };
      if (!copy.products) copy.products = {};
      copy.products[key] = {
        name: newProductName.trim(),
        category: newProductCategory.trim() || 'Festive & Formal',
        fabrics: ['Raw Silk', 'Brocade'],
      };
      return copy;
    });
    setNewProductName('');
    setNewProductCategory('');
  }

  function removeProduct(key: string) {
    setFormData((prev) => {
      const copy = { ...prev };
      if (copy.products?.[key]) {
        const nextProds = { ...copy.products };
        delete nextProds[key];
        copy.products = nextProds;
      }
      return copy;
    });
  }

  // Live preview tokens
  const coreColors = asObject(asObject(formData.colors).core);
  const previewInk = asText(asObject(coreColors.ink)?.hex, '#1C1613');
  const previewCanvas = asText(asObject(coreColors.canvas)?.hex, '#FAF7F2');
  const previewAccent = asText(asObject(coreColors.accent)?.hex, '#B8860B');

  return (
    <section className="editor-panel animate-fade-in">
      <div className="editor-intro">
        <div>
          <h2>Brand Profile &amp; Design Tokens</h2>
          <span>
            Configure brand identity, color tokens, typography, and catalogue offerings. All modifications sync directly with{' '}
            <code>brand.json</code>.
          </span>
        </div>
        <div className="editor-mode-toggle">
          <div className="tab-pills" role="tablist">
            <button
              className={mode === 'visual' ? 'active' : ''}
              onClick={() => setMode('visual')}
              role="tab"
              aria-selected={mode === 'visual'}
            >
              Visual Form
            </button>
            <button
              className={mode === 'json' ? 'active' : ''}
              onClick={() => setMode('json')}
              role="tab"
              aria-selected={mode === 'json'}
            >
              Raw JSON
            </button>
          </div>
          {mode === 'visual' ? (
            <button className="primary-button" disabled={isSaving} onClick={handleSaveVisual}>
              {isSaving ? 'Saving Profile…' : isDirty ? 'Save Profile Changes *' : 'Save Profile Changes'} <span>↗</span>
            </button>
          ) : (
            <button className="primary-button" disabled={isSaving} onClick={onSaveRawJson}>
              {isSaving ? 'Saving JSON…' : 'Save JSON File'} <span>↗</span>
            </button>
          )}
        </div>
      </div>

      {mode === 'visual' ? (
        <div className="visual-form-grid">
          {/* Section 1: General Info */}
          <div className="form-card">
            <h3>Brand Identity</h3>
            <div className="input-row">
              <label>
                Brand Name
                <input
                  value={formData.name || ''}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  placeholder="Brand Name"
                />
              </label>
              <label>
                Wordmark
                <input
                  value={formData.wordmark || ''}
                  onChange={(e) => setFormData({ ...formData, wordmark: e.target.value })}
                  placeholder="BRAND WORDMARK"
                />
              </label>
            </div>
            <div className="input-row">
              <label>
                Tagline / Slogan
                <input
                  value={formData.tagline || ''}
                  onChange={(e) => setFormData({ ...formData, tagline: e.target.value })}
                  placeholder="Timeless elegance & craftsmanship"
                />
              </label>
              <label>
                Category
                <input
                  value={formData.category || ''}
                  onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                  placeholder="Ethnic & Contemporary Fashion"
                />
              </label>
            </div>
          </div>

          {/* Section 2: Colors + Live Preview */}
          <div className="form-card">
            <div className="card-header-action">
              <div>
                <h3>Brand Color Palette</h3>
                <small className="section-subtext">Click any swatch to copy HEX code</small>
              </div>
              <button type="button" className="text-button" onClick={addColor}>
                + Add Color
              </button>
            </div>

            {/* Live Palette Harmonies Preview Card */}
            <div
              className="palette-preview-card"
              style={{
                backgroundColor: previewCanvas,
                color: previewInk,
                border: `1px solid rgba(0,0,0,0.1)`,
              }}
            >
              <div className="preview-card-header">
                <span style={{ color: previewAccent, fontWeight: 700, fontSize: 11, letterSpacing: '0.1em' }}>
                  PALETTE PREVIEW
                </span>
                <span style={{ fontSize: 11, opacity: 0.7 }}>Canvas: {previewCanvas}</span>
              </div>
              <h4
                style={{
                  margin: '8px 0 4px',
                  fontFamily: asText(asObject(formData.typography?.heading)?.family, 'StudioDisplay, serif'),
                }}
              >
                {formData.name || 'Brand Name'} Live Contrast
              </h4>
              <p style={{ margin: 0, fontSize: 12, opacity: 0.85 }}>
                Primary text ({previewInk}) rendered cleanly over the canvas background.
              </p>
              <div style={{ marginTop: 12 }}>
                <span
                  style={{
                    display: 'inline-block',
                    padding: '6px 14px',
                    borderRadius: 4,
                    backgroundColor: previewAccent,
                    color: '#ffffff',
                    fontSize: 11,
                    fontWeight: 700,
                  }}
                >
                  Accent CTA Button ({previewAccent})
                </span>
              </div>
            </div>

            <div className="colors-list">
              {Object.entries(asObject(asObject(formData.colors).core)).map(([key, def]) => {
                const hex = asText(asObject(def).hex, '#000000');
                const role = asText(asObject(def).role, '');
                return (
                  <div key={key} className="color-row">
                    <input
                      type="color"
                      className="color-picker-input"
                      value={hex}
                      onChange={(e) => updateColor(key, 'hex', e.target.value)}
                      title="Pick color visually"
                    />
                    <div className="color-fields">
                      <strong
                        className="color-key interactive"
                        onClick={() => onCopyColor(hex)}
                        title="Click to copy HEX"
                      >
                        {key}
                      </strong>
                      <input
                        type="text"
                        className="hex-input"
                        value={hex}
                        onChange={(e) => updateColor(key, 'hex', e.target.value)}
                        placeholder="#FFFFFF"
                      />
                      <input
                        type="text"
                        className="role-input"
                        placeholder="Color role / description"
                        value={role}
                        onChange={(e) => updateColor(key, 'role', e.target.value)}
                      />
                    </div>
                    <button
                      type="button"
                      className="delete-icon-btn"
                      onClick={() => removeColor(key)}
                      title={`Remove ${key}`}
                      aria-label={`Remove color ${key}`}
                    >
                      ×
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Section 3: Typography */}
          <div className="form-card">
            <h3>Typography Fonts</h3>
            <div className="input-row">
              <label>
                Heading Font Family
                <input
                  value={asObject(asObject(formData.typography).heading).family || ''}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      typography: {
                        ...asObject(formData.typography),
                        heading: { family: e.target.value },
                      },
                    })
                  }
                  placeholder="Playfair Display, Georgia, serif"
                />
              </label>
              <label>
                Body Font Family
                <input
                  value={asObject(asObject(formData.typography).body).family || ''}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      typography: {
                        ...asObject(formData.typography),
                        body: { family: e.target.value },
                      },
                    })
                  }
                  placeholder="Montserrat, Arial, sans-serif"
                />
              </label>
            </div>
          </div>

          {/* Section 4: Product Catalogue Manager */}
          <div className="form-card">
            <div className="card-header-action">
              <div>
                <h3>Product Lines &amp; Offerings</h3>
                <small className="section-subtext">Signature items used by campaign and poster creators</small>
              </div>
            </div>

            <div className="add-product-row">
              <input
                value={newProductName}
                onChange={(e) => setNewProductName(e.target.value)}
                placeholder="Product Name (e.g. Royal Silk Sherwani)"
              />
              <input
                value={newProductCategory}
                onChange={(e) => setNewProductCategory(e.target.value)}
                placeholder="Category (e.g. Wedding Couture)"
              />
              <button type="button" className="outline-button" onClick={addProduct}>
                + Add Product
              </button>
            </div>

            <div className="product-chips-list">
              {Object.entries(asObject(formData.products)).map(([key, item]) => {
                const pName = asText(asObject(item).name, key);
                const pCat = asText(asObject(item).category, 'Ethnic Wear');
                return (
                  <div key={key} className="product-chip">
                    <div className="chip-copy">
                      <strong>{pName}</strong>
                      <small>{pCat}</small>
                    </div>
                    <button
                      type="button"
                      className="delete-chip-btn"
                      onClick={() => removeProduct(key)}
                      title={`Remove ${pName}`}
                      aria-label={`Remove product ${pName}`}
                    >
                      ×
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Section 5: Social & Contact */}
          <div className="form-card">
            <h3>Contact &amp; Social Channels</h3>
            <div className="input-row">
              <label>
                Instagram Handle
                <input
                  value={asObject(formData.contact).instagram || ''}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      contact: { ...asObject(formData.contact), instagram: e.target.value },
                    })
                  }
                  placeholder="@yourbrand"
                />
              </label>
              <label>
                WhatsApp Number
                <input
                  value={asObject(formData.contact).whatsapp || ''}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      contact: { ...asObject(formData.contact), whatsapp: e.target.value },
                    })
                  }
                  placeholder="+91 98765 43210"
                />
              </label>
            </div>
            <div className="input-row">
              <label>
                Store Location / City
                <input
                  value={asObject(formData.contact).location || ''}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      contact: { ...asObject(formData.contact), location: e.target.value },
                    })
                  }
                  placeholder="Mumbai, India"
                />
              </label>
              <label>
                Website / Shop URL
                <input
                  value={asObject(formData.contact).website || ''}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      contact: { ...asObject(formData.contact), website: e.target.value },
                    })
                  }
                  placeholder="https://brand.com"
                />
              </label>
            </div>
          </div>
        </div>
      ) : (
        <div className="json-editor-container">
          <label className="json-label" htmlFor="brand-json">
            Direct <code>brand.json</code> Editor
          </label>
          <textarea
            id="brand-json"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            spellCheck="false"
          />
          <p className="editor-hint">
            Must be valid JSON. Keep core structures like <code>name</code>, <code>colors</code>, and <code>typography</code> for full compatibility.
          </p>
        </div>
      )}
    </section>
  );
}

/* =========================================================================
   ASSET LIBRARY VIEW
   ========================================================================= */

function AssetLibrary({
  assets,
  allAssets,
  query,
  setQuery,
  categoryFilter,
  setCategoryFilter,
  categoryCounts,
  uploadFolder,
  setUploadFolder,
  onUpload,
  onSelectAsset,
  onDeleteAsset,
  onCopyPath,
  copiedPath,
  brandId,
  isDragging,
  setIsDragging,
}: {
  assets: Asset[];
  allAssets: Asset[];
  query: string;
  setQuery: (q: string) => void;
  categoryFilter: string;
  setCategoryFilter: (c: string) => void;
  categoryCounts: Record<string, number>;
  uploadFolder: 'assets' | 'logo' | 'fonts';
  setUploadFolder: (f: 'assets' | 'logo' | 'fonts') => void;
  onUpload: (files: FileList | null) => Promise<void>;
  onSelectAsset: (a: Asset) => void;
  onDeleteAsset: (a: Asset) => void;
  onCopyPath: (p: string) => void;
  copiedPath: string | null;
  brandId: string;
  isDragging: boolean;
  setIsDragging: (d: boolean) => void;
}): React.JSX.Element {
  const categories = [
    { id: 'all', label: 'All Files', count: categoryCounts.all },
    { id: 'logo', label: 'Logos & Marks', count: categoryCounts.logo },
    { id: 'photo', label: 'Photos', count: categoryCounts.photo },
    { id: 'model', label: 'Models', count: categoryCounts.model },
    { id: 'element', label: 'Graphics & Badges', count: categoryCounts.element },
    { id: 'font', label: 'Fonts', count: categoryCounts.font },
    { id: 'video', label: 'Videos', count: categoryCounts.video },
  ];

  function handleDragOver(e: React.DragEvent) {
    e.preventDefault();
    setIsDragging(true);
  }

  function handleDragLeave(e: React.DragEvent) {
    e.preventDefault();
    setIsDragging(false);
  }

  function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      void onUpload(e.dataTransfer.files);
    }
  }

  return (
    <section
      className={`library-panel animate-fade-in ${isDragging ? 'drag-active' : ''}`}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {/* Drag & Drop Visual Overlay */}
      {isDragging && (
        <div className="dropzone-overlay">
          <Icon name="upload" />
          <h3>Drop files here to upload</h3>
          <p>Files will be saved into "{uploadFolder}/"</p>
        </div>
      )}

      {/* Toolbar */}
      <div className="library-toolbar">
        <div className="search-wrap">
          <label className="search">
            <Icon name="search" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by filename or path…"
            />
          </label>
          {query && (
            <button className="clear-search-btn" onClick={() => setQuery('')} aria-label="Clear search">
              ×
            </button>
          )}
        </div>

        <div className="upload-controls">
          <select
            className="folder-select"
            value={uploadFolder}
            onChange={(e) => setUploadFolder(e.target.value as any)}
            title="Upload Target Subfolder"
          >
            <option value="assets">Target: assets/</option>
            <option value="logo">Target: logo/</option>
            <option value="fonts">Target: fonts/</option>
          </select>

          <label className="upload-button" title="Upload files from computer">
            <input
              type="file"
              multiple
              accept="image/*,video/*,.svg,.ttf,.otf,.woff,.woff2,.pdf,.json"
              onChange={(e) => void onUpload(e.target.files)}
            />
            <Icon name="upload" /> Upload Assets <span>+</span>
          </label>
        </div>
      </div>

      {/* Category Pills */}
      <div className="category-pills" role="tablist">
        {categories.map((c) => (
          <button
            key={c.id}
            className={`cat-pill ${categoryFilter === c.id ? 'active' : ''}`}
            onClick={() => setCategoryFilter(c.id)}
            role="tab"
            aria-selected={categoryFilter === c.id}
          >
            {c.label} <em>{c.count}</em>
          </button>
        ))}
      </div>

      {/* Context info */}
      <div className="library-context">
        <div>
          <h2>Repository: {brandId === 'monavi' ? 'brand/ & assets/' : `brands/${brandId}/`}</h2>
        </div>
        <span className="results-badge">
          Showing {assets.length} of {allAssets.length} asset{allAssets.length === 1 ? '' : 's'}
        </span>
      </div>

      {/* Asset Grid */}
      <div className="asset-grid">
        {assets.map((asset) => (
          <article className="asset-card" key={asset.path}>
            <div className="thumb-container" onClick={() => onSelectAsset(asset)}>
              <AssetThumbnail asset={asset} />
              <div className="card-badge">{asset.category}</div>
            </div>
            <div className="card-details">
              <strong title={asset.name}>{asset.name}</strong>
              <div className="card-meta">
                <span>{asset.sizeFormatted}</span>
                <button
                  type="button"
                  className="quick-copy-btn"
                  onClick={() => onCopyPath(asset.path)}
                  title="Copy relative path to clipboard"
                >
                  {copiedPath === asset.path ? 'Copied!' : 'Copy Path'}
                </button>
                <button
                  type="button"
                  className="quick-del-btn"
                  onClick={() => onDeleteAsset(asset)}
                  title="Delete asset"
                  aria-label={`Delete asset ${asset.name}`}
                >
                  Delete
                </button>
              </div>
            </div>
          </article>
        ))}

        {assets.length === 0 && (
          <div className="library-empty">
            <Icon name="image" />
            <h3>No assets match your search or filter.</h3>
            <p>Drag and drop a new image, logo, font, or video anywhere on this page to upload.</p>
          </div>
        )}
      </div>
    </section>
  );
}

/* =========================================================================
   AUTOMATION BRIDGE VIEW
   ========================================================================= */

function AutomationBridge({
  brandId,
  brandName,
  config,
  assets,
  onCopy,
  copiedPath,
}: {
  brandId: string;
  brandName: string;
  config: Record<string, any>;
  assets: Asset[];
  onCopy: (p: string) => void;
  copiedPath: string | null;
}): React.JSX.Element {
  const isMonavi = brandId === 'monavi';

  return (
    <section className="automation-panel animate-fade-in">
      <div className="editor-intro">
        <div>
          <h2>CLI Content Automation Pipeline</h2>
          <span>
            Connect local brand tokens, vectors, and photography directly with the autonomous social media generation CLI scripts.
          </span>
        </div>
      </div>

      <div className="bridge-cards">
        <div className="bridge-card">
          <div className="bridge-header">
            <Icon name="spark" />
            <h3>Brand Storage Structure</h3>
          </div>
          <p>
            {isMonavi
              ? 'Monavi Collection uses the root brand/ directory as its source of truth for tokens and product catalogue.'
              : `Brand "${brandName}" stores all its configuration and assets locally in brands/${brandId}/.`}
          </p>
          <pre className="code-block">
            {isMonavi
              ? `brand/\n  ├── brand.json       (tokens & catalogue)\n  ├── logo/            (vector & PNG marks)\n  ├── elements/        (badges & dividers)\n  └── fonts/           (Playfair & Montserrat)\nassets/\n  ├── photos/          (imported product photography)\n  └── models/          (photorealistic editorial models)`
              : `brands/${brandId}/\n  ├── brand.json       (tokens & catalogue)\n  ├── assets/          (campaign photography & videos)\n  ├── logo/            (brand logos)\n  └── fonts/           (custom brand fonts)`}
          </pre>
        </div>

        <div className="bridge-card">
          <div className="bridge-header">
            <Icon name="code" />
            <h3>CLI Usage &amp; Command Examples</h3>
          </div>
          <p>Use your brand's assets directly in scripts or terminal commands:</p>
          <div className="cli-snippet">
            <span>Import photo into brand workspace:</span>
            <code>
              {isMonavi
                ? `npm run import:photo -- "path/to/photo.jpg" --slug my-post`
                : `cp "photo.jpg" brands/${brandId}/assets/`}
            </code>
          </div>
          <div className="cli-snippet">
            <span>Generate campaign image prompt:</span>
            <code>
              npm run fashion:image -- --slug {brandId}-campaign --query "{brandName} festive royal collection"
            </code>
          </div>
          <div className="cli-snippet">
            <span>Generate promotional fashion video:</span>
            <code>
              npm run fashion:video -- --slug {brandId}-reel --query "{brandName} signature collection" --duration recommended
            </code>
          </div>
        </div>

        <div className="bridge-card full-width">
          <div className="bridge-header">
            <Icon name="sliders" />
            <h3>Active Brand JSON Configuration</h3>
          </div>
          <div className="json-summary-view">
            <pre className="code-block json-pre">{JSON.stringify(config, null, 2)}</pre>
          </div>
        </div>
      </div>
    </section>
  );
}

/* =========================================================================
   MODALS & SUB-COMPONENTS
   ========================================================================= */

function AssetThumbnail({ asset }: { asset: Asset }): React.JSX.Element {
  if (imagePattern.test(asset.type) || asset.path.endsWith('.svg')) {
    return (
      <div className="asset-thumb">
        <img src={asset.url} alt={asset.name} loading="lazy" />
      </div>
    );
  }
  if (videoPattern.test(asset.type)) {
    return (
      <div className="asset-thumb non-image">
        <Icon name="play" />
        <span>VIDEO</span>
      </div>
    );
  }
  return (
    <div className="asset-thumb non-image">
      <Icon name="file" />
      <span>{asset.path.split('.').at(-1)?.toUpperCase() ?? 'FILE'}</span>
    </div>
  );
}

function AssetPreviewModal({
  asset,
  brandId,
  onClose,
  onDelete,
  onCopyPath,
  copiedPath,
}: {
  asset: Asset;
  brandId: string;
  onClose: () => void;
  onDelete: () => void;
  onCopyPath: (p: string) => void;
  copiedPath: string | null;
}): React.JSX.Element {
  const isImage = imagePattern.test(asset.type) || asset.path.endsWith('.svg');
  const isVideo = videoPattern.test(asset.type);

  return (
    <div className="modal-backdrop" onClick={onClose} role="presentation">
      <div
        className="modal preview-modal"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={`Preview ${asset.name}`}
      >
        <button type="button" className="modal-close" onClick={onClose} aria-label="Close modal">
          ×
        </button>

        <div className="modal-preview-display">
          {isImage ? (
            <img src={asset.url} alt={asset.name} className="large-preview-img" />
          ) : isVideo ? (
            <video src={asset.url} controls className="large-preview-video" autoPlay muted loop />
          ) : (
            <div className="generic-file-preview">
              <Icon name="file" />
              <h3>{asset.name}</h3>
              <p>{asset.type}</p>
            </div>
          )}
        </div>

        <div className="modal-preview-meta">
          <p className="breadcrumb">Asset Inspection</p>
          <h2>{asset.name}</h2>
          <div className="meta-list">
            <div>
              <strong>Path:</strong> <code>{asset.path}</code>
            </div>
            <div>
              <strong>Size:</strong> {asset.sizeFormatted} ({asset.size.toLocaleString()} bytes)
            </div>
            <div>
              <strong>Type:</strong> {asset.type}
            </div>
            <div>
              <strong>Category:</strong> {asset.category}
            </div>
          </div>

          <div className="preview-modal-actions">
            <button className="primary-button" onClick={() => onCopyPath(asset.path)}>
              {copiedPath === asset.path ? 'Path Copied!' : 'Copy Relative Path'}
            </button>
            <a href={asset.url} download={asset.name} className="outline-button">
              Download File
            </a>
            <button className="danger-button" onClick={onDelete}>
              Delete Asset
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function CreateBrandModal({
  brand,
  setBrand,
  onClose,
  onSubmit,
}: {
  brand: { name: string; id: string; category: string; preset: string };
  setBrand: (b: { name: string; id: string; category: string; preset: string }) => void;
  onClose: () => void;
  onSubmit: (e: React.FormEvent<HTMLFormElement>) => Promise<void>;
}): React.JSX.Element {
  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <form
        className="modal"
        onSubmit={(e) => void onSubmit(e)}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Create New Brand Workspace"
      >
        <button type="button" className="modal-close" onClick={onClose} aria-label="Close modal">
          ×
        </button>
        <h2>Create Brand Workspace</h2>
        <span>
          Initializes a dedicated local workspace inside <code>brands/{brand.id || '<slug>'}/</code> with independent assets, logo marks, and brand design tokens.
        </span>

        <label>
          Brand Name
          <input
            autoFocus
            required
            value={brand.name}
            onChange={(e) =>
              setBrand({
                ...brand,
                name: e.target.value,
                id: slugify(e.target.value),
              })
            }
            placeholder="e.g. Royal Heritage Couture"
          />
        </label>

        <label>
          Workspace ID (Slug)
          <input
            required
            pattern="[a-z0-9][a-z0-9-]{1,48}"
            value={brand.id}
            onChange={(e) => setBrand({ ...brand, id: slugify(e.target.value) })}
            placeholder="royal-heritage-couture"
          />
          <small>Lowercase letters, numbers, and hyphens only.</small>
        </label>

        <label>
          Category
          <input
            required
            value={brand.category}
            onChange={(e) => setBrand({ ...brand, category: e.target.value })}
            placeholder="Ethnic Couture, Streetwear, Casual, Luxury"
          />
        </label>

        <label>
          Style &amp; Color Preset
          <select
            value={brand.preset}
            onChange={(e) => setBrand({ ...brand, preset: e.target.value })}
            className="preset-select"
          >
            <option value="couture">Royal Indian Couture (Crimson &amp; Zari Gold)</option>
            <option value="minimal">Modern Minimalist (Terracotta, Sage &amp; Slate)</option>
            <option value="festive">Festive Celebrations (Indigo, Coral &amp; Marigold)</option>
            <option value="streetwear">Urban Streetwear (Jet Black, Electric Cyan &amp; Lime)</option>
          </select>
        </label>

        <div className="modal-actions">
          <button type="button" className="outline-button" onClick={onClose}>
            Cancel
          </button>
          <button className="primary-button" type="submit">
            Create Workspace <span>↗</span>
          </button>
        </div>
      </form>
    </div>
  );
}

function ConfirmModal({
  title,
  description,
  confirmLabel,
  tone,
  onConfirm,
  onClose,
}: {
  title: string;
  description: string;
  confirmLabel: string;
  tone: 'danger' | 'warning';
  onConfirm: () => void;
  onClose: () => void;
}): React.JSX.Element {
  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <div
        className="modal confirm-modal"
        onClick={(e) => e.stopPropagation()}
        role="alertdialog"
        aria-modal="true"
        aria-label={title}
      >
        <button type="button" className="modal-close" onClick={onClose} aria-label="Close modal">
          ×
        </button>
        <h2>{title}</h2>
        <span>{description}</span>
        <div className="confirm-buttons">
          <button type="button" className="outline-button" onClick={onClose}>
            Keep Workspace
          </button>
          <button
            type="button"
            className={tone === 'danger' ? 'danger-button' : 'primary-button'}
            onClick={onConfirm}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

function Icon({
  name,
}: {
  name: 'spark' | 'sliders' | 'image' | 'lock' | 'search' | 'play' | 'file' | 'code' | 'upload' | 'download' | 'check' | 'alert';
}): React.JSX.Element {
  const paths: Record<string, React.JSX.Element> = {
    spark: <path d="m12 2 1.6 6.4L20 10l-6.4 1.6L12 18l-1.6-6.4L4 10l6.4-1.6L12 2Z" />,
    check: <polyline points="20 6 9 17 4 12" />,
    alert: (
      <>
        <circle cx="12" cy="12" r="10" />
        <line x1="12" y1="8" x2="12" y2="12" />
        <line x1="12" y1="16" x2="12.01" y2="16" />
      </>
    ),
    sliders: (
      <>
        <path d="M4 7h8M16 7h4M4 17h4M12 17h8" />
        <circle cx="14" cy="7" r="2" />
        <circle cx="10" cy="17" r="2" />
      </>
    ),
    image: (
      <>
        <rect x="3" y="4" width="18" height="16" rx="2" />
        <circle cx="8.5" cy="9" r="1.5" />
        <path d="m21 15-5-5L5 20" />
      </>
    ),
    lock: (
      <>
        <rect x="5" y="10" width="14" height="10" rx="2" />
        <path d="M8 10V7a4 4 0 0 1 8 0v3" />
      </>
    ),
    search: (
      <>
        <circle cx="11" cy="11" r="6" />
        <path d="m16 16 4 4" />
      </>
    ),
    play: <path d="m9 7 7 5-7 5V7Z" />,
    file: (
      <>
        <path d="M6 2h8l4 4v16H6z" />
        <path d="M14 2v5h5" />
      </>
    ),
    code: <path d="m16 18 6-6-6-6M8 6l-6 6 6 6" />,
    upload: (
      <>
        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
        <polyline points="17 8 12 3 7 8" />
        <line x1="12" y1="3" x2="12" y2="15" />
      </>
    ),
    download: (
      <>
        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
        <polyline points="7 10 12 15 17 10" />
        <line x1="12" y1="15" x2="12" y2="3" />
      </>
    ),
  };
  return (
    <svg
      className="icon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[name]}
    </svg>
  );
}

/* =========================================================================
   HELPERS
   ========================================================================= */

function asObject(value: unknown): Record<string, any> {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, any>) : {};
}

function asText(value: unknown, fallback: string): string {
  return typeof value === 'string' && value.trim() ? value : fallback;
}

function readColorEntries(
  config: Record<string, any> | null,
): { key: string; name: string; hex: string; role: string }[] {
  const groups = asObject(asObject(config?.colors).core);
  return Object.entries(groups).flatMap(([key, definition]) => {
    const hex = asText(asObject(definition).hex, '');
    const role = asText(asObject(definition).role, `${key} color`);
    if (/^#[0-9a-f]{6}$/i.test(hex)) {
      return [{ key, name: key.replace(/_/g, ' '), hex, role }];
    }
    return [];
  });
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',').at(-1) ?? '');
    reader.onerror = () => reject(new Error(`Could not read ${file.name}.`));
    reader.readAsDataURL(file);
  });
}

createRoot(document.getElementById('root')!).render(<App />);
