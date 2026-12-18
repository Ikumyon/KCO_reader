import { useEffect, useState } from 'react';
import { createReadingSettings } from '../shared/reading.ts';
import { DEFAULT_READER_SETTINGS } from '../shared/storage.ts';
import type { ReaderSettings, ReaderSettingsPatch, ReadingSettings, TabSnapshot } from '../shared/types.ts';

const READING_OPTIONS: ReadonlyArray<{ key: keyof ReadingSettings; label: string }> = [
  { key: 'senka', label: '通常戦果' },
  { key: 'sortie', label: '出撃・海域情報' },
  { key: 'battleResult', label: '戦闘結果' },
  { key: 'practiceResult', label: '演習結果' },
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
  const { reading } = settings;
  const allReadingEnabled = READING_OPTIONS.every(({ key }) => reading[key]);
  const anyReadingEnabled = READING_OPTIONS.some(({ key }) => reading[key]);
  const mapLabel = snapshot?.map?.mapLabel ?? '--';
  const mapSub = snapshot?.map?.inSortie
    ? `出撃中${snapshot.map.cellId > 0 ? ` / マス ${snapshot.map.cellId}` : ''}${snapshot.map.isBoss ? ' (BOSS)' : ''}`
    : '母港 / 待機中';

  return (
    <div className="popup-wrap">
      <header className="popup-header">
        <h1 className="popup-title">KCO Reader</h1>
        <span className={`status-pill ${anyReadingEnabled && snapshot?.active ? 'active' : 'idle'}`}>
          {anyReadingEnabled ? (snapshot?.active ? 'DevTools 観測中' : 'DevTools 待機中') : '読み取り停止中'}
        </span>
      </header>

      {snapshot?.error && <div className="error-box">観測エラー: {snapshot.error}</div>}
      {settingsError && <div className="error-box" role="alert">設定を保存できませんでした（{settingsError}）</div>}

      <div className="summary-grid">
        <div className="summary-card">
          <div className="summary-label">通常戦果</div>
          <div className="summary-value">{senkaValue}</div>
          <div className="summary-sub">
            {reading.senka ? '2時 / 14時区切り' : '読み取りオフ'}
          </div>
        </div>
        <div className="summary-card">
          <div className="summary-label">現在海域</div>
          <div className="summary-value">{mapLabel}</div>
          <div className="summary-sub">{reading.sortie ? mapSub : '読み取りオフ'}</div>
        </div>
      </div>

      <section className="section">
        <h2 className="section-title">読み取り</h2>
        <SettingSwitch
          label="全体の読み取り"
          checked={allReadingEnabled}
          onChange={(checked) => patchSettings({ reading: createReadingSettings(checked) })}
        />
        {READING_OPTIONS.map(({ key, label }) => (
          <SettingSwitch
            key={key}
            label={label}
            checked={reading[key]}
            onChange={(checked) => void patchSettings({ reading: { [key]: checked } })}
          />
        ))}
      </section>

      <section className="section">
        <h2 className="section-title">デスクトップ通知</h2>
        <SettingSwitch
          label="1戦闘終了時に通知する"
          checked={settings.battleNotify.enabled}
          onChange={(enabled) => void patchSettings({ battleNotify: { enabled } })}
        />
        <div className="notification-options">
          <SettingSwitch
            label="演習の終了も通知する"
            checked={settings.battleNotify.includePractice}
            onChange={(includePractice) => void patchSettings({ battleNotify: { includePractice } })}
          />
          <SettingSwitch
            label="通知に勝利ランク・ドロップ詳細を表示"
            checked={settings.battleNotify.showDetail}
            onChange={(showDetail) => void patchSettings({ battleNotify: { showDetail } })}
          />
        </div>
        <button type="button" className="test-btn" onClick={() => void handleTestNotify()}>
          戦闘通知テスト
        </button>
        {statusMsg && <div className="summary-sub">{statusMsg}</div>}
      </section>

      <section className="section">
        <h2 className="section-title">ゲーム画面の表示</h2>
        <SettingSwitch
          label="出撃中に現在海域バッジを表示"
          checked={settings.mapOverlay.showMapBadge}
          onChange={(showMapBadge) => void patchSettings({ mapOverlay: { showMapBadge } })}
        />
      </section>
    </div>
  );
}
