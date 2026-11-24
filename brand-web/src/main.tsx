import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';

/* =========================================================================
   TYPES
   ========================================================================= */

type BrandSummary = { id: string; name: string; location: string; managed: boolean };

type AssetCategory = 'logo' | 'photo' | 'model' | 'element' | 'font' | 'video' | 'other';

type Asset = {
  path: string;
  url: string;
  type: string;
  name: string;
  size: number;
  sizeFormatted: string;
  category: AssetCategory;
  mtime: number;
};

type Toast = {
  id: string;
  tone: 'success' | 'error' | 'info';
  title?: string;
  message: string;
  duration?: number;
};

type ViewTab = 'overview' | 'identity' | 'library' | 'automation';
type SortOption = 'newest' | 'oldest' | 'name-asc' | 'name-desc' | 'size-desc' | 'size-asc';
type FormatFilter = 'all' | 'image' | 'video' | 'vector' | 'font';

const imagePattern = /^image\//;
const videoPattern = /^video\//;

const LUXURY_PALETTE_PRESETS = [
  { name: 'Royal Zari Gold', hex: '#B8860B', role: 'Royal metallic embroidery accent' },
  { name: 'Crimson Velvet', hex: '#800020', role: 'Rich bridal velvet tone' },
  { name: 'Warm Silk Ivory', hex: '#FAF7F2', role: 'Clean silk canvas background' },
  { name: 'Deep Espresso', hex: '#1C1613', role: 'Primary high-contrast dark text' },
  { name: 'Peacock Teal', hex: '#005F73', role: 'Royal festive jewel accent' },
  { name: 'Gulabi Coral', hex: '#FF6F59', role: 'Vibrant celebratory festive coral' },
  { name: 'Marigold Yellow', hex: '#F4B942', role: 'Haldi & festive celebration accent' },
  { name: 'Terracotta Rust', hex: '#D95D39', role: 'Earthy contemporary chic' },
  { name: 'Sage Olive', hex: '#526E58', role: 'Subtle organic botanical hue' },
  { name: 'Deep Midnight Navy', hex: '#0B132B', role: 'Formal luxury evening wear' },
  { name: 'Peacock Emerald', hex: '#0A5C36', role: 'Rich gemstone heritage green' },
  { name: 'Antique Bronze', hex: '#8C6239', role: 'Subtle metallic border & trim' },
];

/* =========================================================================
   MAIN APP
   ========================================================================= */

function App(): React.JSX.Element {
  const [brands, setBrands] = useState<BrandSummary[]>([]);
  const [selectedId, setSelectedId] = useState('monavi');
  const [config, setConfig] = useState<Record<string, any> | null>(null);
  const [draft, setDraft] = useState('');
  const [assets, setAssets] = useState<Asset[]>([]);
  const [activeView, setActiveView] = useState<ViewTab>('overview');
  const [identityMode, setIdentityMode] = useState<'visual' | 'json'>('visual');

  // Asset Library State
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [formatFilter, setFormatFilter] = useState<FormatFilter>('all');
  const [sortBy, setSortBy] = useState<SortOption>('newest');
  const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid');
  const [query, setQuery] = useState('');
  const [selectedAssetPaths, setSelectedAssetPaths] = useState<Set<string>>(new Set());

  // Workspace & Global UI
  const [brandSearch, setBrandSearch] = useState('');
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [brandToDelete, setBrandToDelete] = useState<string | null>(null);
  const [assetToPreview, setAssetToPreview] = useState<Asset | null>(null);
  const [assetToDelete, setAssetToDelete] = useState<Asset | null>(null);
  const [uploadFolder, setUploadFolder] = useState<'assets' | 'logo' | 'fonts'>('assets');
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [isCommandOpen, setIsCommandOpen] = useState(false);
  const [isAddColorOpen, setIsAddColorOpen] = useState(false);

  // New Brand Form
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
  const productCount = useMemo(
    () => Object.keys(asObject(config?.products)).filter((k) => !k.startsWith('$')).length,
    [config]
  );

  // Deep linking: read URL hash on initial load
  useEffect(() => {
    const parseHash = () => {
      const hash = window.location.hash.replace(/^#/, '');
      if (!hash) return;
      const params = new URLSearchParams(hash);
      const b = params.get('brand');
      const v = params.get('view') as ViewTab | null;
      const c = params.get('filter');
      if (b) setSelectedId(b);
      if (v && ['overview', 'identity', 'library', 'automation'].includes(v)) setActiveView(v);
      if (c) setCategoryFilter(c);
    };
    parseHash();
    window.addEventListener('hashchange', parseHash);
    return () => window.removeEventListener('hashchange', parseHash);
  }, []);

  // Sync state to URL hash
  useEffect(() => {
    const params = new URLSearchParams();
    if (selectedId) params.set('brand', selectedId);
    if (activeView) params.set('view', activeView);
    if (categoryFilter !== 'all') params.set('filter', categoryFilter);
    const newHash = `#${params.toString()}`;
    if (window.location.hash !== newHash) {
      window.history.replaceState(null, '', newHash);
    }
  }, [selectedId, activeView, categoryFilter]);

  // Toast helper
  function addToast(tone: 'success' | 'error' | 'info', message: string, title?: string, duration = 3500) {
    const id = Math.random().toString(36).substring(2, 9);
    setToasts((prev) => [...prev, { id, tone, message, title, duration }]);
    if (duration > 0 && tone !== 'error') {
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, duration);
    }
  }

  function removeToast(id: string) {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }

  // Filtered Assets
  const filteredAssets = useMemo(() => {
    let list = assets.filter((asset) => {
      const matchesQuery =
        !query ||
        asset.path.toLowerCase().includes(query.toLowerCase()) ||
        asset.name.toLowerCase().includes(query.toLowerCase());
      const matchesCategory = categoryFilter === 'all' || asset.category === categoryFilter;

      let matchesFormat = true;
      if (formatFilter === 'image') matchesFormat = imagePattern.test(asset.type);
      else if (formatFilter === 'video') matchesFormat = videoPattern.test(asset.type);
      else if (formatFilter === 'vector') matchesFormat = asset.path.endsWith('.svg');
      else if (formatFilter === 'font') matchesFormat = asset.category === 'font' || /\.(ttf|otf|woff|woff2)$/i.test(asset.path);

      return matchesQuery && matchesCategory && matchesFormat;
    });

    // Sorting
    list = [...list].sort((a, b) => {
      if (sortBy === 'newest') return (b.mtime || 0) - (a.mtime || 0);
      if (sortBy === 'oldest') return (a.mtime || 0) - (b.mtime || 0);
      if (sortBy === 'name-asc') return a.name.localeCompare(b.name);
      if (sortBy === 'name-desc') return b.name.localeCompare(a.name);
      if (sortBy === 'size-desc') return b.size - a.size;
      if (sortBy === 'size-asc') return a.size - b.size;
      return 0;
    });

    return list;
  }, [assets, query, categoryFilter, formatFilter, sortBy]);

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
    setSelectedAssetPaths(new Set());
  }, [selectedId]);

  // Keyboard accessibility
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      // Command palette shortcut
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        setIsCommandOpen((prev) => !prev);
        return;
      }

      // Escape closes open modals
      if (e.key === 'Escape') {
        setIsCreating(false);
        setBrandToDelete(null);
        setAssetToDelete(null);
        setAssetToPreview(null);
        setIsCommandOpen(false);
        setIsAddColorOpen(false);
        return;
      }

      // Left/Right arrow keys for asset preview navigation
      if (assetToPreview) {
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          stepAssetPreview(-1);
        } else if (e.key === 'ArrowRight') {
          e.preventDefault();
          stepAssetPreview(1);
        }
      }
    }

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [assetToPreview, filteredAssets]);

  function stepAssetPreview(direction: number) {
    if (!assetToPreview || filteredAssets.length === 0) return;
    const currentIndex = filteredAssets.findIndex((a) => a.path === assetToPreview.path);
    if (currentIndex === -1) return;
    const nextIndex = (currentIndex + direction + filteredAssets.length) % filteredAssets.length;
    setAssetToPreview(filteredAssets[nextIndex] || null);
  }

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
      addToast('success', 'Brand configuration saved locally to brand.json.', 'Changes Saved');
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
      addToast('success', `Workspace created for "${newBrand.name}".`, 'Brand Created');
    } catch (error) {
      showError(error);
    }
  }

  async function deleteBrand(id: string): Promise<void> {
    try {
      await api(`/api/brands/${id}`, { method: 'DELETE' });
      setBrandToDelete(null);
      addToast('success', `Brand "${id}" removed successfully.`, 'Brand Deleted');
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
      addToast('success', `Asset "${asset.name}" deleted.`, 'Asset Removed');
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
      addToast('success', `${files.length} asset${files.length === 1 ? '' : 's'} added to "${uploadFolder}/".`, 'Upload Complete');
    } catch (error) {
      showError(error);
    }
  }

  function copyPathToClipboard(pathStr: string): void {
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(pathStr).catch(() => {});
    }
    addToast('info', pathStr, 'Path Copied for CLI');
  }

  function copyColorToClipboard(hex: string, name?: string): void {
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(hex).catch(() => {});
    }
    addToast('info', `${name ? name + ': ' : ''}${hex}`, 'HEX Copied');
  }

  function copySelectedPaths(): void {
    if (selectedAssetPaths.size === 0) return;
    const pathsArray = Array.from(selectedAssetPaths);
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(pathsArray.join('\n')).catch(() => {});
    }
    addToast('info', `${pathsArray.length} asset paths copied to clipboard.`, 'Batch Paths Copied');
  }

  function toggleAssetSelection(path: string): void {
    setSelectedAssetPaths((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  }

  function toggleSelectAll(): void {
    if (selectedAssetPaths.size === filteredAssets.length) {
      setSelectedAssetPaths(new Set());
    } else {
      setSelectedAssetPaths(new Set(filteredAssets.map((a) => a.path)));
    }
  }

  function exportBrandKit(): void {
    if (!config) return;
    const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(config, null, 2));
    const dlAnchor = document.createElement('a');
    dlAnchor.setAttribute('href', dataStr);
    dlAnchor.setAttribute('download', `${selectedId}-brand.json`);
    dlAnchor.click();
    addToast('success', `Exported ${selectedId}-brand.json successfully.`, 'Brand Kit Exported');
  }

  function showError(error: unknown): void {
    addToast('error', error instanceof Error ? error.message : 'An error occurred.', 'Operation Failed');
  }

  if (!config) {
    return (
      <main className="loading-screen" role="status">
        <div className="loading-card">
          <div className="spinner" />
          <h2>Brand Web Studio</h2>
          <p>Connecting to local brand workspaces on 127.0.0.1…</p>
        </div>
      </main>
    );
  }

  const visibleBrands = brands.filter((b) => !brandSearch || b.name.toLowerCase().includes(brandSearch.toLowerCase()));

  return (
    <div className="app-shell">
      {/* Toast Notification Container */}
      <div className="toast-container" role="region" aria-label="Notifications">
        {toasts.map((toast) => (
          <div key={toast.id} className={`toast-card toast-${toast.tone} animate-fade-in`} role="alert">
            <span className="toast-icon">
              <Icon name={toast.tone === 'success' ? 'check' : toast.tone === 'error' ? 'alert' : 'spark'} />
            </span>
            <div className="toast-content">
              {toast.title && <strong className="toast-title">{toast.title}</strong>}
              <p className="toast-message">{toast.message}</p>
            </div>
            <button
              type="button"
              className="toast-close-btn"
              onClick={() => removeToast(toast.id)}
              aria-label="Dismiss notification"
            >
              ×
            </button>
          </div>
        ))}
      </div>

      {/* Sidebar Navigation */}
      <aside className="sidebar" aria-label="Brand Web navigation">
        <div className="studio-mark">
          <span className="brand-logo-gem">✦</span>
          <div>
            <strong>Brand Studio</strong>
            <small className="studio-tag">Multi-Brand OS</small>
          </div>
        </div>

        {/* Global Quick Action Bar */}
        <button
          type="button"
          className="command-trigger-btn"
          onClick={() => setIsCommandOpen(true)}
          title="Open Command Palette (Ctrl+K or ⌘K)"
        >
          <Icon name="search" />
          <span>Quick Find…</span>
          <kbd className="kbd-shortcut">⌘K</kbd>
        </button>

        {/* Workspace Switcher */}
        <div className="sidebar-section">
          <div className="sidebar-section-header">
            <p className="sidebar-label">Workspaces ({brands.length})</p>
          </div>

          {brands.length > 3 && (
            <div className="brand-filter-box">
              <input
                type="text"
                className="brand-filter-input"
                placeholder="Filter brands…"
                value={brandSearch}
                onChange={(e) => setBrandSearch(e.target.value)}
              />
            </div>
          )}

          <div className="brand-list" role="listbox" aria-label="Brand Workspaces">
            {visibleBrands.map((brand) => (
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
                  {brand.id === selectedId && <span className="active-pill-pip" />}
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
            <span>+</span> Add New Brand
          </button>
        </div>

        {/* Navigation Links */}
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
            <Icon name="sliders" /> Brand Profile &amp; Tokens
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
            <Icon name="terminal" /> AI Prompt &amp; Command Studio
          </button>
        </nav>

        {/* Security & Local Status Badge */}
        <div className="local-note">
          <Icon name="lock" />
          <span>
            <strong>Local &amp; Offline:</strong> Running on <code>127.0.0.1</code>. Assets live in{' '}
            <code>{selectedId === 'monavi' ? 'brand/ & assets/' : `brands/${selectedId}/`}</code>.
          </span>
        </div>
      </aside>

      {/* Main Content Workspace */}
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
                : 'AI Prompt & Command Studio'}
            </h1>
          </div>
          <div className="top-actions">
            <span className="saved-state" title="Storage Status">
              <i /> {selectedId === 'monavi' ? 'Monavi Primary Boutique' : 'Custom Brand'}
            </span>
            <button className="outline-button" onClick={exportBrandKit} title="Download brand.json configuration">
              <Icon name="download" /> Export JSON
            </button>
            <button className="outline-button" onClick={() => void loadBrand(selectedId)} title="Reload workspace">
              <Icon name="refresh" /> Refresh
            </button>
          </div>
        </header>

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
            onOpenAutomation={() => setActiveView('automation')}
            onSelectAsset={(a) => setAssetToPreview(a)}
            onCopyColor={copyColorToClipboard}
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
            onOpenAddColor={() => setIsAddColorOpen(true)}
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
            formatFilter={formatFilter}
            setFormatFilter={setFormatFilter}
            sortBy={sortBy}
            setSortBy={setSortBy}
            viewMode={viewMode}
            setViewMode={setViewMode}
            categoryCounts={categoryCounts}
            uploadFolder={uploadFolder}
            setUploadFolder={setUploadFolder}
            onUpload={uploadAssets}
            onSelectAsset={(a) => setAssetToPreview(a)}
            onDeleteAsset={(a) => setAssetToDelete(a)}
            onCopyPath={copyPathToClipboard}
            selectedPaths={selectedAssetPaths}
            onToggleSelect={toggleAssetSelection}
            onToggleSelectAll={toggleSelectAll}
            onCopySelectedPaths={copySelectedPaths}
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
            onCopyCommand={(cmd) => {
              if (navigator.clipboard?.writeText) {
                void navigator.clipboard.writeText(cmd).catch(() => {});
              }
              addToast('success', cmd, 'Command Copied to Clipboard');
            }}
          />
        )}
      </section>

      {/* Command Palette Modal */}
      {isCommandOpen && (
        <CommandPaletteModal
          brands={brands}
          assets={assets}
          onClose={() => setIsCommandOpen(false)}
          onSelectBrand={(id) => {
            setSelectedId(id);
            setIsCommandOpen(false);
          }}
          onSelectView={(v) => {
            setActiveView(v);
            setIsCommandOpen(false);
          }}
          onSelectAsset={(a) => {
            setAssetToPreview(a);
            setIsCommandOpen(false);
          }}
          onNewBrand={() => {
            setIsCommandOpen(false);
            setIsCreating(true);
          }}
          onExportKit={() => {
            setIsCommandOpen(false);
            exportBrandKit();
          }}
        />
      )}

      {/* Add Color Modal (Replaces browser prompt) */}
      {isAddColorOpen && (
        <AddColorModal
          onClose={() => setIsAddColorOpen(false)}
          onAddColor={(key, hex, role) => {
            if (!config) return;
            const updated = JSON.parse(JSON.stringify(config));
            if (!updated.colors) updated.colors = {};
            if (!updated.colors.core) updated.colors.core = {};
            updated.colors.core[key] = { hex, role };
            void saveConfigObject(updated);
            setIsAddColorOpen(false);
          }}
        />
      )}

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

      {/* Asset Preview Modal with Next/Previous Step Navigation */}
      {assetToPreview && (
        <AssetPreviewModal
          asset={assetToPreview}
          brandId={selectedId}
          totalCount={filteredAssets.length}
          currentIndex={filteredAssets.findIndex((a) => a.path === assetToPreview.path) + 1}
          onClose={() => setAssetToPreview(null)}
          onNext={() => stepAssetPreview(1)}
          onPrev={() => stepAssetPreview(-1)}
          onDelete={() => {
            const target = assetToPreview;
            setAssetToPreview(null);
            setAssetToDelete(target);
          }}
          onCopyPath={copyPathToClipboard}
        />
      )}
    </div>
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
  onOpenAutomation,
  onSelectAsset,
  onCopyColor,
}: {
  config: Record<string, any>;
  brandName: string;
  wordmark: string;
  colors: { key: string; name: string; hex: string; role: string }[];
  assets: Asset[];
  productCount: number;
  onOpenLibrary: () => void;
  onOpenDetails: () => void;
  onOpenAutomation: () => void;
  onSelectAsset: (a: Asset) => void;
  onCopyColor: (hex: string, name?: string) => void;
}): React.JSX.Element {
  const category = asText(config.category, 'Ethnic & Contemporary Fashion');
  const tagline = asText(config.tagline, 'Bespoke craftsmanship & contemporary aesthetics.');
  const photoCount = assets.filter((a) => imagePattern.test(a.type)).length;
  const videoCount = assets.filter((a) => videoPattern.test(a.type)).length;
  const fontCount = assets.filter((a) => a.category === 'font').length;
  const logoCount = assets.filter((a) => a.category === 'logo').length;

  const [specimenText, setSpecimenText] = useState(
    'Authentic Zari Weaves, Pure Raw Silk, and Bespoke Contemporary Silhouettes.'
  );
  const [specimenSize, setSpecimenSize] = useState<'32' | '24' | '18'>('24');

  // Contrast check
  const inkHex = colors.find((c) => c.key === 'ink')?.hex || '#1C1613';
  const canvasHex = colors.find((c) => c.key === 'canvas')?.hex || '#FAF7F2';
  const contrast = useMemo(() => getContrastRatio(inkHex, canvasHex), [inkHex, canvasHex]);

  // Readiness score
  const readiness = useMemo(() => {
    let score = 0;
    if (colors.length >= 3) score += 25;
    if (assets.length > 0) score += 25;
    if (productCount > 0) score += 25;
    if (config.name && config.wordmark) score += 25;
    return score;
  }, [colors, assets, productCount, config]);

  return (
    <div className="overview animate-fade-in">
      {/* Editorial Bento Hero */}
      <section className="brand-hero">
        <div className="brand-hero-copy">
          <div className="hero-top-badge-row">
            <span className="hero-category-badge">{category}</span>
            <span className={`readiness-pill score-${readiness >= 75 ? 'high' : 'medium'}`}>
              Studio Readiness: {readiness}%
            </span>
          </div>
          <h2>{brandName}</h2>
          <p className="hero-tagline">{tagline}</p>
          <div className="hero-buttons">
            <button className="primary-button" onClick={onOpenDetails}>
              Edit Brand Profile <span>→</span>
            </button>
            <button className="outline-button" onClick={onOpenLibrary}>
              Explore Assets ({assets.length}) <span>↗</span>
            </button>
            <button className="outline-button cta-ghost" onClick={onOpenAutomation}>
              CLI Pipeline <span>⚡</span>
            </button>
          </div>
        </div>

        {/* Interactive Specimen Box */}
        <div className="brand-hero-art" aria-label="Brand Specimen Display">
          <div className="art-card">
            <div className="art-chrome-bar">
              <span className="chrome-dot" />
              <span className="chrome-dot" />
              <span className="chrome-dot" />
              <span className="chrome-title">{brandName.toLowerCase()}.specimen</span>
              <div className="size-selector-strip" role="group" aria-label="Specimen size">
                <button
                  type="button"
                  className={specimenSize === '32' ? 'active' : ''}
                  onClick={() => setSpecimenSize('32')}
                >
                  32
                </button>
                <button
                  type="button"
                  className={specimenSize === '24' ? 'active' : ''}
                  onClick={() => setSpecimenSize('24')}
                >
                  24
                </button>
                <button
                  type="button"
                  className={specimenSize === '18' ? 'active' : ''}
                  onClick={() => setSpecimenSize('18')}
                >
                  18
                </button>
              </div>
            </div>
            <div className="art-card-body">
              <span className="art-meta-label">Identity Wordmark</span>
              <div className="art-wordmark">{wordmark}</div>
              <div
                className="art-specimen-render"
                style={{
                  fontSize: `${specimenSize}px`,
                  fontFamily: asText(asObject(config.typography?.heading)?.family, 'Playfair Display, serif'),
                }}
              >
                {specimenText}
              </div>
              <input
                type="text"
                className="art-specimen-input"
                value={specimenText}
                onChange={(e) => setSpecimenText(e.target.value)}
                placeholder="Type live preview text here…"
                aria-label="Editable specimen text"
              />
              <div className="art-swatches-strip">
                {colors.slice(0, 5).map((c) => (
                  <button
                    key={c.key}
                    type="button"
                    className="art-swatch-chip"
                    onClick={() => onCopyColor(c.hex, c.name)}
                    title={`Click to copy ${c.name}: ${c.hex}`}
                  >
                    <span className="chip-dot" style={{ backgroundColor: c.hex }} />
                    <span className="chip-label">{c.name}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Bento KPI Signals */}
      <section className="signal-row" aria-label="Brand library metrics">
        <div className="signal-item interactive" onClick={onOpenLibrary}>
          <div className="signal-header">
            <strong>{assets.length}</strong>
            <span className="signal-icon-pill">
              <Icon name="image" />
            </span>
          </div>
          <span>Total Brand Assets</span>
          <div className="breakdown-bar" title={`${photoCount} photos, ${videoCount} videos, ${logoCount} logos, ${fontCount} fonts`}>
            <span style={{ width: `${assets.length ? (photoCount / assets.length) * 100 : 0}%`, background: '#2E7D32' }} />
            <span style={{ width: `${assets.length ? (videoCount / assets.length) * 100 : 0}%`, background: '#7B1FA2' }} />
            <span style={{ width: `${assets.length ? (logoCount / assets.length) * 100 : 0}%`, background: '#B8860B' }} />
            <span style={{ width: `${assets.length ? (fontCount / assets.length) * 100 : 0}%`, background: '#1976D2' }} />
          </div>
          <div className="breakdown-legend">
            <span className="legend-item"><span className="legend-dot" style={{ background: '#2E7D32' }} />{photoCount} photos</span>
            <span className="legend-item"><span className="legend-dot" style={{ background: '#7B1FA2' }} />{videoCount} vids</span>
            <span className="legend-item"><span className="legend-dot" style={{ background: '#B8860B' }} />{logoCount} logos</span>
          </div>
        </div>

        <div className="signal-item interactive" onClick={onOpenDetails}>
          <div className="signal-header">
            <strong>{productCount || '0'}</strong>
            <span className="signal-icon-pill">
              <Icon name="spark" />
            </span>
          </div>
          <span>Signature Offerings</span>
          <small className="signal-subtext">{productCount ? `${productCount} active lines` : 'No items added'}</small>
        </div>

        <div className="signal-item interactive" onClick={onOpenDetails}>
          <div className="signal-header">
            <strong className="contrast-num">{contrast.ratio}:1</strong>
            <span className={`wcag-badge wcag-${contrast.rating.toLowerCase().replace(/\s+/g, '-')}`}>
              {contrast.rating}
            </span>
          </div>
          <span>WCAG Contrast Score</span>
          <small className="signal-subtext">Canvas vs Primary Ink</small>
        </div>

        <div className="signal-item interactive" onClick={onOpenAutomation}>
          <div className="signal-header">
            <strong>AI Studio</strong>
            <span className="signal-icon-pill">
              <Icon name="terminal" />
            </span>
          </div>
          <span>AI Prompt &amp; Command Studio</span>
          <small className="signal-subtext">Images, Videos, Film &amp; Audio</small>
        </div>
      </section>

      {/* Overview 2-Column Grid */}
      <div className="overview-grid">
        {/* Left: Recent Assets */}
        <section className="panel asset-preview">
          <div className="section-heading">
            <div>
              <h3>Recent Assets &amp; Media</h3>
              <small className="section-subtext">Latest creative imports and vectors</small>
            </div>
            <button className="text-button" onClick={onOpenLibrary}>
              View all ({assets.length}) <span>→</span>
            </button>
          </div>
          <div className="asset-strip">
            {assets.slice(0, 4).map((asset) => (
              <div key={asset.path} className="asset-card-mini" onClick={() => onSelectAsset(asset)}>
                <AssetThumbnail asset={asset} />
                <div className="mini-card-details">
                  <span className="mini-name" title={asset.name}>
                    {asset.name}
                  </span>
                  <span className="mini-meta">{asset.sizeFormatted}</span>
                </div>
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
            <div>
              <h3>Core Color Palette</h3>
              <small className="section-subtext">Click any swatch to copy HEX code</small>
            </div>
            <button className="text-button" onClick={onOpenDetails}>
              Edit Palette <span>→</span>
            </button>
          </div>

          <div className="swatches-grid">
            {colors.slice(0, 6).map((c) => (
              <div
                key={c.key}
                className="swatch-item interactive"
                onClick={() => onCopyColor(c.hex, c.name)}
                title="Click to copy HEX code"
              >
                <i style={{ backgroundColor: c.hex }} />
                <div className="swatch-info">
                  <div className="swatch-title-row">
                    <strong>{c.name}</strong>
                    <code>{c.hex}</code>
                  </div>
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
              style={{ fontFamily: asText(asObject(config.typography?.heading)?.family, 'Playfair Display, serif') }}
            >
              {wordmark}
            </strong>
            <p
              className="type-body-preview"
              style={{ fontFamily: asText(asObject(config.typography?.body)?.family, 'Montserrat, sans-serif') }}
            >
              Timeless silhouettes, authentic zari embroidery, and pure natural fabrics.
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}

/* =========================================================================
   BRAND PROFILE VIEW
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
  onOpenAddColor,
}: {
  config: Record<string, any>;
  draft: string;
  setDraft: (v: string) => void;
  mode: 'visual' | 'json';
  setMode: (m: 'visual' | 'json') => void;
  isSaving: boolean;
  onSaveConfig: (updated: Record<string, any>) => void;
  onSaveRawJson: () => void;
  onCopyColor: (hex: string, name?: string) => void;
  onOpenAddColor: () => void;
}): React.JSX.Element {
  const [formData, setFormData] = useState<Record<string, any>>(() => JSON.parse(JSON.stringify(config)));
  const [newProductName, setNewProductName] = useState('');
  const [newProductCategory, setNewProductCategory] = useState('');
  const [newProductFabrics, setNewProductFabrics] = useState('');

  useEffect(() => {
    setFormData(JSON.parse(JSON.stringify(config)));
  }, [config]);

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
    const fabricsArr = newProductFabrics
      .split(',')
      .map((f) => f.trim())
      .filter(Boolean);

    setFormData((prev) => {
      const copy = { ...prev };
      if (!copy.products) copy.products = {};
      copy.products[key] = {
        name: newProductName.trim(),
        category: newProductCategory.trim() || 'Festive & Formal',
        fabrics: fabricsArr.length ? fabricsArr : ['Raw Silk', 'Banarasi Brocade'],
      };
      return copy;
    });
    setNewProductName('');
    setNewProductCategory('');
    setNewProductFabrics('');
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

  function prettifyJsonDraft() {
    try {
      const parsed = JSON.parse(draft);
      setDraft(JSON.stringify(parsed, null, 2));
    } catch {
      // Keep invalid JSON as is
    }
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
            <div className="json-action-group">
              <button type="button" className="outline-button" onClick={prettifyJsonDraft}>
                Format JSON
              </button>
              <button className="primary-button" disabled={isSaving} onClick={onSaveRawJson}>
                {isSaving ? 'Saving JSON…' : 'Save JSON File'} <span>↗</span>
              </button>
            </div>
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
                  placeholder="e.g. Monavi Collection"
                />
              </label>
              <label>
                Wordmark
                <input
                  value={formData.wordmark || ''}
                  onChange={(e) => setFormData({ ...formData, wordmark: e.target.value })}
                  placeholder="e.g. MONAVI"
                />
              </label>
            </div>
            <div className="input-row">
              <label>
                Tagline / Slogan
                <input
                  value={formData.tagline || ''}
                  onChange={(e) => setFormData({ ...formData, tagline: e.target.value })}
                  placeholder="Timeless craftsmanship & contemporary elegance"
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

          {/* Section 2: Colors + Live Simulation Card */}
          <div className="form-card">
            <div className="card-header-action">
              <div>
                <h3>Brand Color Palette</h3>
                <small className="section-subtext">Click any swatch to copy HEX code</small>
              </div>
              <button type="button" className="outline-button" onClick={onOpenAddColor}>
                + Add Color
              </button>
            </div>

            {/* Simulated Editorial Social Card Mockup */}
            <div
              className="palette-preview-card"
              style={{
                backgroundColor: previewCanvas,
                color: previewInk,
                border: '1px solid rgba(0,0,0,0.08)',
              }}
            >
              <div className="preview-card-header">
                <span style={{ color: previewAccent, fontWeight: 700, fontSize: 11, letterSpacing: '0.12em' }}>
                  EDITORIAL SIMULATION
                </span>
                <span style={{ fontSize: 11, opacity: 0.7 }}>Canvas: {previewCanvas}</span>
              </div>
              <h4
                style={{
                  margin: '10px 0 6px',
                  fontFamily: asText(asObject(formData.typography?.heading)?.family, 'Playfair Display, serif'),
                  fontSize: '22px',
                }}
              >
                {formData.wordmark || formData.name || 'BRAND WORDMARK'}
              </h4>
              <p style={{ margin: 0, fontSize: 13, opacity: 0.85, lineHeight: 1.5 }}>
                Primary text ({previewInk}) rendered cleanly with optimal editorial hierarchy.
              </p>
              <div style={{ marginTop: 14, display: 'flex', gap: 10, alignItems: 'center' }}>
                <span
                  style={{
                    display: 'inline-block',
                    padding: '8px 18px',
                    borderRadius: 9999,
                    backgroundColor: previewAccent,
                    color: '#ffffff',
                    fontSize: 12,
                    fontWeight: 700,
                    letterSpacing: '0.04em',
                  }}
                >
                  Accent CTA Button ({previewAccent})
                </span>
                <span style={{ fontSize: 11, opacity: 0.65 }}>
                  Zari Gold | Raw Silk | Tailored Fit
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
                        onClick={() => onCopyColor(hex, key)}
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
                <small className="section-subtext">Signature items referenced by campaign and poster creators</small>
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
              <input
                value={newProductFabrics}
                onChange={(e) => setNewProductFabrics(e.target.value)}
                placeholder="Fabrics (comma-separated: Raw Silk, Brocade)"
              />
              <button type="button" className="outline-button" onClick={addProduct}>
                + Add Product
              </button>
            </div>

            <div className="product-chips-list">
              {Object.entries(asObject(formData.products))
                .filter(([key]) => !key.startsWith('$'))
                .map(([key, item]) => {
                const pName = asText(asObject(item).name, key);
                const pCat = asText(asObject(item).category, 'Ethnic Wear');
                const pFabrics = Array.isArray(asObject(item).fabrics)
                  ? asObject(item).fabrics.join(', ')
                  : 'Bespoke tailoring';
                return (
                  <div key={key} className="product-chip">
                    <div className="chip-copy">
                      <strong>{pName}</strong>
                      <small>{pCat} · {pFabrics}</small>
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
                  placeholder="@monavicollection"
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
                  placeholder="New Delhi, India"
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
  formatFilter,
  setFormatFilter,
  sortBy,
  setSortBy,
  viewMode,
  setViewMode,
  categoryCounts,
  uploadFolder,
  setUploadFolder,
  onUpload,
  onSelectAsset,
  onDeleteAsset,
  onCopyPath,
  selectedPaths,
  onToggleSelect,
  onToggleSelectAll,
  onCopySelectedPaths,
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
  formatFilter: FormatFilter;
  setFormatFilter: (f: FormatFilter) => void;
  sortBy: SortOption;
  setSortBy: (s: SortOption) => void;
  viewMode: 'grid' | 'table';
  setViewMode: (v: 'grid' | 'table') => void;
  categoryCounts: Record<string, number>;
  uploadFolder: 'assets' | 'logo' | 'fonts';
  setUploadFolder: (f: 'assets' | 'logo' | 'fonts') => void;
  onUpload: (files: FileList | null) => Promise<void>;
  onSelectAsset: (a: Asset) => void;
  onDeleteAsset: (a: Asset) => void;
  onCopyPath: (p: string) => void;
  selectedPaths: Set<string>;
  onToggleSelect: (path: string) => void;
  onToggleSelectAll: () => void;
  onCopySelectedPaths: () => void;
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
              placeholder="Search filename or path (e.g. saree, logo, font)…"
            />
          </label>
          {query && (
            <button className="clear-search-btn" onClick={() => setQuery('')} aria-label="Clear search">
              ×
            </button>
          )}
        </div>

        <div className="library-controls-cluster">
          {/* Sort Selector */}
          <select
            className="sort-select"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortOption)}
            aria-label="Sort assets by"
          >
            <option value="newest">Sort: Newest First</option>
            <option value="oldest">Sort: Oldest First</option>
            <option value="name-asc">Sort: Name (A → Z)</option>
            <option value="name-desc">Sort: Name (Z → A)</option>
            <option value="size-desc">Sort: Size (Largest)</option>
            <option value="size-asc">Sort: Size (Smallest)</option>
          </select>

          {/* View Mode Toggle */}
          <div className="view-mode-toggle" role="group" aria-label="View layout">
            <button
              type="button"
              className={viewMode === 'grid' ? 'active' : ''}
              onClick={() => setViewMode('grid')}
              title="Grid View"
              aria-label="Switch to Grid View"
            >
              <Icon name="grid" />
            </button>
            <button
              type="button"
              className={viewMode === 'table' ? 'active' : ''}
              onClick={() => setViewMode('table')}
              title="Table View"
              aria-label="Switch to Table View"
            >
              <Icon name="list" />
            </button>
          </div>

          {/* Target Folder Selector */}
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

          {/* File Upload Button */}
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

      {/* Format Filter Bar + Context row */}
      <div className="library-subbar">
        <div className="format-chips">
          <span className="format-label">Format:</span>
          {(['all', 'image', 'video', 'vector', 'font'] as FormatFilter[]).map((f) => (
            <button
              key={f}
              type="button"
              className={`format-chip ${formatFilter === f ? 'active' : ''}`}
              onClick={() => setFormatFilter(f)}
            >
              {f === 'all'
                ? 'All Formats'
                : f === 'image'
                ? 'Images (.jpg, .png)'
                : f === 'video'
                ? 'Videos (.mp4)'
                : f === 'vector'
                ? 'Vectors (.svg)'
                : 'Fonts (.ttf, .otf)'}
            </button>
          ))}
        </div>

        <div className="library-stats-strip">
          <span className="results-badge">
            Showing {assets.length} of {allAssets.length} asset{allAssets.length === 1 ? '' : 's'}
          </span>
          {selectedPaths.size > 0 && (
            <div className="batch-actions-strip">
              <span className="batch-count">{selectedPaths.size} selected</span>
              <button type="button" className="batch-btn" onClick={onCopySelectedPaths}>
                Copy Paths
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Grid or Table Layout */}
      {viewMode === 'grid' ? (
        <div className="asset-grid">
          {assets.map((asset) => {
            const isSelected = selectedPaths.has(asset.path);
            return (
              <article className={`asset-card ${isSelected ? 'is-selected' : ''}`} key={asset.path}>
                <div className="thumb-container" onClick={() => onSelectAsset(asset)}>
                  <AssetThumbnail asset={asset} />
                  <div className={`card-badge category-${asset.category}`}>{asset.category}</div>
                  <button
                    type="button"
                    className="card-select-checkbox"
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleSelect(asset.path);
                    }}
                    title={isSelected ? 'Deselect asset' : 'Select asset'}
                    aria-label={`Select asset ${asset.name}`}
                  >
                    {isSelected ? '✓' : ''}
                  </button>
                </div>
                <div className="card-details">
                  <strong title={asset.name}>{asset.name}</strong>
                  <div className="card-meta">
                    <span className="file-size-badge">{asset.sizeFormatted}</span>
                    <button
                      type="button"
                      className="quick-copy-btn"
                      onClick={() => onCopyPath(asset.path)}
                      title="Copy relative path for CLI commands"
                    >
                      Copy Path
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
            );
          })}

          {assets.length === 0 && (
            <div className="library-empty">
              <Icon name="image" />
              <h3>No assets match your search or filter.</h3>
              <p>Drag and drop a new image, logo, font, or video anywhere on this page to upload.</p>
            </div>
          )}
        </div>
      ) : (
        <div className="table-container">
          <table className="asset-table">
            <thead>
              <tr>
                <th style={{ width: 44 }}>
                  <input
                    type="checkbox"
                    checked={assets.length > 0 && selectedPaths.size === assets.length}
                    onChange={onToggleSelectAll}
                    aria-label="Select all assets"
                  />
                </th>
                <th>Asset Name</th>
                <th>Category</th>
                <th>Format</th>
                <th>File Size</th>
                <th>Last Modified</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {assets.map((asset) => {
                const isSelected = selectedPaths.has(asset.path);
                return (
                  <tr key={asset.path} className={isSelected ? 'row-selected' : ''}>
                    <td>
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => onToggleSelect(asset.path)}
                        aria-label={`Select ${asset.name}`}
                      />
                    </td>
                    <td>
                      <div className="table-asset-cell" onClick={() => onSelectAsset(asset)}>
                        <div className="mini-table-thumb">
                          <AssetThumbnail asset={asset} />
                        </div>
                        <div className="table-asset-copy">
                          <strong>{asset.name}</strong>
                          <code>{asset.path}</code>
                        </div>
                      </div>
                    </td>
                    <td>
                      <span className={`card-badge category-${asset.category}`}>{asset.category}</span>
                    </td>
                    <td>{asset.type}</td>
                    <td>{asset.sizeFormatted}</td>
                    <td>{formatTimestamp(asset.mtime)}</td>
                    <td style={{ textAlign: 'right' }}>
                      <div className="table-actions-cell">
                        <button
                          type="button"
                          className="table-action-btn"
                          onClick={() => onCopyPath(asset.path)}
                          title="Copy relative path"
                        >
                          Copy Path
                        </button>
                        <button
                          type="button"
                          className="table-action-btn"
                          onClick={() => onSelectAsset(asset)}
                          title="Inspect asset"
                        >
                          Inspect
                        </button>
                        <button
                          type="button"
                          className="table-action-btn danger"
                          onClick={() => onDeleteAsset(asset)}
                          title="Delete asset"
                        >
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {assets.length === 0 && (
            <div className="library-empty">
              <Icon name="image" />
              <h3>No assets match your search or filter.</h3>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

/* =========================================================================
   AUTOMATION BRIDGE VIEW
   ========================================================================= */

type PromptModality = 'image' | 'video' | 'film' | 'poster' | 'voice' | 'caption' | 'manager';

type PromptPreset = {
  id: string;
  label: string;
  modality: PromptModality;
  product: string;
  occasion: string;
  environment: string;
  model: string;
  framing: string;
  lighting: string;
  voice: string;
};

const PROMPT_PRESETS: PromptPreset[] = [
  {
    id: 'royal-shaadi',
    label: '👑 Royal Shaadi Duo',
    modality: 'image',
    product: 'sherwani',
    occasion: 'Royal Shaadi Wedding Season',
    environment: 'Sandstone Haveli Courtyard with Jharokhas',
    model: 'Royal Bride & Groom Couple Duo',
    framing: 'Full-Length Standing (Head to Footwear)',
    lighting: 'Directional Morning Haveli Sunlight',
    voice: 'neerja-expressive',
  },
  {
    id: 'diwali-saree',
    label: '🪔 Diwali Banarasi Saree',
    modality: 'video',
    product: 'saree',
    occasion: 'Diwali Festive Celebration',
    environment: 'Palace Archway with Marigold Garlands',
    model: 'Regal Indian Female Model',
    framing: 'Full-Length 3/4 Turn',
    lighting: 'Warm Golden Hour Glow',
    voice: 'swara-hindi',
  },
  {
    id: 'groom-sherwani',
    label: '🤴 Groom Silk Sherwani',
    modality: 'film',
    product: 'sherwani',
    occasion: 'Royal Wedding Reception',
    environment: 'Heritage Palace Marble Verandah',
    model: 'Regal Indian Male Model',
    framing: 'Full-Length Standing',
    lighting: 'Soft Diffused Architectural Light',
    voice: 'prabhat-authoritative',
  },
  {
    id: 'bridal-lehenga',
    label: '💃 Velvet Bridal Lehenga',
    modality: 'image',
    product: 'lehenga',
    occasion: 'Grand Wedding Day Couture',
    environment: 'Regal Haveli Lantern Courtyard',
    model: 'Royal Indian Bride Solo',
    framing: 'Full-Length Flowing Ghera',
    lighting: 'Evening Palace Amber Chandelier',
    voice: 'neerja-expressive',
  },
  {
    id: 'flash-sale-poster',
    label: '🏷️ 20% Off Festive Poster',
    modality: 'poster',
    product: 'kurta-pajama',
    occasion: 'Festive Flash Clearance (20% Off)',
    environment: 'Minimalist Silk Scrim Studio',
    model: 'Mannequin / Flat-Lay',
    framing: 'Poster Arch Layout',
    lighting: 'Clean Commercial Studio Light',
    voice: 'neerja-expressive',
  },
  {
    id: 'boutique-voice',
    label: '🎙️ Hinglish Boutique Host',
    modality: 'voice',
    product: 'anarkali',
    occasion: 'New Festive Collection Launch',
    environment: 'Contemporary Boutique Verandah',
    model: 'Regal Indian Female Model',
    framing: 'Medium Portrait',
    lighting: 'Natural Daylight',
    voice: 'neerja-expressive',
  },
];

function AutomationBridge({
  brandId,
  brandName,
  config,
  assets,
  onCopyCommand,
}: {
  brandId: string;
  brandName: string;
  config: Record<string, any>;
  assets: Asset[];
  onCopyCommand: (cmd: string, title?: string) => void;
}): React.JSX.Element {
  const isMonavi = brandId === 'monavi';
  const products = useMemo(
    () => Object.keys(asObject(config?.products)).filter((p) => !p.startsWith('$')),
    [config]
  );

  const [modality, setModality] = useState<PromptModality>('image');
  const [selectedProduct, setSelectedProduct] = useState(products[0] || 'kurta-pajama');
  const [occasion, setOccasion] = useState('Royal Shaadi Wedding Season');
  const [environment, setEnvironment] = useState('Sandstone Haveli Courtyard with Jharokhas');
  const [modelCasting, setModelCasting] = useState('Royal Bride & Groom Couple Duo');
  const [framing, setFraming] = useState('Full-Length Standing (Head to Footwear)');
  const [lighting, setLighting] = useState('Directional Morning Haveli Sunlight');
  const [targetPlatform, setTargetPlatform] = useState('instagram,facebook,whatsapp');
  const [videoDuration, setVideoDuration] = useState('recommended');
  const [voiceProfile, setVoiceProfile] = useState('neerja-expressive');
  const [customNotes, setCustomNotes] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    if (products.length > 0 && (!selectedProduct || selectedProduct.startsWith('$') || !products.includes(selectedProduct))) {
      setSelectedProduct(products[0]);
    }
  }, [products, selectedProduct]);

  function handleCopy(text: string, title: string, key: string) {
    onCopyCommand(text, title);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  }

  function applyPreset(preset: PromptPreset) {
    setModality(preset.modality);
    if (products.includes(preset.product)) {
      setSelectedProduct(preset.product);
    } else if (products.length > 0) {
      setSelectedProduct(products[0]);
    }
    setOccasion(preset.occasion);
    setEnvironment(preset.environment);
    setModelCasting(preset.model);
    setFraming(preset.framing);
    setLighting(preset.lighting);
    setVoiceProfile(preset.voice);
  }

  const productData = asObject(config?.products?.[selectedProduct]);
  const selectedProductName = asText(
    productData?.name,
    selectedProduct.replace(/-/g, ' ')
  );
  const rawAttrs = Array.isArray(productData?.attrs)
    ? productData.attrs
    : ['Raw Silk', 'Antique Zari', 'Tailored Fit'];
  const attrs = rawAttrs.map((a) => String(a));
  const attrsJoined = attrs.join(' | ');
  const fabric = attrs[0] || 'Pure Raw Silk';
  const embellishment = attrs[1] || 'Antique Zari';
  const cut = attrs[2] || 'Tailored Cut';
  const hashtags = Array.isArray(productData?.hashtags)
    ? productData.hashtags.join(' ')
    : `#${selectedProduct.replace(/-/g, '')} #MonaviCollection #IndianEthnicWear #WeddingSeason`;

  const slug = `${brandId}-${selectedProduct}`;

  // Prompts
  const chatPrompt = useMemo(() => {
    const extra = customNotes ? ` Special Notes: ${customNotes}.` : '';
    switch (modality) {
      case 'image':
        return `/create-social-content create an on-brand luxury fashion campaign for ${brandName} featuring the ${selectedProductName}. Occasion: ${occasion}. Setting: ${environment}. Model: ${modelCasting}, ${framing}. Lens: 50mm f/2.8 with ${lighting} and shadow scrim. Attrs: "${attrsJoined}".${extra} Generate Instagram feed post (1080x1350), vertical story (1080x1920), and square carousel with high-converting captions.`;
      case 'video':
        return `/fashion-video produce a ${videoDuration === 'recommended' ? '30' : videoDuration}s promotional vertical video reel for ${brandName} ${selectedProductName}. Occasion: ${occasion}. Environment: ${environment}. Model: ${modelCasting}. Voice: ${voiceProfile} in conversational Hinglish. Platforms: ${targetPlatform}.${extra} Ensure 5-scene dynamic storyboard with seamless Ken Burns motion, fabric ripple, and closing brand end-card.`;
      case 'film':
        return `/autonomous-film-direction produce a ${videoDuration === 'recommended' ? '60' : videoDuration}s cinematic promotional fashion film for ${brandName} celebrating ${occasion}. Cast: ${modelCasting} wearing ${selectedProductName}. Setting: ${environment}. Camera optics: 50mm f/2.8, ${lighting}.${extra} Maintain 100% character and garment fidelity across scene cuts with audio ducking at -14dB.`;
      case 'poster':
        return `/create-social-poster create an on-brand ${occasion} promotional poster for ${brandName} featuring "${selectedProductName}". Headline: "${selectedProductName}.". Attribute triplet: "${attrsJoined}". CTA: "DM 'ROYAL' or WhatsApp for Bespoke Fittings".${extra} Deliver as feed, story, and square.`;
      case 'voice':
        return `/ai-human-voice-engine generate expressive boutique voiceover audio for ${brandName} ${selectedProductName}. Voice profile: ${voiceProfile}. Language: Hinglish conversational. Tone: Warm boutique stylist. Script: "Namaste! Yeh ${occasion} lijiye ${brandName} ka bespoke ${selectedProductName}, crafted in pure ${fabric} with ${embellishment}."`;
      case 'caption':
        return `/fashion-copywriting write high-converting Instagram, Facebook and WhatsApp captions for ${brandName} ${selectedProductName}. Occasion: ${occasion}. Garment details: ${attrsJoined}. Include catchy 3-second hook, stylist recommendation, store fitting CTA, and curated hashtags.`;
      case 'manager':
        return `/ai-clothing-business-manager analyze market trends for ${occasion} in India and build an automated campaign schedule to promote ${selectedProductName}. Review competitor pricing, generate daily posts, and prepare PR for owner approval.`;
    }
  }, [modality, brandName, selectedProductName, occasion, environment, modelCasting, framing, lighting, attrsJoined, videoDuration, targetPlatform, voiceProfile, customNotes, fabric, embellishment]);

  const cliCommand = useMemo(() => {
    switch (modality) {
      case 'image':
        return `npm run fashion:image -- --slug ${slug} --query "${brandName} ${selectedProductName} in ${environment}, 50mm f/2.8 lens, ${attrsJoined}, ${lighting}, royal couture campaign"`;
      case 'video':
        return `npm run fashion:video -- --slug ${slug} --query "${brandName} ${selectedProductName} ${occasion}" --duration ${videoDuration} --platforms ${targetPlatform}`;
      case 'film':
        return `npm run film:director -- --slug ${slug}-film --query "${brandName} ${selectedProductName} luxury promotional cinematic film" --duration ${videoDuration === 'recommended' ? '60' : videoDuration} --platforms ${targetPlatform}`;
      case 'poster':
        return `npm run draw:product -- --slug ${slug}-poster --product ${selectedProduct} --occasion ${occasion.toLowerCase().includes('wedding') ? 'wedding' : 'festive'}`;
      case 'voice':
        return `npm run voice:cli -- --sample --text "Namaste! Yeh ${occasion} lijiye ${brandName} ka bespoke ${selectedProductName}, hand-tailored in pure ${fabric} with ${embellishment}." --profile ${voiceProfile}`;
      case 'caption':
        return `npm run render:post -- content/posts/${slug}.json`;
      case 'manager':
        return `npm run manager -- --promote "${selectedProductName}"`;
    }
  }, [modality, slug, brandName, selectedProductName, environment, attrsJoined, lighting, occasion, videoDuration, targetPlatform, selectedProduct, fabric, embellishment, voiceProfile]);

  const diffusionPrompt = useMemo(() => {
    const ar = modality === 'video' || modality === 'film' ? '9:16' : '4:5';
    return `High-fashion luxury editorial campaign photograph of an authentic Indian ${modelCasting.toLowerCase()} wearing an authentic bespoke ${selectedProductName} by ${brandName}. Handcrafted from genuine ${fabric} with fine ${embellishment} embroidery and ${cut}. Model is ${framing.toLowerCase()} with authentic physical contact ground shadows under traditional footwear. Setting: ${environment}. Atmosphere: ${lighting}, natural architectural shadow scrim, raw fabric slub texture, authentic skin pores, commercial luxury editorial lighting, neutral color grading, zero-slop --ar ${ar} --v 6.1 --style raw`;
  }, [modelCasting, selectedProductName, brandName, fabric, embellishment, cut, framing, environment, lighting, modality]);

  const videoMotionPrompt = useMemo(() => {
    return `Vertical 9:16 cinematic editorial fashion video, 4K 30fps. An Indian ${modelCasting.toLowerCase()} wearing ${selectedProductName} in ${environment}. Camera executes a slow, buttery smooth dolly-out at eye-level. The ${fabric} drape ripples gently in a soft breeze, catching ${lighting.toLowerCase()}. Antique ${embellishment} glimmers with authentic metallic sheen. Natural human posture, zero morphing, photorealistic depth of field, steady optical stabilization.`;
  }, [modelCasting, selectedProductName, environment, fabric, lighting, embellishment]);

  const negativePrompt = useMemo(() => {
    return `blurry, 2D vector, cartoon silhouette, block mannequin, white circular head, missing feet, cropped ankles, deformed fingers, extra limbs, bad anatomy, plastic skin, oversaturated, harsh digital noise, text, watermark, CGI look, floating subject, western casual backdrop`;
  }, []);

  const socialCopy = useMemo(() => {
    return `✨ ${occasion}! Step into timeless royalty with Monavi's hand-tailored ${selectedProductName}.\n\n` +
      `🧵 Fabric: ${fabric}\n` +
      `✨ Detailing: ${embellishment}\n` +
      `✂️ Silhouette: ${cut}\n\n` +
      `📍 Visit Monavi Collection boutique or WhatsApp us at +91 98765 43210 for private styling & bespoke fittings.\n\n` +
      `${hashtags}`;
  }, [occasion, selectedProductName, fabric, embellishment, cut, hashtags]);

  const completeBundle = useMemo(() => {
    return `### Monavi Collection — Campaign Prompt Package\n` +
      `**Product:** ${selectedProductName} (${attrsJoined})\n` +
      `**Occasion:** ${occasion}\n` +
      `**Environment:** ${environment}\n\n` +
      `#### 💬 VS Code Chat Agent Prompt\n\`\`\`text\n${chatPrompt}\n\`\`\`\n\n` +
      `#### 💻 Terminal CLI Command\n\`\`\`bash\n${cliCommand}\n\`\`\`\n\n` +
      `#### 🎨 Image Diffusion Prompt (Flux / Midjourney)\n\`\`\`text\n${diffusionPrompt}\n\`\`\`\n\n` +
      `#### 🚫 Negative Prompt\n\`\`\`text\n${negativePrompt}\n\`\`\`\n\n` +
      `#### 📱 Social Media & WhatsApp Copy\n\`\`\`text\n${socialCopy}\n\`\`\`\n`;
  }, [selectedProductName, attrsJoined, occasion, environment, chatPrompt, cliCommand, diffusionPrompt, negativePrompt, socialCopy]);

  return (
    <section className="automation-panel animate-fade-in">
      <div className="editor-intro">
        <div>
          <h2>AI Prompt &amp; Automation Studio</h2>
          <span>
            Engineer high-converting fashion campaigns, photorealistic prompts, neural voiceovers, and terminal commands ready to copy-paste directly into VS Code.
          </span>
        </div>
      </div>

      {/* Main Prompt Studio Box */}
      <div className="prompt-studio-box">
        {/* Modality Tabs */}
        <div className="prompt-modality-bar" role="tablist" aria-label="Prompt Modality">
          <button
            type="button"
            className={`modality-tab-btn ${modality === 'image' ? 'active' : ''}`}
            onClick={() => setModality('image')}
            role="tab"
            aria-selected={modality === 'image'}
          >
            <Icon name="image" /> Campaign Photo
          </button>
          <button
            type="button"
            className={`modality-tab-btn ${modality === 'video' ? 'active' : ''}`}
            onClick={() => setModality('video')}
            role="tab"
            aria-selected={modality === 'video'}
          >
            <Icon name="video" /> Video &amp; Reel
          </button>
          <button
            type="button"
            className={`modality-tab-btn ${modality === 'film' ? 'active' : ''}`}
            onClick={() => setModality('film')}
            role="tab"
            aria-selected={modality === 'film'}
          >
            <Icon name="film" /> Cinematic Film
          </button>
          <button
            type="button"
            className={`modality-tab-btn ${modality === 'poster' ? 'active' : ''}`}
            onClick={() => setModality('poster')}
            role="tab"
            aria-selected={modality === 'poster'}
          >
            <Icon name="poster" /> Marketing Poster
          </button>
          <button
            type="button"
            className={`modality-tab-btn ${modality === 'voice' ? 'active' : ''}`}
            onClick={() => setModality('voice')}
            role="tab"
            aria-selected={modality === 'voice'}
          >
            <Icon name="mic" /> Voiceover Audio
          </button>
          <button
            type="button"
            className={`modality-tab-btn ${modality === 'caption' ? 'active' : ''}`}
            onClick={() => setModality('caption')}
            role="tab"
            aria-selected={modality === 'caption'}
          >
            <Icon name="chat" /> Social Captions
          </button>
          <button
            type="button"
            className={`modality-tab-btn ${modality === 'manager' ? 'active' : ''}`}
            onClick={() => setModality('manager')}
            role="tab"
            aria-selected={modality === 'manager'}
          >
            <Icon name="spark" /> Business Manager
          </button>
        </div>

        {/* 1-Click Quick Presets */}
        <div className="prompt-presets-container">
          <span className="preset-title">⚡ 1-Click Presets:</span>
          {PROMPT_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              className="preset-chip-btn"
              onClick={() => applyPreset(preset)}
              title={`Load preset: ${preset.label}`}
            >
              {preset.label}
            </button>
          ))}
        </div>

        {/* Cockpit Layout: Controls Left, Outputs Right */}
        <div className="prompt-cockpit-grid">
          {/* Controls Panel */}
          <div className="prompt-controls-card">
            <div className="prompt-controls-header">
              <h4>Creative Parameters</h4>
              <span className="badge-tag">{modality.toUpperCase()}</span>
            </div>

            <div className="control-field">
              <label>
                Target Garment / Offering:
                <small style={{ color: 'var(--text-muted)' }}>{attrsJoined}</small>
              </label>
              <select
                value={selectedProduct}
                onChange={(e) => setSelectedProduct(e.target.value)}
              >
                {products.map((p) => (
                  <option key={p} value={p}>
                    {asText(asObject(config?.products?.[p])?.name, p)}
                  </option>
                ))}
              </select>
            </div>

            <div className="control-field">
              <label>Campaign Occasion / Theme:</label>
              <select value={occasion} onChange={(e) => setOccasion(e.target.value)}>
                <option value="Royal Shaadi Wedding Season">Royal Shaadi Wedding Season</option>
                <option value="Diwali Festive Celebration">Diwali Festive Celebration</option>
                <option value="Grand Bridal Day Couture">Grand Bridal Day Couture</option>
                <option value="Contemporary Everyday Luxury">Contemporary Everyday Luxury</option>
                <option value="Festive Flash Clearance (20% Off)">Festive Flash Clearance (20% Off)</option>
                <option value="New Festive Collection Launch">New Festive Collection Launch</option>
              </select>
            </div>

            <div className="control-field">
              <label>Architectural Environment:</label>
              <select value={environment} onChange={(e) => setEnvironment(e.target.value)}>
                <option value="Sandstone Haveli Courtyard with Jharokhas">Sandstone Haveli Courtyard (Jharokhas)</option>
                <option value="Palace Archway with Marigold Garlands">Palace Archway with Marigold Garlands</option>
                <option value="Heritage Palace Marble Verandah">Heritage Palace Marble Verandah</option>
                <option value="Minimalist Silk Scrim Studio">Minimalist Silk Scrim Studio</option>
                <option value="Regal Haveli Lantern Courtyard">Regal Haveli Lantern Courtyard (Evening)</option>
                <option value="Contemporary Luxury Boutique Verandah">Contemporary Luxury Boutique Verandah</option>
              </select>
            </div>

            <div className="control-field">
              <label>Model Casting &amp; Stance:</label>
              <select value={modelCasting} onChange={(e) => setModelCasting(e.target.value)}>
                <option value="Royal Bride & Groom Couple Duo">Royal Bride &amp; Groom Couple Duo</option>
                <option value="Regal Indian Female Model">Regal Indian Female Model</option>
                <option value="Regal Indian Male Model">Regal Indian Male Model</option>
                <option value="Royal Indian Bride Solo">Royal Indian Bride Solo</option>
                <option value="Festive Kids Duo / Solo">Festive Kids Duo / Solo</option>
                <option value="Mannequin / Flat-Lay">Mannequin / Flat-Lay</option>
              </select>
            </div>

            <div className="control-field">
              <label>Framing &amp; Composition:</label>
              <select value={framing} onChange={(e) => setFraming(e.target.value)}>
                <option value="Full-Length Standing (Head to Footwear)">Full-Length Standing (Head to Footwear)</option>
                <option value="Full-Length 3/4 Turn">Full-Length 3/4 Turn</option>
                <option value="Full-Length Flowing Ghera">Full-Length Flowing Ghera</option>
                <option value="Medium Portrait (Waist Up)">Medium Portrait (Waist Up)</option>
                <option value="Close-up Fabric & Embroidery Detail">Close-up Fabric &amp; Embroidery Detail</option>
              </select>
            </div>

            <div className="control-field">
              <label>Directional Lighting:</label>
              <select value={lighting} onChange={(e) => setLighting(e.target.value)}>
                <option value="Directional Morning Haveli Sunlight">Directional Morning Haveli Sunlight</option>
                <option value="Warm Golden Hour Glow">Warm Golden Hour Glow</option>
                <option value="Soft Diffused Architectural Light">Soft Diffused Architectural Light</option>
                <option value="Evening Palace Amber Chandelier">Evening Palace Amber Chandelier</option>
                <option value="Clean Commercial Studio Light">Clean Commercial Studio Light</option>
              </select>
            </div>

            {(modality === 'video' || modality === 'film') && (
              <>
                <div className="control-field">
                  <label>Publish Platforms:</label>
                  <select value={targetPlatform} onChange={(e) => setTargetPlatform(e.target.value)}>
                    <option value="instagram,facebook,whatsapp">All Channels (IG, FB, WhatsApp)</option>
                    <option value="instagram">Instagram Only (Reels &amp; Stories)</option>
                    <option value="facebook">Facebook Only</option>
                    <option value="whatsapp">WhatsApp Status &amp; Broadcast</option>
                  </select>
                </div>

                <div className="control-field">
                  <label>Duration Target:</label>
                  <select value={videoDuration} onChange={(e) => setVideoDuration(e.target.value)}>
                    <option value="recommended">Recommended (Optimal pacing)</option>
                    <option value="15">15 Seconds (Fast hook)</option>
                    <option value="20">20 Seconds (Editorial pacing)</option>
                    <option value="30">30 Seconds (Extended narrative)</option>
                    <option value="60">60 Seconds (Full master film)</option>
                    <option value="max">Platform Maximum Supported</option>
                  </select>
                </div>
              </>
            )}

            {(modality === 'video' || modality === 'film' || modality === 'voice') && (
              <div className="control-field">
                <label>Neural Voice Profile:</label>
                <select value={voiceProfile} onChange={(e) => setVoiceProfile(e.target.value)}>
                  <option value="neerja-expressive">Neerja Expressive (Female Boutique Stylist)</option>
                  <option value="prabhat-authoritative">Prabhat Neural (Male Luxury Couture Narrator)</option>
                  <option value="swara-hindi">Swara Hindi (Female Traditional Hindi Voice)</option>
                  <option value="aravind-warm">Aravind Warm (Male Accessible Store Host)</option>
                </select>
              </div>
            )}

            <div className="control-field">
              <label>Custom Editorial Notes (Optional):</label>
              <input
                type="text"
                value={customNotes}
                onChange={(e) => setCustomNotes(e.target.value)}
                placeholder="e.g. pastel peach accents, antique zari border..."
              />
            </div>
          </div>

          {/* Outputs Stack */}
          <div className="prompt-output-stack">
            {/* Copy Full Package Banner */}
            <div className="bundle-action-banner">
              <div>
                <strong>Complete Multi-Modal Prompt Package</strong>
                <small>Includes VS Code Agent Prompt, Terminal CLI, Diffusion Prompt, Negative Prompt &amp; Captions</small>
              </div>
              <button
                type="button"
                className="bundle-copy-btn"
                onClick={() => handleCopy(completeBundle, 'Complete Prompt Package Copied', 'bundle')}
              >
                {copiedKey === 'bundle' ? 'Copied! ✓' : '📋 Copy All Prompts'}
              </button>
            </div>

            {/* 1. VS Code Chat Agent Prompt */}
            <div className="prompt-card">
              <div className="prompt-card-header">
                <div className="prompt-card-title">
                  <Icon name="chat" />
                  <span>1. VS Code Chat Agent Prompt</span>
                  <span className="prompt-badge badge-chat">Antigravity / Claude Code</span>
                </div>
                <button
                  type="button"
                  className="prompt-copy-btn copy-cmd-btn"
                  onClick={() => handleCopy(chatPrompt, 'Chat Prompt Copied for VS Code Chat', 'chat')}
                >
                  <Icon name="copy" /> {copiedKey === 'chat' ? 'Copied! ✓' : 'Copy Chat Prompt'}
                </button>
              </div>
              <pre className="code-block">{chatPrompt}</pre>
            </div>

            {/* 2. Terminal CLI Command */}
            <div className="prompt-card">
              <div className="prompt-card-header">
                <div className="prompt-card-title">
                  <Icon name="terminal" />
                  <span>2. Terminal CLI Command</span>
                  <span className="prompt-badge badge-cli">Bash / VS Code Terminal</span>
                </div>
                <button
                  type="button"
                  className="prompt-copy-btn copy-cmd-btn"
                  onClick={() => handleCopy(cliCommand, 'Command Copied to Clipboard', 'cli')}
                >
                  <Icon name="copy" /> {copiedKey === 'cli' ? 'Copied! ✓' : 'Copy Command'}
                </button>
              </div>
              <pre className="code-block">{cliCommand}</pre>
            </div>

            {/* 3. Image Diffusion Master Prompt (Flux / Midjourney / SDXL) */}
            <div className="prompt-card">
              <div className="prompt-card-header">
                <div className="prompt-card-title">
                  <Icon name="image" />
                  <span>3. Diffusion Master Prompt</span>
                  <span className="prompt-badge badge-diffusion">Flux / Midjourney / SDXL</span>
                </div>
                <button
                  type="button"
                  className="prompt-copy-btn"
                  onClick={() => handleCopy(diffusionPrompt, 'Diffusion Prompt Copied', 'diffusion')}
                >
                  <Icon name="copy" /> {copiedKey === 'diffusion' ? 'Copied! ✓' : 'Copy Diffusion Prompt'}
                </button>
              </div>
              <pre className="code-block">{diffusionPrompt}</pre>
            </div>

            {/* 4. Video Motion Prompt (when video/film) */}
            {(modality === 'video' || modality === 'film') && (
              <div className="prompt-card">
                <div className="prompt-card-header">
                  <div className="prompt-card-title">
                    <Icon name="video" />
                    <span>4. Video Motion Prompt</span>
                    <span className="prompt-badge badge-motion">Kling / Runway Gen-3 / Luma</span>
                  </div>
                  <button
                    type="button"
                    className="prompt-copy-btn"
                    onClick={() => handleCopy(videoMotionPrompt, 'Video Motion Prompt Copied', 'motion')}
                  >
                    <Icon name="copy" /> {copiedKey === 'motion' ? 'Copied! ✓' : 'Copy Motion Prompt'}
                  </button>
                </div>
                <pre className="code-block">{videoMotionPrompt}</pre>
              </div>
            )}

            {/* 5. Strict Anti-Slop Negative Prompt */}
            <div className="prompt-card">
              <div className="prompt-card-header">
                <div className="prompt-card-title">
                  <Icon name="alert" />
                  <span>5. Strict Anti-Slop Negative Prompt</span>
                  <span className="prompt-badge badge-negative">Banned Artifacts Filter</span>
                </div>
                <button
                  type="button"
                  className="prompt-copy-btn"
                  onClick={() => handleCopy(negativePrompt, 'Negative Prompt Copied', 'negative')}
                >
                  <Icon name="copy" /> {copiedKey === 'negative' ? 'Copied! ✓' : 'Copy Negative Prompt'}
                </button>
              </div>
              <pre className="code-block">{negativePrompt}</pre>
            </div>

            {/* 6. Social Media & WhatsApp Broadcast Copy */}
            <div className="prompt-card">
              <div className="prompt-card-header">
                <div className="prompt-card-title">
                  <Icon name="spark" />
                  <span>6. Social Media &amp; WhatsApp Broadcast Copy</span>
                  <span className="prompt-badge badge-social">Instagram / WhatsApp</span>
                </div>
                <button
                  type="button"
                  className="prompt-copy-btn"
                  onClick={() => handleCopy(socialCopy, 'Social Copy Copied to Clipboard', 'social')}
                >
                  <Icon name="copy" /> {copiedKey === 'social' ? 'Copied! ✓' : 'Copy Social Copy'}
                </button>
              </div>
              <pre className="code-block">{socialCopy}</pre>
            </div>
          </div>
        </div>
      </div>

      {/* Production CLI Reference Cards (Matches existing test selectors) */}
      <div className="cli-generator-box">
        <div className="cli-gen-header">
          <Icon name="spark" />
          <div>
            <h3>Interactive Command Studio</h3>
            <small>Quick reference commands ready for local execution in VS Code terminal.</small>
          </div>
        </div>

        <div className="cli-gen-outputs">
          <div className="cli-snippet-card">
            <div className="snippet-title-row">
              <strong>1. AI Promotional Fashion Video (Reel / Story / Status)</strong>
              <button
                type="button"
                className="copy-cmd-btn"
                onClick={() => onCopyCommand(`npm run fashion:video -- --slug ${slug} --query "${brandName} ${selectedProductName}" --duration ${videoDuration} --platforms ${targetPlatform}`)}
              >
                Copy Command
              </button>
            </div>
            <pre className="code-block">npm run fashion:video -- --slug {slug} --query "{brandName} {selectedProductName}" --duration {videoDuration} --platforms {targetPlatform}</pre>
          </div>

          <div className="cli-snippet-card">
            <div className="snippet-title-row">
              <strong>2. Photorealistic Fashion Campaign Image</strong>
              <button
                type="button"
                className="copy-cmd-btn"
                onClick={() => onCopyCommand(`npm run fashion:image -- --slug ${slug} --query "${brandName} ${selectedProductName} royal couture campaign"`)}
              >
                Copy Command
              </button>
            </div>
            <pre className="code-block">npm run fashion:image -- --slug {slug} --query "{brandName} {selectedProductName} royal couture campaign"</pre>
          </div>

          <div className="cli-snippet-card">
            <div className="snippet-title-row">
              <strong>3. Autonomous AI Film Director (Cinematic Multi-Clip Production)</strong>
              <button
                type="button"
                className="copy-cmd-btn"
                onClick={() => onCopyCommand(`npm run film:director -- --slug ${slug}-film --query "${brandName} ${selectedProductName} luxury promotional cinematic film" --duration 30 --platforms ${targetPlatform}`)}
              >
                Copy Command
              </button>
            </div>
            <pre className="code-block">npm run film:director -- --slug {slug}-film --query "{brandName} {selectedProductName} luxury promotional cinematic film" --duration 30 --platforms {targetPlatform}</pre>
          </div>

          <div className="cli-snippet-card">
            <div className="snippet-title-row">
              <strong>4. Central AI Clothing Business Manager (Strategy &amp; Promotion)</strong>
              <button
                type="button"
                className="copy-cmd-btn"
                onClick={() => onCopyCommand(`npm run manager -- --promote "${selectedProductName}"`)}
              >
                Copy Command
              </button>
            </div>
            <pre className="code-block">npm run manager -- --promote "{selectedProductName}"</pre>
          </div>

          <div className="cli-snippet-card">
            <div className="snippet-title-row">
              <strong>5. Import Authentic Garment Photography</strong>
              <button
                type="button"
                className="copy-cmd-btn"
                onClick={() => onCopyCommand(isMonavi ? `npm run import:photo -- "path/to/raw-photoshoot.jpg" --slug ${selectedProduct}` : `cp "photo.jpg" brands/${brandId}/assets/`)}
              >
                Copy Command
              </button>
            </div>
            <pre className="code-block">{isMonavi ? `npm run import:photo -- "path/to/raw-photoshoot.jpg" --slug ${selectedProduct}` : `cp "photo.jpg" brands/${brandId}/assets/`}</pre>
          </div>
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
            <h3>Environment Diagnostics</h3>
          </div>
          <div className="diagnostics-list">
            <div className="diag-item">
              <span className="diag-label">Active Workspace ID:</span>
              <code>{brandId}</code>
            </div>
            <div className="diag-item">
              <span className="diag-label">Local API Endpoint:</span>
              <code>http://127.0.0.1:4011</code>
            </div>
            <div className="diag-item">
              <span className="diag-label">Available Brand Assets:</span>
              <span>{assets.length} items verified</span>
            </div>
            <div className="diag-item">
              <span className="diag-label">Playwright Testing Engine:</span>
              <span className="diag-status-ok">Installed &amp; Active</span>
            </div>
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
   COMMAND PALETTE MODAL (Ctrl+K / ⌘K)
   ========================================================================= */

function CommandPaletteModal({
  brands,
  assets,
  onClose,
  onSelectBrand,
  onSelectView,
  onSelectAsset,
  onNewBrand,
  onExportKit,
}: {
  brands: BrandSummary[];
  assets: Asset[];
  onClose: () => void;
  onSelectBrand: (id: string) => void;
  onSelectView: (v: ViewTab) => void;
  onSelectAsset: (a: Asset) => void;
  onNewBrand: () => void;
  onExportKit: () => void;
}): React.JSX.Element {
  const [search, setSearch] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const matchingBrands = useMemo(
    () => brands.filter((b) => !search || b.name.toLowerCase().includes(search.toLowerCase())),
    [brands, search]
  );

  const matchingAssets = useMemo(
    () =>
      search
        ? assets.filter(
            (a) => a.name.toLowerCase().includes(search.toLowerCase()) || a.path.toLowerCase().includes(search.toLowerCase())
          ).slice(0, 5)
        : [],
    [assets, search]
  );

  return (
    <div className="modal-backdrop" onClick={onClose} role="presentation">
      <div
        className="command-modal animate-scale-in"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Command Palette"
      >
        <div className="command-search-header">
          <Icon name="search" />
          <input
            ref={inputRef}
            type="text"
            className="command-search-input"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Type a command, workspace, or asset name…"
          />
          <kbd className="command-esc-badge" onClick={onClose}>
            ESC
          </kbd>
        </div>

        <div className="command-results-list">
          {/* Navigation Items */}
          <div className="command-group">
            <span className="command-group-title">Navigation</span>
            <button type="button" className="command-item" onClick={() => onSelectView('overview')}>
              <Icon name="spark" />
              <span>Go to Workspace Overview</span>
            </button>
            <button type="button" className="command-item" onClick={() => onSelectView('identity')}>
              <Icon name="sliders" />
              <span>Go to Brand Profile &amp; Design Tokens</span>
            </button>
            <button type="button" className="command-item" onClick={() => onSelectView('library')}>
              <Icon name="image" />
              <span>Go to Asset Library</span>
            </button>
            <button type="button" className="command-item" onClick={() => onSelectView('automation')}>
              <Icon name="terminal" />
              <span>Go to AI Prompt &amp; Command Studio</span>
            </button>
          </div>

          {/* Quick Actions */}
          <div className="command-group">
            <span className="command-group-title">Actions</span>
            <button type="button" className="command-item" onClick={onNewBrand}>
              <Icon name="spark" />
              <span>Create New Brand Workspace</span>
            </button>
            <button type="button" className="command-item" onClick={onExportKit}>
              <Icon name="download" />
              <span>Export Brand Kit (brand.json)</span>
            </button>
          </div>

          {/* Workspaces */}
          <div className="command-group">
            <span className="command-group-title">Workspaces ({matchingBrands.length})</span>
            {matchingBrands.map((b) => (
              <button
                key={b.id}
                type="button"
                className="command-item"
                onClick={() => onSelectBrand(b.id)}
              >
                <span className="brand-initial mini">{b.name.slice(0, 1)}</span>
                <span>Switch to <strong>{b.name}</strong></span>
              </button>
            ))}
          </div>

          {/* Matching Assets */}
          {matchingAssets.length > 0 && (
            <div className="command-group">
              <span className="command-group-title">Matching Assets</span>
              {matchingAssets.map((a) => (
                <button
                  key={a.path}
                  type="button"
                  className="command-item"
                  onClick={() => onSelectAsset(a)}
                >
                  <Icon name="image" />
                  <div className="command-item-copy">
                    <strong>{a.name}</strong>
                    <small>{a.path}</small>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/* =========================================================================
   ADD COLOR MODAL (Replaces browser prompt)
   ========================================================================= */

function AddColorModal({
  onClose,
  onAddColor,
}: {
  onClose: () => void;
  onAddColor: (key: string, hex: string, role: string) => void;
}): React.JSX.Element {
  const [colorKey, setColorKey] = useState('');
  const [colorHex, setColorHex] = useState('#B8860B');
  const [colorRole, setColorRole] = useState('');

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!colorKey.trim()) return;
    const cleanKey = colorKey.toLowerCase().replace(/[^a-z0-9]/g, '_');
    onAddColor(cleanKey, colorHex, colorRole.trim() || `${colorKey} accent`);
  }

  function pickPreset(preset: { name: string; hex: string; role: string }) {
    setColorKey(preset.name.toLowerCase().replace(/[^a-z0-9]/g, '_'));
    setColorHex(preset.hex);
    setColorRole(preset.role);
  }

  return (
    <div className="modal-backdrop" onClick={onClose} role="presentation">
      <form
        className="modal add-color-modal animate-scale-in"
        onClick={(e) => e.stopPropagation()}
        onSubmit={handleSubmit}
        role="dialog"
        aria-modal="true"
        aria-label="Add Color Token"
      >
        <button type="button" className="modal-close" onClick={onClose} aria-label="Close modal">
          ×
        </button>
        <h2>Add Brand Color Token</h2>
        <span className="modal-subtext">
          Add an authentic brand color token to your palette or pick from curated luxury fashion hues.
        </span>

        {/* Curated Luxury Presets */}
        <div className="preset-swatches-box">
          <span className="preset-label">Curated Indian Luxury &amp; Couture Hues:</span>
          <div className="preset-chips-wrap">
            {LUXURY_PALETTE_PRESETS.map((p) => (
              <button
                key={p.name}
                type="button"
                className="luxury-preset-chip"
                onClick={() => pickPreset(p)}
                title={`${p.name} (${p.hex})`}
              >
                <span className="chip-dot" style={{ backgroundColor: p.hex }} />
                <span>{p.name}</span>
              </button>
            ))}
          </div>
        </div>

        <label>
          Token Key Name:
          <input
            required
            autoFocus
            type="text"
            value={colorKey}
            onChange={(e) => setColorKey(e.target.value)}
            placeholder="e.g. royal_gold, emerald_silk, crimson"
          />
        </label>

        <div className="color-input-twin">
          <label>
            Visual Picker:
            <input
              type="color"
              className="color-picker-input-lg"
              value={colorHex}
              onChange={(e) => setColorHex(e.target.value)}
            />
          </label>
          <label style={{ flex: 1 }}>
            HEX Value:
            <input
              required
              type="text"
              value={colorHex}
              onChange={(e) => setColorHex(e.target.value)}
              placeholder="#B8860B"
            />
          </label>
        </div>

        <label>
          Role / Description:
          <input
            type="text"
            value={colorRole}
            onChange={(e) => setColorRole(e.target.value)}
            placeholder="e.g. Royal zari embroidery and decorative trims"
          />
        </label>

        <div className="modal-actions">
          <button type="button" className="outline-button" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="primary-button">
            Add Color Token <span>+</span>
          </button>
        </div>
      </form>
    </div>
  );
}

/* =========================================================================
   ASSET PREVIEW MODAL WITH STEPPING NAVIGATION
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
  totalCount,
  currentIndex,
  onClose,
  onNext,
  onPrev,
  onDelete,
  onCopyPath,
}: {
  asset: Asset;
  brandId: string;
  totalCount: number;
  currentIndex: number;
  onClose: () => void;
  onNext: () => void;
  onPrev: () => void;
  onDelete: () => void;
  onCopyPath: (p: string) => void;
}): React.JSX.Element {
  const isImage = imagePattern.test(asset.type) || asset.path.endsWith('.svg');
  const isVideo = videoPattern.test(asset.type);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        onPrev();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        onNext();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onPrev, onNext]);

  return (
    <div className="modal-backdrop" onClick={onClose} role="presentation">
      <div
        className="modal preview-modal animate-scale-in"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={`Preview ${asset.name}`}
      >
        <button type="button" className="modal-close" onClick={onClose} aria-label="Close modal">
          ×
        </button>

        {/* Stepper Navigation Controls */}
        <div className="modal-stepper-bar">
          <span className="stepper-counter">
            Asset {currentIndex} of {totalCount}
          </span>
          <div className="stepper-btns">
            <button
              type="button"
              className="stepper-nav-btn"
              onClick={onPrev}
              title="Previous Asset (Left Arrow)"
              aria-label="Previous Asset"
            >
              ← Previous
            </button>
            <button
              type="button"
              className="stepper-nav-btn"
              onClick={onNext}
              title="Next Asset (Right Arrow)"
              aria-label="Next Asset"
            >
              Next →
            </button>
          </div>
        </div>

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
              <strong>Category:</strong> <span className={`card-badge category-${asset.category}`}>{asset.category}</span>
            </div>
            <div>
              <strong>Modified:</strong> {formatTimestamp(asset.mtime)}
            </div>
          </div>

          <div className="preview-modal-actions">
            <button className="primary-button" onClick={() => onCopyPath(asset.path)}>
              Copy Relative Path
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
        className="modal animate-scale-in"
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
        className="modal confirm-modal animate-scale-in"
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

/* =========================================================================
   ICONS
   ========================================================================= */

function Icon({
  name,
}: {
  name:
    | 'spark'
    | 'sliders'
    | 'image'
    | 'lock'
    | 'search'
    | 'play'
    | 'file'
    | 'code'
    | 'upload'
    | 'download'
    | 'check'
    | 'alert'
    | 'grid'
    | 'list'
    | 'refresh'
    | 'video'
    | 'film'
    | 'mic'
    | 'copy'
    | 'terminal'
    | 'chat'
    | 'poster';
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
    grid: (
      <>
        <rect x="3" y="3" width="7" height="7" rx="1" />
        <rect x="14" y="3" width="7" height="7" rx="1" />
        <rect x="14" y="14" width="7" height="7" rx="1" />
        <rect x="3" y="14" width="7" height="7" rx="1" />
      </>
    ),
    list: (
      <>
        <line x1="8" y1="6" x2="21" y2="6" />
        <line x1="8" y1="12" x2="21" y2="12" />
        <line x1="8" y1="18" x2="21" y2="18" />
        <line x1="3" y1="6" x2="3.01" y2="6" />
        <line x1="3" y1="12" x2="3.01" y2="12" />
        <line x1="3" y1="18" x2="3.01" y2="18" />
      </>
    ),
    refresh: (
      <>
        <path d="M21.5 2v6h-6M2.5 22v-6h6M2 11.5a10 10 0 0 1 18.8-4.3M22 12.5a10 10 0 0 1-18.8 4.2" />
      </>
    ),
    video: (
      <>
        <polygon points="23 7 16 12 23 17 23 7" />
        <rect x="1" y="5" width="15" height="14" rx="2" ry="2" />
      </>
    ),
    film: (
      <>
        <rect x="2" y="2" width="20" height="20" rx="2.18" ry="2.18" />
        <line x1="7" y1="2" x2="7" y2="22" />
        <line x1="17" y1="2" x2="17" y2="22" />
        <line x1="2" y1="12" x2="22" y2="12" />
        <line x1="2" y1="7" x2="7" y2="7" />
        <line x1="2" y1="17" x2="7" y2="17" />
        <line x1="17" y1="17" x2="22" y2="17" />
        <line x1="17" y1="7" x2="22" y2="7" />
      </>
    ),
    mic: (
      <>
        <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" />
        <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
        <line x1="12" y1="19" x2="12" y2="23" />
        <line x1="8" y1="23" x2="16" y2="23" />
      </>
    ),
    copy: (
      <>
        <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
        <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
      </>
    ),
    terminal: (
      <>
        <polyline points="4 17 10 11 4 5" />
        <line x1="12" y1="19" x2="20" y2="19" />
      </>
    ),
    chat: (
      <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
    ),
    poster: (
      <>
        <rect x="3" y="3" width="18" height="18" rx="2" />
        <path d="M3 9h18M9 21V9" />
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
   HELPERS & MATHEMATICAL AUDIT
   ========================================================================= */

function asObject(value: unknown): Record<string, any> {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, any>) : {};
}

function asText(value: unknown, fallback: string): string {
  return typeof value === 'string' && value.trim() ? value : fallback;
}

function readColorEntries(
  config: Record<string, any> | null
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

function hexToRgb(hex: string): { r: number; g: number; b: number } | null {
  const clean = hex.replace('#', '');
  if (clean.length === 3) {
    return {
      r: parseInt(clean[0]! + clean[0]!, 16),
      g: parseInt(clean[1]! + clean[1]!, 16),
      b: parseInt(clean[2]! + clean[2]!, 16),
    };
  }
  if (clean.length === 6) {
    return {
      r: parseInt(clean.slice(0, 2), 16),
      g: parseInt(clean.slice(2, 4), 16),
      b: parseInt(clean.slice(4, 6), 16),
    };
  }
  return null;
}

function getLuminance(r: number, g: number, b: number): number {
  const a = [r, g, b].map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * a[0]! + 0.7152 * a[1]! + 0.0722 * a[2]!;
}

function getContrastRatio(hex1: string, hex2: string): { ratio: number; rating: 'AAA' | 'AA' | 'AA Large' | 'Fail' } {
  const rgb1 = hexToRgb(hex1);
  const rgb2 = hexToRgb(hex2);
  if (!rgb1 || !rgb2) return { ratio: 1, rating: 'Fail' };
  const lum1 = getLuminance(rgb1.r, rgb1.g, rgb1.b);
  const lum2 = getLuminance(rgb2.r, rgb2.g, rgb2.b);
  const brightest = Math.max(lum1, lum2);
  const darkest = Math.min(lum1, lum2);
  const ratio = (brightest + 0.05) / (darkest + 0.05);
  const rounded = Math.round(ratio * 10) / 10;
  let rating: 'AAA' | 'AA' | 'AA Large' | 'Fail' = 'Fail';
  if (rounded >= 7) rating = 'AAA';
  else if (rounded >= 4.5) rating = 'AA';
  else if (rounded >= 3) rating = 'AA Large';
  return { ratio: rounded, rating };
}

function formatTimestamp(mtime: number): string {
  if (!mtime) return '—';
  const d = new Date(mtime);
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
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
