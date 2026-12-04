import type {
  PersistedReaderState,
  ReaderSettings
} from './types.ts';

export const STORAGE_KEY = 'kcoReaderStateV1';

export const DEFAULT_READER_SETTINGS: ReaderSettings = {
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

export function normalizeSettings(raw?: Partial<ReaderSettings>): ReaderSettings {
  return {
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
  const result = await chrome.storage.local.get(STORAGE_KEY);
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

export async function saveReaderState(state: PersistedReaderState): Promise<void> {
  await chrome.storage.local.set({ [STORAGE_KEY]: state });
}
