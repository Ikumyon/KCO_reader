// DevTools ネットワーク通信の完全受動観測。能動的なリクエストは一切送信しない。
import { getApiReadMode } from '../shared/reading.ts';
import { loadReaderState, normalizeSettings, STORAGE_KEY } from '../shared/storage.ts';
import type { ReaderSettings } from '../shared/types.ts';

const tabId = chrome.devtools.inspectedWindow.tabId;
let sourceId = crypto.randomUUID();
let chain: Promise<void> = Promise.resolve();
let currentSettings: ReaderSettings | undefined;

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== 'local') return;
  const change = changes[STORAGE_KEY];
  if (change) currentSettings = normalizeSettings(change.newValue?.settings);
});

const settingsReady = loadReaderState().then(
  (state) => (currentSettings ??= state.settings),
  () => (currentSettings ??= normalizeSettings())
);

function parseEndpoint(url: string): { api: string; server: string } | null {
  try {
    const parsed = new URL(url);
    if (!['http:', 'https:'].includes(parsed.protocol)) return null;
    const api = parsed.pathname.match(/^\/kcsapi\/(.+)$/)?.[1] ?? '';
    return api ? { api, server: parsed.origin } : null;
  } catch {
    return null;
  }
}

function readContent(request: chrome.devtools.network.Request): Promise<string> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('レスポンス取得がタイムアウトしました')), 10000);
    try {
      request.getContent((body, encoding) => {
        clearTimeout(timer);
        if (typeof body !== 'string') {
          reject(new Error('レスポンス本文が取得できませんでした'));
          return;
        }
        try {
          if (encoding === 'base64') {
            const decoded = new TextDecoder().decode(
              Uint8Array.from(atob(body), (c) => c.charCodeAt(0))
            );
            resolve(decoded);
          } else {
            resolve(body);
          }
        } catch (err) {
          reject(err);
        }
      });
    } catch (err) {
      clearTimeout(timer);
      reject(err);
    }
  });
}

function sendToBackground(payload: Record<string, unknown>): Promise<{ error?: string }> {
  return chrome.runtime.sendMessage({ ...payload, tabId, sourceId });
}

chrome.devtools.network.onRequestFinished.addListener(async (request) => {
  const url = request.request?.url ?? '';
  const route = parseEndpoint(url);
  if (!route || request.response?.status !== 200) return;

  const currentSource = sourceId;
  const initialSettings = currentSettings ?? await settingsReady;
  const initialMode = getApiReadMode(route.api, currentSettings ?? initialSettings);
  if (currentSource !== sourceId || initialMode === 'none') return;

  const postData = request.request?.postData?.text ?? '';
  const bodyPromise = initialMode === 'body'
    ? readContent(request).then(
        (value) => ({ ok: true as const, value }),
        (error) => ({ ok: false as const, error })
      )
    : null;

  chain = chain
    .catch(() => {})
    .then(async () => {
      const activeSettings = currentSettings ?? initialSettings;
      const mode = getApiReadMode(route.api, activeSettings);
      if (currentSource !== sourceId || mode === 'none') return;

      if (mode === 'signal' || !bodyPromise) {
        const reply = await sendToBackground({
          type: 'apiObserve',
          api: route.api,
          server: route.server,
          time: Date.now(),
          postData
        });
        if (reply?.error) throw new Error(reply.error);
        return;
      }

      const res = await bodyPromise;
      if (currentSource !== sourceId || getApiReadMode(route.api, currentSettings ?? activeSettings) === 'none') return;
      if (!res.ok) throw res.error;

      const parsed = JSON.parse(res.value.replace(/^\s*svdata=/, '')) as Record<string, unknown>;
      if (parsed && typeof parsed === 'object' && 'api_result' in parsed && parsed.api_result !== 1) {
        return;
      }

      const reply = await sendToBackground({
        type: 'apiObserve',
        api: route.api,
        server: route.server,
        time: Date.now(),
        envelope: parsed,
        postData
      });
      if (reply?.error) throw new Error(reply.error);
    })
    .catch((err) => {
      const message = err instanceof Error ? err.message : String(err);
      void sendToBackground({ type: 'collectorError', error: message }).catch(() => {});
    });
});

chrome.devtools.network.onNavigated.addListener(() => {
  sourceId = crypto.randomUUID();
  void sendToBackground({ type: 'start' }).catch(() => {});
});

void sendToBackground({ type: 'start' }).catch(() => {});

const heartbeat = setInterval(() => {
  void sendToBackground({ type: 'heartbeat' }).catch(() => {});
}, 20000);

window.addEventListener('unload', () => {
  clearInterval(heartbeat);
  void sendToBackground({ type: 'stop' }).catch(() => {});
});
