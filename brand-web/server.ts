import { createServer } from 'node:http';
import { mkdir, readdir, readFile, rename, rm, stat, unlink, writeFile } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.PORT) || 4011;
const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;
const staticMode = process.argv.includes('--static');

type Brand = {
  id: string;
  name: string;
  location: string;
  managed: boolean;
};

function isSafeId(value: string): boolean {
  return /^[a-z0-9][a-z0-9-]{1,48}$/.test(value);
}

function brandDirectory(id: string): string {
  if (id === 'monavi') return path.join(ROOT, 'brand');
  return path.join(ROOT, 'brands', id);
}

function brandConfigPath(id: string): string {
  return path.join(brandDirectory(id), 'brand.json');
}

async function readBrand(id: string): Promise<Record<string, unknown>> {
  return JSON.parse(await readFile(brandConfigPath(id), 'utf8')) as Record<string, unknown>;
}

async function discoverBrands(): Promise<Brand[]> {
  const monavi = await readBrand('monavi');
  const brands: Brand[] = [{
    id: 'monavi',
    name: stringValue(monavi.name, 'Monavi Collection'),
    location: 'brand/',
    managed: true,
  }];
  const customRoot = path.join(ROOT, 'brands');
  try {
    for (const entry of await readdir(customRoot, { withFileTypes: true })) {
      if (!entry.isDirectory() || !isSafeId(entry.name)) continue;
      try {
        const config = await readBrand(entry.name);
        brands.push({
          id: entry.name,
          name: stringValue(config.name, entry.name),
          location: `brands/${entry.name}/`,
          managed: true,
        });
      } catch {
        // A folder without a valid brand.json is not a Studio brand yet.
      }
    }
  } catch {
    // The first custom brand will create this folder.
  }
  return brands;
}

function stringValue(value: unknown, fallback: string): string {
  return typeof value === 'string' && value.trim() ? value : fallback;
}

type AssetMeta = {
  path: string;
  url: string;
  type: string;
  name: string;
  size: number;
  sizeFormatted: string;
  category: 'logo' | 'photo' | 'model' | 'element' | 'font' | 'video' | 'other';
  mtime: number;
};

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function categorizeAsset(relativePath: string, mime: string): 'logo' | 'photo' | 'model' | 'element' | 'font' | 'video' | 'other' {
  const lower = relativePath.toLowerCase();
  if (lower.includes('logo') || lower.includes('wordmark') || lower.includes('star-mark')) return 'logo';
  if (lower.includes('model') || lower.includes('models/')) return 'model';
  if (lower.includes('element') || lower.includes('badge') || lower.includes('qr') || lower.includes('divider')) return 'element';
  if (lower.includes('font') || mime.startsWith('font/')) return 'font';
  if (mime.startsWith('video/')) return 'video';
  if (mime.startsWith('image/')) return 'photo';
  return 'other';
}

async function walkAssets(directory: string, baseDirectory: string): Promise<{ relative: string; size: number; mtime: number }[]> {
  let entries;
  try {
    entries = await readdir(directory, { withFileTypes: true });
  } catch {
    return [];
  }
  const collected: { relative: string; size: number; mtime: number }[] = [];
  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue;
    const resolved = path.join(directory, entry.name);
    if (entry.isDirectory()) collected.push(...await walkAssets(resolved, baseDirectory));
    else if (entry.isFile()) {
      try {
        const s = await stat(resolved);
        collected.push({
          relative: path.relative(baseDirectory, resolved).split(path.sep).join('/'),
          size: s.size,
          mtime: Math.round(s.mtimeMs),
        });
      } catch {
        // file unreadable or gone
      }
    }
  }
  return collected;
}

function assetRoots(id: string): { directory: string; prefix: string }[] {
  if (id === 'monavi') {
    return [
      { directory: path.join(ROOT, 'brand', 'logo'), prefix: 'brand/logo' },
      { directory: path.join(ROOT, 'brand', 'elements'), prefix: 'brand/elements' },
      { directory: path.join(ROOT, 'brand', 'mockups'), prefix: 'brand/mockups' },
      { directory: path.join(ROOT, 'brand', 'assets'), prefix: 'brand/assets' },
      { directory: path.join(ROOT, 'brand', 'fonts'), prefix: 'brand/fonts' },
      { directory: path.join(ROOT, 'assets', 'models'), prefix: 'assets/models' },
      { directory: path.join(ROOT, 'assets', 'photos'), prefix: 'assets/photos' },
    ];
  }
  return [
    { directory: path.join(brandDirectory(id), 'assets'), prefix: `brands/${id}/assets` },
    { directory: path.join(brandDirectory(id), 'logo'), prefix: `brands/${id}/logo` },
    { directory: path.join(brandDirectory(id), 'fonts'), prefix: `brands/${id}/fonts` },
  ];
}

function mimeType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  const types: Record<string, string> = {
    '.avif': 'image/avif', '.gif': 'image/gif', '.jpeg': 'image/jpeg', '.jpg': 'image/jpeg',
    '.json': 'application/json', '.mp4': 'video/mp4', '.png': 'image/png', '.svg': 'image/svg+xml',
    '.webp': 'image/webp', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.css': 'text/css', '.js': 'text/javascript', '.html': 'text/html',
  };
  return types[ext] ?? 'application/octet-stream';
}

function sendJson(response: import('node:http').ServerResponse, status: number, body: unknown): void {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(body));
}

async function readRequestBody(request: import('node:http').IncomingMessage): Promise<Buffer> {
  const parts: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    const data = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += data.length;
    if (size > MAX_UPLOAD_BYTES) throw new Error('Upload must be smaller than 25 MB.');
    parts.push(data);
  }
  return Buffer.concat(parts);
}

function sendError(response: import('node:http').ServerResponse, status: number, message: string): void {
  sendJson(response, status, { error: message });
}

async function serveApi(request: import('node:http').IncomingMessage, response: import('node:http').ServerResponse, url: URL): Promise<boolean> {
  if (!url.pathname.startsWith('/api/')) return false;
  const segments = url.pathname.split('/').filter(Boolean);
  const method = request.method ?? 'GET';
  try {
    if (method === 'GET' && url.pathname === '/api/brands') {
      sendJson(response, 200, { brands: await discoverBrands() });
      return true;
    }

    if (segments[1] === 'brands' && isSafeId(segments[2] ?? '')) {
      const id = segments[2] as string;
      if (method === 'GET' && segments.length === 3) {
        sendJson(response, 200, { id, config: await readBrand(id) });
        return true;
      }
      if (method === 'PUT' && segments.length === 3) {
        const config = JSON.parse((await readRequestBody(request)).toString('utf8')) as Record<string, unknown>;
        if (!config || Array.isArray(config) || typeof config !== 'object') {
          sendError(response, 400, 'Brand configuration must be a JSON object.');
          return true;
        }
        const configPath = brandConfigPath(id);
        const tempPath = `${configPath}.brand-web-${Date.now()}.tmp`;
        await writeFile(tempPath, `${JSON.stringify(config, null, 2)}\n`, 'utf8');
        await rename(tempPath, configPath);
        sendJson(response, 200, { id, config });
        return true;
      }
      if (method === 'DELETE' && segments.length === 3) {
        if (id === 'monavi') {
          sendError(response, 400, 'Monavi Collection is the primary protected workspace and cannot be deleted.');
          return true;
        }
        const dir = brandDirectory(id);
        await rm(dir, { recursive: true, force: true });
        sendJson(response, 200, { deleted: id });
        return true;
      }
      if (method === 'GET' && segments[3] === 'assets' && segments.length === 4) {
        const nested = await Promise.all(
          assetRoots(id).map(async ({ directory, prefix }) => {
            const list = await walkAssets(directory, directory);
            return list.map(({ relative, size, mtime }): AssetMeta => {
              const mime = mimeType(relative);
              const fullPath = `${prefix}/${relative}`;
              return {
                path: fullPath,
                url: `/api/file/${encodeURIComponent(fullPath)}`,
                type: mime,
                name: path.basename(relative),
                size,
                sizeFormatted: formatBytes(size),
                category: categorizeAsset(fullPath, mime),
                mtime,
              };
            });
          }),
        );
        const assets: AssetMeta[] = nested.flat();
        sendJson(response, 200, { assets });
        return true;
      }
      if (method === 'DELETE' && segments[3] === 'assets' && segments.length === 4) {
        const body = JSON.parse((await readRequestBody(request)).toString('utf8')) as { path?: unknown };
        const assetPath = typeof body.path === 'string' ? body.path.trim() : '';
        if (!assetPath) {
          sendError(response, 400, 'Asset path is required.');
          return true;
        }
        const safePath = path.resolve(ROOT, assetPath);
        const roots = assetRoots(id).map((r) => r.directory);
        const isPermitted = roots.some((root) => safePath.startsWith(`${root}${path.sep}`) || safePath === root);
        if (!isPermitted) {
          sendError(response, 403, 'Asset is outside this brand workspace.');
          return true;
        }
        if (id === 'monavi' && (assetPath.startsWith('brand/fonts/') || assetPath === 'brand/brand.json' || assetPath === 'brand/tokens.css')) {
          sendError(response, 403, 'Core brand fonts and configuration cannot be deleted.');
          return true;
        }
        try {
          await unlink(safePath);
          sendJson(response, 200, { deleted: assetPath });
        } catch (err) {
          sendError(response, 404, 'Asset file not found on disk.');
        }
        return true;
      }
      if (method === 'POST' && segments[3] === 'assets' && segments.length === 4) {
        const body = JSON.parse((await readRequestBody(request)).toString('utf8')) as { fileName?: unknown; base64?: unknown; folder?: unknown };
        const fileName = typeof body.fileName === 'string' ? path.basename(body.fileName) : '';
        const base64 = typeof body.base64 === 'string' ? body.base64 : '';
        const targetFolder = typeof body.folder === 'string' && ['assets', 'logo', 'fonts'].includes(body.folder) ? body.folder : 'assets';
        if (!fileName || !base64 || !/^[\w.-]+$/.test(fileName)) {
          sendError(response, 400, 'A safe file name and a file are required.');
          return true;
        }
        const data = Buffer.from(base64, 'base64');
        if (!data.length || data.length > MAX_UPLOAD_BYTES) {
          sendError(response, 400, 'Upload must be smaller than 25 MB.');
          return true;
        }
        const subDir = id === 'monavi' ? (targetFolder === 'logo' ? 'brand/logo' : targetFolder === 'fonts' ? 'brand/fonts' : 'brand/assets') : `brands/${id}/${targetFolder}`;
        const destination = path.join(ROOT, subDir, fileName);
        await mkdir(path.dirname(destination), { recursive: true });
        await writeFile(destination, data);
        sendJson(response, 201, { path: `${subDir}/${fileName}` });
        return true;
      }
    }

    if (method === 'POST' && url.pathname === '/api/brands') {
      const payload = JSON.parse((await readRequestBody(request)).toString('utf8')) as { id?: unknown; name?: unknown; category?: unknown; preset?: unknown };
      const id = typeof payload.id === 'string' ? payload.id.trim().toLowerCase() : '';
      const name = typeof payload.name === 'string' ? payload.name.trim() : '';
      if (!isSafeId(id) || !name) {
        sendError(response, 400, 'Use a name and a lowercase URL-safe ID (for example, northstar-fashion).');
        return true;
      }
      const destination = brandDirectory(id);
      try {
        await stat(brandConfigPath(id));
        sendError(response, 409, 'A brand already uses this ID.');
        return true;
      } catch {
        // Config does not exist yet.
      }
      const presetKey = typeof payload.preset === 'string' ? payload.preset : 'couture';
      const presets: Record<string, { colors: Record<string, unknown>; typography: Record<string, unknown> }> = {
        couture: {
          colors: { core: { ink: { hex: '#1C1613', role: 'Deep Espresso' }, canvas: { hex: '#FAF7F2', role: 'Warm Silk Ivory' }, accent: { hex: '#B8860B', role: 'Royal Zari Gold' }, velvet: { hex: '#800020', role: 'Crimson Velvet' } } },
          typography: { heading: { family: 'Playfair Display, Georgia, serif' }, body: { family: 'Montserrat, Arial, sans-serif' } },
        },
        minimal: {
          colors: { core: { ink: { hex: '#111312', role: 'Carbon Slate' }, canvas: { hex: '#F5F5F3', role: 'Editorial Gray' }, accent: { hex: '#D95D39', role: 'Terracotta Rust' }, moss: { hex: '#526E58', role: 'Sage Olive' } } },
          typography: { heading: { family: 'Helvetica Neue, Arial, sans-serif' }, body: { family: 'Inter, sans-serif' } },
        },
        festive: {
          colors: { core: { ink: { hex: '#1D192B', role: 'Royal Indigo' }, canvas: { hex: '#FFF8F0', role: 'Festive Cream' }, accent: { hex: '#FF6F59', role: 'Gulabi Coral' }, marigold: { hex: '#F4B942', role: 'Marigold Yellow' } } },
          typography: { heading: { family: 'Playfair Display, Georgia, serif' }, body: { family: 'Poppins, sans-serif' } },
        },
        streetwear: {
          colors: { core: { ink: { hex: '#0A0A0A', role: 'Jet Black' }, canvas: { hex: '#EAEAE6', role: 'Raw Concrete' }, accent: { hex: '#00F0FF', role: 'Electric Cyan' }, acid: { hex: '#CCFF00', role: 'Acid Lime' } } },
          typography: { heading: { family: 'Impact, sans-serif' }, body: { family: 'Space Grotesk, sans-serif' } },
        },
      };
      const chosen = presets[presetKey] ?? presets.couture;
      const config = {
        name,
        wordmark: name.toUpperCase(),
        tagline: 'Luxury craftsmanship, bespoke tailoring, timeless design.',
        category: stringValue(payload.category, 'Ethnic & Contemporary Fashion'),
        market: 'India',
        colors: chosen.colors,
        typography: chosen.typography,
        contact: {
          instagram: `@${id}`,
          whatsapp: '+91 98765 43210',
          location: 'New Delhi, India',
        },
        products: {
          'signature-collection': {
            name: `${name} Signature Edit`,
            category: 'Festive & Formal',
            fabrics: ['Raw Silk', 'Banarasi Brocade', 'Chanderi'],
          },
        },
      };
      await mkdir(path.join(destination, 'assets'), { recursive: true });
      await mkdir(path.join(destination, 'logo'), { recursive: true });
      await mkdir(path.join(destination, 'fonts'), { recursive: true });
      await writeFile(brandConfigPath(id), `${JSON.stringify(config, null, 2)}\n`, 'utf8');
      sendJson(response, 201, { id, config });
      return true;
    }

    if (method === 'GET' && segments[1] === 'file' && segments.length === 3) {
      const relative = decodeURIComponent(segments[2] ?? '');
      const safePath = path.resolve(ROOT, relative);
      const permittedRoots = [path.resolve(ROOT, 'brand'), path.resolve(ROOT, 'assets'), path.resolve(ROOT, 'brands')];
      if (!permittedRoots.some((root) => safePath.startsWith(`${root}${path.sep}`))) {
        sendError(response, 403, 'This asset is outside the Brand Web library.');
        return true;
      }
      const fileInfo = await stat(safePath);
      if (!fileInfo.isFile()) throw new Error('Asset not found.');
      response.writeHead(200, { 'Content-Type': mimeType(safePath), 'Cache-Control': 'no-store' });
      createReadStream(safePath).pipe(response);
      return true;
    }

    sendError(response, 404, 'Not found.');
    return true;
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Brand Web could not complete that request.';
    sendError(response, message.includes('ENOENT') ? 404 : 500, message.replace(/^.*ENOENT.*?: /, ''));
    return true;
  }
}

async function serveStatic(response: import('node:http').ServerResponse, pathname: string): Promise<void> {
  const distRoot = path.join(ROOT, 'brand-web', 'dist');
  const requested = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  const filePath = path.resolve(distRoot, requested);
  if (!filePath.startsWith(`${distRoot}${path.sep}`)) {
    response.writeHead(403); response.end(); return;
  }
  try {
    const fileInfo = await stat(filePath);
    if (!fileInfo.isFile()) throw new Error('Not a file');
    response.writeHead(200, { 'Content-Type': mimeType(filePath) });
    createReadStream(filePath).pipe(response);
  } catch {
    response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    createReadStream(path.join(distRoot, 'index.html')).pipe(response);
  }
}

const server = createServer(async (request, response) => {
  const url = new URL(request.url ?? '/', `http://${request.headers.host ?? '127.0.0.1'}`);
  if (await serveApi(request, response, url)) return;
  if (staticMode) await serveStatic(response, url.pathname);
  else { response.writeHead(404); response.end('Brand Web API is running.'); }
});

server.on('error', (err: NodeJS.ErrnoException) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`\n⚠️  Port ${PORT} is already in use by another process.`);
    console.error(`If an existing Brand Web instance is already running, you can stop it or run:`);
    console.error(`  npx kill-port ${PORT}  (or: fuser -k ${PORT}/tcp)\n`);
    process.exit(1);
  } else {
    console.error('Server error:', err);
    process.exit(1);
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Brand Web API listening on http://127.0.0.1:${PORT}`);
  if (staticMode) console.log(`Open http://127.0.0.1:${PORT}`);
});

function closeServer(): void { server.close(() => process.exit(0)); }
process.on('SIGINT', closeServer);
process.on('SIGTERM', closeServer);
