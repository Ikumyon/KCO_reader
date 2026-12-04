import { useEffect, useState } from 'react';
import { DEFAULT_READER_SETTINGS } from '../shared/storage.ts';
import type { ReaderSettings, TabSnapshot } from '../shared/types.ts';

export function PopupApp() {
  const [snapshot, setSnapshot] = useState<TabSnapshot | null>(null);
  const [settings, setSettings] = useState<ReaderSettings>(DEFAULT_READER_SETTINGS);
  const [statusMsg, setStatusMsg] = useState<string>('');

  useEffect(() => {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      const tabId = tabs[0]?.id;
      chrome.runtime.sendMessage(
        { type: 'readSnapshot', tabId },
        (res?: { snapshot?: TabSnapshot | null; settings?: ReaderSettings }) => {
          if (res?.snapshot) setSnapshot(res.snapshot);
          if (res?.settings) setSettings(res.settings);
        }
      );
    });
  }, []);

  const patchSettings = async (patch: Partial<ReaderSettings>) => {
    const res = (await chrome.runtime.sendMessage({
      type: 'updateSettings',
      settings: patch
    })) as { ok?: boolean; settings?: ReaderSettings } | undefined;
    if (res?.settings) setSettings(res.settings);

    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      const tabId = tabs[0]?.id;
      chrome.runtime.sendMessage(
        { type: 'readSnapshot', tabId },
        (snapRes?: { snapshot?: TabSnapshot | null }) => {
          if (snapRes?.snapshot) setSnapshot(snapRes.snapshot);
        }
      );
    });
  };

  const handleTestNotify = async () => {
    try {
      await chrome.runtime.sendMessage({ type: 'testBattleNotification' });
      setStatusMsg('テスト通知を送信しました');
    } catch {
      setStatusMsg('通知送信に失敗しました');
    }
  };

  const senkaValue = snapshot?.senka ? snapshot.senka.senka.toFixed(2) : '--';
  const mapLabel = snapshot?.map?.mapLabel ?? '--';
  const mapSub = snapshot?.map?.inSortie
    ? `出撃中${snapshot.map.cellId > 0 ? ` / マス ${snapshot.map.cellId}` : ''}${snapshot.map.isBoss ? ' (BOSS)' : ''}`
    : '母港 / 待機中';

  return (
    <div className="popup-wrap">
      <header className="popup-header">
        <h1 className="popup-title">KCO Reader</h1>
        <span className={`status-pill ${snapshot?.active ? 'active' : 'idle'}`}>
          {snapshot?.active ? 'DevTools 観測中' : 'DevTools 待機中'}
        </span>
      </header>

      {snapshot?.error && <div className="error-box">観測エラー: {snapshot.error}</div>}

      <div className="summary-grid">
        <div className="summary-card">
          <div className="summary-label">通常戦果</div>
          <div className="summary-value">{senkaValue}</div>
          <div className="summary-sub">2時 / 14時区切り</div>
        </div>
        <div className="summary-card">
          <div className="summary-label">現在海域</div>
          <div className="summary-value">{mapLabel}</div>
          <div className="summary-sub">{mapSub}</div>
        </div>
      </div>

      <section className="section">
        <h2 className="section-title">戦闘通知・表示設定</h2>
        <label className="setting-row">
          <span>1戦闘終了時に通知する</span>
          <input
            type="checkbox"
            checked={settings.battleNotify.enabled}
            onChange={(e) =>
              void patchSettings({
                battleNotify: { ...settings.battleNotify, enabled: e.target.checked }
              })
            }
          />
        </label>
        <label className="setting-row">
          <span>演習の終了も通知する</span>
          <input
            type="checkbox"
            checked={settings.battleNotify.includePractice}
            onChange={(e) =>
              void patchSettings({
                battleNotify: { ...settings.battleNotify, includePractice: e.target.checked }
              })
            }
          />
        </label>
        <label className="setting-row">
          <span>勝利ランク・ドロップ詳細を表示</span>
          <input
            type="checkbox"
            checked={settings.battleNotify.showDetail}
            onChange={(e) =>
              void patchSettings({
                battleNotify: { ...settings.battleNotify, showDetail: e.target.checked }
              })
            }
          />
        </label>
        <label className="setting-row">
          <span>出撃中に現在海域バッジを表示</span>
          <input
            type="checkbox"
            checked={settings.mapOverlay.showMapBadge}
            onChange={(e) =>
              void patchSettings({
                mapOverlay: { ...settings.mapOverlay, showMapBadge: e.target.checked }
              })
            }
          />
        </label>
        <button type="button" className="test-btn" onClick={() => void handleTestNotify()}>
          戦闘通知テスト
        </button>
        {statusMsg && <div className="summary-sub">{statusMsg}</div>}
      </section>
    </div>
  );
}
