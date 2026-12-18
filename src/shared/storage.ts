import { createReadingSettings } from './reading.ts';
import type {
  PersistedReaderState,
  ReaderSettings,
  ReaderSettingsPatch
} from './types.ts';

export const STORAGE_KEY = 'kcoReaderStateV1';

export const DEFAULT_READER_SETTINGS: ReaderSettings = {
  reading: createReadingSettings(true),
  battleNotify: {
    enabled: true,
    includePractice: true,
    showDetail: true,
    silent: false
  },
  mapOverlay: {
    showMapBadge: true
  }
};

export function createInitialPersistedState(): PersistedReaderState {
  return {
    version: 1,
    settings: structuredClone(DEFAULT_READER_SETTINGS),
    accounts: {},
    tabs: {}
  };
}

export function normalizeSettings(raw?: ReaderSettingsPatch & { reading?: { enabled?: boolean } }): ReaderSettings {
  const { enabled, ...reading } = raw?.reading ?? {};
  return {
    reading: enabled === false ? createReadingSettings(false) : {
      ...DEFAULT_READER_SETTINGS.reading,
      ...reading
    },
    battleNotify: {
      ...DEFAULT_READER_SETTINGS.battleNotify,
      ...(raw?.battleNotify ?? {})
    },
    mapOverlay: {
      ...DEFAULT_READER_SETTINGS.mapOverlay,
      ...(raw?.mapOverlay ?? {})
    }
  };
}

export async function loadReaderState(): Promise<PersistedReaderState> {
  const result = await new Promise<Record<string, unknown>>((resolve, reject) => {
    chrome.storage.local.get(STORAGE_KEY, (items) => {
      const error = chrome.runtime.lastError;
      if (error) reject(new Error(error.message));
      else resolve(items);
    });
  });
  const stored = result?.[STORAGE_KEY] as Partial<PersistedReaderState> | undefined;
  if (!stored || stored.version !== 1 || !stored.accounts || !stored.tabs) {
    return createInitialPersistedState();
  }
  return {
    version: 1,
    settings: normalizeSettings(stored.settings),
    accounts: stored.accounts,
    tabs: stored.tabs,
    lastBattleTabId: stored.lastBattleTabId
  };
}

export function saveReaderState(state: PersistedReaderState): Promise<void> {
  return new Promise((resolve, reject) => {
    chrome.storage.local.set({ [STORAGE_KEY]: state }, () => {
      const error = chrome.runtime.lastError;
      if (error) reject(new Error(error.message));
      else resolve();
    });
  });
}
