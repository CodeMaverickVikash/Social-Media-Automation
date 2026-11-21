import { spawn, type ChildProcess } from 'node:child_process';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const webRoot = path.dirname(fileURLToPath(import.meta.url));
const node = process.execPath;
const port = Number(process.env.PORT) || 4011;

function isPortActive(p: number): Promise<boolean> {
  return new Promise((resolve) => {
    const req = http.get(`http://127.0.0.1:${p}/api/brands`, { timeout: 1500 }, (res) => {
      resolve(res.statusCode === 200 || res.statusCode === 404);
    });
    req.on('error', () => resolve(false));
    req.on('timeout', () => {
      req.destroy();
      resolve(false);
    });
  });
}

async function main(): Promise<void> {
  const active = await isPortActive(port);
  let api: ChildProcess | null = null;

  if (active) {
    console.log(`\nℹ️  Brand Web API is already running on http://127.0.0.1:${port}. Vite will proxy requests to it.`);
  } else {
    api = spawn(node, ['server.ts'], { cwd: webRoot, stdio: 'inherit' });
  }

  const viteCmd = 'npx';
  const viteArgs = ['vite', '--config', 'vite.config.ts'];
  const vite = spawn(viteCmd, viteArgs, {
    cwd: webRoot,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });

  function stop(): void {
    if (api && !api.killed) api.kill('SIGTERM');
    if (!vite.killed) vite.kill('SIGTERM');
  }

  if (api) {
    api.on('exit', (code) => {
      if (code && !vite.killed) {
        vite.kill('SIGTERM');
        process.exit(code);
      }
    });
  }

  vite.on('exit', (code) => {
    if (code && api && !api.killed) {
      api.kill('SIGTERM');
      process.exit(code);
    }
  });

  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}

void main();
