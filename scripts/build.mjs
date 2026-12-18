import { build } from 'vite';
import react from '@vitejs/plugin-react';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const FORBIDDEN_PATTERNS = [
  { name: 'fetch()', regex: /\bfetch\s*\(/ },
  { name: 'XMLHttpRequest', regex: /\bXMLHttpRequest\b/ },
  { name: 'navigator.sendBeacon', regex: /\bsendBeacon\b/ },
  { name: 'WebSocket', regex: /\bWebSocket\b/ },
  { name: 'EventSource', regex: /\bEventSource\b/ },
  { name: 'chrome.webRequest', regex: /\bchrome\.webRequest\b/ },
  { name: 'chrome.declarativeNetRequest', regex: /\bchrome\.declarativeNetRequest\b/ }
];

function collectSourceFiles(dir) {
  const results = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) {
      results.push(...collectSourceFiles(full));
    } else if (/\.(ts|tsx|js|jsx)$/.test(entry)) {
      results.push(full);
    }
  }
  return results;
}

function assertNoActiveNetworkCode() {
  const files = collectSourceFiles(resolve(rootDir, 'src'));
  for (const file of files) {
    const content = readFileSync(file, 'utf8');
    for (const rule of FORBIDDEN_PATTERNS) {
      if (rule.regex.test(content)) {
        throw new Error(`能動通信禁止ガード違反 (${rule.name}): ${file}`);
      }
    }
  }
  console.log(`✓ 能動通信禁止ガード通過 (${files.length} files checked)`);
}

async function runBuild() {
  assertNoActiveNetworkCode();

  // 1. Popup & DevTools HTML + public/ 資産コピー
  await build({
    root: rootDir,
    base: './',
    plugins: [react()],
    publicDir: 'public',
    build: {
      outDir: 'dist',
      emptyOutDir: true,
      rollupOptions: {
        input: {
          popup: resolve(rootDir, 'popup.html'),
          devtools: resolve(rootDir, 'devtools.html')
        }
      }
    }
  });

  // 2. Content Script (単一 IIFE、Shadow DOM 用 CSS は ?inline 注入)
  await build({
    root: rootDir,
    plugins: [react()],
    publicDir: false,
    define: {
      'process.env.NODE_ENV': '"production"'
    },
    build: {
      outDir: 'dist',
      emptyOutDir: false,
      cssCodeSplit: false,
      lib: {
        entry: resolve(rootDir, 'src/content/main.tsx'),
        name: 'KcoReaderContent',
        formats: ['iife'],
        fileName: () => 'content.js'
      }
    }
  });

  // 3. Damecon のバックグラウンドページ用スクリプト (単一 IIFE)
  await build({
    root: rootDir,
    publicDir: false,
    define: {
      'process.env.NODE_ENV': '"production"'
    },
    build: {
      outDir: 'dist',
      emptyOutDir: false,
      lib: {
        entry: resolve(rootDir, 'src/background/main.ts'),
        name: 'KcoReaderBg',
        formats: ['iife'],
        fileName: () => 'background.js'
      }
    }
  });
}

runBuild().catch((err) => {
  console.error(err);
  process.exit(1);
});
