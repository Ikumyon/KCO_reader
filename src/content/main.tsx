import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { TabSnapshot } from '../shared/types.ts';
import { OverlayApp } from './OverlayApp.tsx';
import overlayCss from './overlay.css?inline';

let latestSnapshot: TabSnapshot | null = null;
const listeners = new Set<(snap: TabSnapshot | null) => void>();

function forwardSenkaToKco(snapshot: TabSnapshot | null): void {
  const senka = snapshot?.senka?.senka;
  if (typeof senka !== 'number' || !Number.isFinite(senka) || senka < 0) return;
  window.postMessage(
    { source: 'kco-senka-reader', type: 'snapshot', version: 1, senka },
    window.location.origin
  );
}

function forwardMapToKco(snapshot: TabSnapshot | null): void {
  if (!snapshot?.relaySortie) return;
  const map = snapshot.map;
  if (map) {
    window.postMessage(
      {
        source: 'kco-reader',
        type: 'sortie-state',
        version: 1,
        mapLabel: map.inSortie && map.mapLabel !== '--' ? map.mapLabel : null
      },
      window.location.origin
    );
  }
  if (!map || !map.inSortie || !map.mapAreaId || !map.mapNo) return;
  window.postMessage(
    {
      source: 'kco-reader',
      type: 'map',
      version: 1,
      mapAreaId: map.mapAreaId,
      mapNo: map.mapNo,
      mapLabel: map.mapLabel
    },
    window.location.origin
  );
}

function updateSnapshot(next: TabSnapshot | null): void {
  latestSnapshot = next;
  forwardSenkaToKco(next);
  forwardMapToKco(next);
  for (const fn of listeners) fn(next);
}

chrome.runtime.onMessage.addListener(
  (message: { type?: string; snapshot?: TabSnapshot; event?: unknown }) => {
    if (message?.type === 'readerSnapshot' && message.snapshot) {
      updateSnapshot(message.snapshot);
    } else if (message?.type === 'readerEvent' && message.event) {
      window.postMessage(
        { source: 'kco-reader', type: 'event', version: 1, event: message.event },
        window.location.origin
      );
    }
  }
);

async function refreshSnapshot(): Promise<void> {
  try {
    const res = (await chrome.runtime.sendMessage({ type: 'readSnapshot' })) as
      | { snapshot?: TabSnapshot | null }
      | undefined;
    if (res?.snapshot) updateSnapshot(res.snapshot);
  } catch {
    // 拡張機能リロード中などは無視
  }
}

window.addEventListener('message', (event: MessageEvent) => {
  if (
    event.source === window &&
    event.origin === window.location.origin &&
    event.data?.source === 'kco-overlay' &&
    event.data?.type === 'senka-ready'
  ) {
    void refreshSnapshot();
  }
});

function ContentContainer() {
  const [snapshot, setSnapshot] = useState<TabSnapshot | null>(latestSnapshot);

  useEffect(() => {
    listeners.add(setSnapshot);
    void refreshSnapshot();
    return () => {
      listeners.delete(setSnapshot);
    };
  }, []);

  return <OverlayApp snapshot={snapshot} />;
}

function mountOverlay(): void {
  const existing = document.getElementById('kco-reader-host');
  if (existing) return;

  const host = document.createElement('div');
  host.id = 'kco-reader-host';
  const shadow = host.attachShadow({ mode: 'open' });

  const style = document.createElement('style');
  style.textContent = overlayCss;
  shadow.appendChild(style);

  const mountPoint = document.createElement('div');
  shadow.appendChild(mountPoint);

  (document.body ?? document.documentElement).appendChild(host);

  createRoot(mountPoint).render(
    <StrictMode>
      <ContentContainer />
    </StrictMode>
  );
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', mountOverlay, { once: true });
} else {
  mountOverlay();
}

void refreshSnapshot();
