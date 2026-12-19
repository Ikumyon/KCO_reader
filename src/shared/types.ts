export interface BattleNotifySettings {
  enabled: boolean;
  includePractice: boolean;
  showRank: boolean;
  showDrop: boolean;
  silent: boolean;
}

export interface MapOverlaySettings {
  showMapBadge: boolean;
}

export interface RelaySettings {
  senka: boolean;
  sortie: boolean;
  battleRank: boolean;
  drop: boolean;
  bucket: boolean;
}

export interface ReaderSettings {
  relay: RelaySettings;
  battleNotify: BattleNotifySettings;
  mapOverlay: MapOverlaySettings;
}

export type ReaderSettingsPatch = {
  [Group in keyof ReaderSettings]?: Partial<ReaderSettings[Group]>;
};

export interface SenkaAccountState {
  firstSeen: number;
  lastSeen: number;
  lastExp: number;
  baseExp: number;
  lastCheck: number;
  lastCutoff: number;
  lastCount: number;
}

export interface SenkaSnapshot {
  version: 1;
  periodStart: number;
  senka: number;
  observedSince: number;
  updatedAt: number;
}

export interface MapState {
  inSortie: boolean;
  mapAreaId: number;
  mapNo: number;
  mapLabel: string;
  cellId: number;
  isBoss: boolean;
  eventKind: number;
  updatedAt: number;
}

export type BattleKind = 'sortie' | 'combined' | 'practice';

export interface BattleEndEvent {
  kind: BattleKind;
  label: string;
  winRank: string;
  dropShipName: string;
  enemyDeckName: string;
}

export type ReaderGameEvent =
  | { id: string; kind: 'sortieStart'; mapLabel: string; mapAreaId: number; mapNo: number; at: number }
  | { id: string; kind: 'nodeReached'; mapLabel: string; edgeId: number; nodeName: string | null; isBoss: boolean; at: number }
  | { id: string; kind: 'bossReached'; mapLabel: string; at: number }
  | {
      id: string;
      kind: 'battleResult';
      mapLabel: string;
      isBoss: boolean;
      winRank: string;
      dropShipName: string;
      at: number;
    }
  | { id: string; kind: 'retreat'; mapLabel: string; at: number }
  | { id: string; kind: 'bucket'; mapLabel: string; at: number };

export interface TabSnapshot {
  active: boolean;
  error: string;
  senka: SenkaSnapshot | null;
  map: MapState;
  relaySortie: boolean;
  showMapBadge: boolean;
}

export interface PersistedReaderState {
  version: 1;
  settings: ReaderSettings;
  accounts: Record<string, SenkaAccountState>;
  tabs: Record<
    number,
    {
      source: string;
      active: boolean;
      heartbeat: number;
      account: string | null;
      error: string;
      map: MapState;
      reachedBoss?: boolean;
    }
  >;
  lastBattleTabId?: number;
}
