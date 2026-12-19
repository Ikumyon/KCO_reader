import { useEffect, useState } from 'react';
import { createRelaySettings, hasAnyActiveFeature } from '../shared/reading.ts';
import { DEFAULT_READER_SETTINGS } from '../shared/storage.ts';
import type { ReaderSettings, ReaderSettingsPatch, RelaySettings, TabSnapshot } from '../shared/types.ts';

const RELAY_OPTIONS: ReadonlyArray<{ key: keyof RelaySettings; label: string }> = [
  { key: 'senka', label: '通常戦果' },
  { key: 'sortie', label: '出撃・海域情報' },
  { key: 'battleRank', label: '勝利ランク' },
  { key: 'drop', label: 'ドロップ' },
  { key: 'bucket', label: '高速修復材の使用' }
];

interface SettingSwitchProps {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

function SettingSwitch({ label, checked, onChange }: SettingSwitchProps) {
  return (
    <button
      type="button"
      className="setting-row"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
    >
      <span>{label}</span>
      <span className="switch-track" aria-hidden="true" />
    </button>
  );
}

export function PopupApp() {
  const [snapshot, setSnapshot] = useState<TabSnapshot | null>(null);
  const [settings, setSettings] = useState<ReaderSettings>(DEFAULT_READER_SETTINGS);
  const [settingsError, setSettingsError] = useState('');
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

  const patchSettings = (patch: ReaderSettingsPatch) => {
    chrome.runtime.sendMessage(
      { type: 'updateSettings', settings: patch },
      (res?: { settings?: ReaderSettings; error?: string }) => {
        const error = chrome.runtime.lastError?.message ?? res?.error;
        if (error || !res?.settings) {
          setSettingsError(error || '設定の保存結果を取得できませんでした');
          return;
        }

        setSettings(res.settings);
        setSettingsError('');
        chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
          chrome.runtime.sendMessage(
            { type: 'readSnapshot', tabId: tabs[0]?.id },
            (snapRes?: { snapshot?: TabSnapshot | null }) => {
              if (!chrome.runtime.lastError) setSnapshot(snapRes?.snapshot ?? null);
            }
          );
        });
      }
    );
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
  const { relay, battleNotify, mapOverlay } = settings;
  const allRelayEnabled = RELAY_OPTIONS.every(({ key }) => relay[key]);
  const anyFeatureEnabled = hasAnyActiveFeature(settings);
  const mapActive = relay.sortie || mapOverlay.showMapBadge;
  const mapLabel = snapshot?.map?.mapLabel ?? '--';
  const mapSub = snapshot?.map?.inSortie
    ? `出撃中${snapshot.map.cellId > 0 ? ` / マス ${snapshot.map.cellId}` : ''}${snapshot.map.isBoss ? ' (BOSS)' : ''}`
    : '母港 / 待機中';

  return (
    <div className="popup-wrap">
      <header className="popup-header">
        <h1 className="popup-title">KCO Reader</h1>
        <span className={`status-pill ${anyFeatureEnabled && snapshot?.active ? 'active' : 'idle'}`}>
          {anyFeatureEnabled ? (snapshot?.active ? 'DevTools 観測中' : 'DevTools 待機中') : '停止中'}
        </span>
      </header>

      {snapshot?.error && <div className="error-box">観測エラー: {snapshot.error}</div>}
      {settingsError && <div className="error-box" role="alert">設定を保存できませんでした（{settingsError}）</div>}

      <div className="summary-grid">
        <div className="summary-card">
          <div className="summary-label">通常戦果</div>
          <div className="summary-value">{senkaValue}</div>
          <div className="summary-sub">
            {relay.senka ? '2時 / 14時区切り' : '送信オフ'}
          </div>
        </div>
        <div className="summary-card">
          <div className="summary-label">現在海域</div>
          <div className="summary-value">{mapLabel}</div>
          <div className="summary-sub">{mapActive ? mapSub : '読み取りオフ'}</div>
        </div>
      </div>

      <section className="section">
        <h2 className="section-title">通知機能</h2>
        <SettingSwitch
          label="戦闘終了を通知する"
          checked={battleNotify.enabled}
          onChange={(enabled) => void patchSettings({ battleNotify: { enabled } })}
        />
        <div className="notification-options">
          <SettingSwitch
            label="演習終了も通知する"
            checked={battleNotify.includePractice}
            onChange={(includePractice) => void patchSettings({ battleNotify: { includePractice } })}
          />
          <SettingSwitch
            label="通知に勝利ランクを表示"
            checked={battleNotify.showRank}
            onChange={(showRank) => void patchSettings({ battleNotify: { showRank } })}
          />
          <SettingSwitch
            label="通知にドロップ艦を表示"
            checked={battleNotify.showDrop}
            onChange={(showDrop) => void patchSettings({ battleNotify: { showDrop } })}
          />
        </div>
        <button type="button" className="test-btn" onClick={() => void handleTestNotify()}>
          戦闘通知テスト
        </button>
        {statusMsg && <div className="summary-sub">{statusMsg}</div>}
      </section>

      <section className="section">
        <h2 className="section-title">連携先への送信</h2>
        <SettingSwitch
          label="連携先への送信（全体）"
          checked={allRelayEnabled}
          onChange={(checked) => void patchSettings({ relay: createRelaySettings(checked) })}
        />
        {RELAY_OPTIONS.map(({ key, label }) => (
          <SettingSwitch
            key={key}
            label={label}
            checked={relay[key]}
            onChange={(checked) => void patchSettings({ relay: { [key]: checked } })}
          />
        ))}
      </section>

      <section className="section">
        <h2 className="section-title">画面表示</h2>
        <SettingSwitch
          label="出撃中に現在海域バッジを表示"
          checked={mapOverlay.showMapBadge}
          onChange={(showMapBadge) => void patchSettings({ mapOverlay: { showMapBadge } })}
        />
      </section>
    </div>
  );
}
