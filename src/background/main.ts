import { buildBattleNotificationContent, extractBattleEndEvent } from '../core/battle.ts';
import { applyMapApiEvent, createEmptyMapState, getReachedNode } from '../core/map.ts';
import { getApiReadMode } from '../shared/reading.ts';
import {
  extractSenkaObservation,
  getSenkaSnapshot,
  updateSenkaAccount
} from '../core/senka.ts';
import {
  loadReaderState,
  normalizeSettings,
  saveReaderState
} from '../shared/storage.ts';
import type {
  BattleEndEvent,
  PersistedReaderState,
  ReaderGameEvent,
  ReaderSettingsPatch,
  TabSnapshot
} from '../shared/types.ts';

const NOTIFICATION_ID = 'kco-reader-battle-end';
const ICON_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAYAAACqaXHeAAABqklEQVR4nO3YQZLCMAxEUU7CQTgil4Y9BURq/ZYcsKqymlhRPztTM7lcb/fLP1/jA0xf3Q98BK+fAYgGHgNZOXQLxpmCWyDOGByFOHv4MsJY8NeaghjbdRNAGqElvFodCNbwVDkRLOFd5UBAw3cViYABdFcXABb+aA3RU0Gwh4+uo/tHEUoAlcGq9wsIKQD7QMQaAkECAAbB1iV7hADkIRLvI7q2cgqw3c8EqAIU5+ABssMTAIVZvgK07L4TIIswsvsUAHEKwgDO3R/oxQCQA9M9FQD78Y9W52vQBpCtnwJQawmAs9cG2AAbYP8SHAdQEKq9lwPIIBB9FYC//1N4/zPU8Rp86kX1CfbaH0T2J7H9UXR/Fv8IIJ+CTBBqXWX3ZQACgVgjAIYB7AjV+4nwZYCjwb4Np94nhpcAMIR3g2Z/7ggfAUARyCLCowCdCJmZCIAUghMiO0ckWxQgjUBCKM+O5soASAgVCPV5mUxZABnhCIXqm82jACAIJoB0FhUAPQ0TwSmAFRBK8xMAUxDI3CRAFwQ6rwPAgWGb0Q2ggrTN1A2w3DU+wPT1BPM+IWgPviHOAAAAAElFTkSuQmCC';

let queue: Promise<unknown> = Promise.resolve();
const lastSignatures = new Map<number, string>();

function buildTabSnapshot(
  state: PersistedReaderState,
  tabId: number,
  now = Date.now()
): TabSnapshot {
  const tab = state.tabs[tabId];
  const active = Boolean(tab?.active && now - tab.heartbeat < 45000);
  const { relay, mapOverlay } = state.settings;
  const mapState = (relay.sortie || mapOverlay.showMapBadge) ? (tab?.map ?? createEmptyMapState()) : createEmptyMapState();
  const senka = active && relay.senka && tab?.account
    ? getSenkaSnapshot(state.accounts[tab.account])
    : null;

  return {
    active,
    error: tab?.error ?? '',
    senka,
    map: mapState,
    relaySortie: relay.sortie,
    showMapBadge: mapOverlay.showMapBadge
  };
}

async function publishToTab(state: PersistedReaderState, tabId: number): Promise<void> {
  const snapshot = buildTabSnapshot(state, tabId);
  const sig = JSON.stringify(snapshot);
  if (lastSignatures.get(tabId) === sig) return;
  lastSignatures.set(tabId, sig);
  try {
    await chrome.tabs.sendMessage(tabId, { type: 'readerSnapshot', snapshot }, { frameId: 0 });
  } catch {
    // ページ遷移中や content script 未注入時は無視
  }
}

function makeEventId(time: number, api: string): string {
  return `${time}-${api}-${Math.random().toString(36).slice(2, 8)}`;
}

async function publishEventToTab(tabId: number, event: ReaderGameEvent): Promise<void> {
  try {
    await chrome.tabs.sendMessage(tabId, { type: 'readerEvent', event }, { frameId: 0 });
  } catch {
    // ページ遷移中や content script 未注入時は無視
  }
}

function clearNotification(id: string): Promise<void> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      resolve();
    };
    const timer = setTimeout(finish, 500);
    try {
      chrome.notifications.clear(id, () => {
        void chrome.runtime.lastError;
        clearTimeout(timer);
        finish();
      });
    } catch {
      clearTimeout(timer);
      finish();
    }
  });
}

function createNotification(
  id: string,
  options: chrome.notifications.NotificationOptions<true>
): Promise<void> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      reject(new Error('通知APIがタイムアウトしました'));
    }, 3000);
    try {
      chrome.notifications.create(id, options, () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        const err = chrome.runtime.lastError;
        if (err) {
          reject(new Error(err.message || String(err)));
          return;
        }
        resolve();
      });
    } catch (err) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(err instanceof Error ? err : new Error(String(err)));
    }
  });
}

async function notifyBattleEnd(
  state: PersistedReaderState,
  payload: BattleEndEvent,
  tabId?: number,
  isTest = false
): Promise<void> {
  const cfg = state.settings.battleNotify;
  if (!isTest) {
    if (!cfg.enabled) return;
    if (payload.kind === 'practice' && !cfg.includePractice) return;
  }
  if (Number.isInteger(tabId) && (tabId as number) >= 0) {
    state.lastBattleTabId = tabId;
  }
  if (!chrome.notifications || typeof chrome.notifications.create !== 'function') return;
  const { title, message } = buildBattleNotificationContent(payload, cfg, isTest);
  await clearNotification(NOTIFICATION_ID);
  await createNotification(NOTIFICATION_ID, {
    type: 'basic',
    iconUrl: ICON_DATA_URL,
    title,
    message,
    silent: Boolean(cfg.silent)
  });
}

if (chrome.notifications?.onClicked) {
  chrome.notifications.onClicked.addListener(async (notificationId) => {
    if (notificationId !== NOTIFICATION_ID) return;
    await clearNotification(notificationId);
    const state = await loadReaderState();
    const tabId = state.lastBattleTabId;
    if (!Number.isInteger(tabId) || (tabId as number) <= 0) return;
    chrome.tabs.get(tabId as number, (tab) => {
      if (chrome.runtime.lastError || !tab) return;
      if (tab.windowId !== undefined) {
        chrome.windows.update(tab.windowId, { focused: true }, () => {
          void chrome.runtime.lastError;
        });
      }
      chrome.tabs.update(tabId as number, { active: true }, () => {
        void chrome.runtime.lastError;
      });
    });
  });
}

async function handleMessage(
  message: Record<string, unknown>,
  sender: chrome.runtime.MessageSender
): Promise<unknown> {
  if (!message || typeof message !== 'object') throw new Error('不正なメッセージです');
  const state = await loadReaderState();
  const now = Date.now();

  if (message.type === 'readSnapshot') {
    const tabId = sender.tab?.id ?? (typeof message.tabId === 'number' ? message.tabId : -1);
    return {
      snapshot: tabId >= 0 ? buildTabSnapshot(state, tabId, now) : null,
      settings: state.settings
    };
  }

  if (message.type === 'updateSettings') {
    const patch = (message.settings ?? {}) as ReaderSettingsPatch;
    const prevRelay = state.settings.relay;
    state.settings = normalizeSettings({
      relay: { ...prevRelay, ...(patch.relay ?? {}) },
      battleNotify: { ...state.settings.battleNotify, ...(patch.battleNotify ?? {}) },
      mapOverlay: { ...state.settings.mapOverlay, ...(patch.mapOverlay ?? {}) }
    });
    const { relay, mapOverlay } = state.settings;
    for (const tab of Object.values(state.tabs)) {
      if (prevRelay.senka && !relay.senka) tab.account = null;
      if (!relay.sortie && !mapOverlay.showMapBadge) {
        tab.map = createEmptyMapState();
        tab.reachedBoss = false;
      }
    }
    await saveReaderState(state);
    for (const idStr of Object.keys(state.tabs)) {
      await publishToTab(state, Number(idStr));
    }
    return { ok: true, settings: state.settings };
  }

  if (message.type === 'testBattleNotification') {
    await notifyBattleEnd(
      state,
      { kind: 'sortie', label: '戦闘終了', winRank: 'S', dropShipName: '', enemyDeckName: '' },
      undefined,
      true
    );
    return { ok: true };
  }

  if (
    sender.url !== chrome.runtime.getURL('devtools.html') ||
    typeof message.tabId !== 'number' ||
    !Number.isInteger(message.tabId) ||
    typeof message.sourceId !== 'string'
  ) {
    throw new Error('観測元が不正です');
  }

  const tabId = message.tabId;
  let tab = state.tabs[tabId];

  if (message.type === 'start') {
    const prevMap = tab?.map ?? createEmptyMapState();
    tab = state.tabs[tabId] = {
      source: message.sourceId,
      active: true,
      heartbeat: now,
      account: tab?.account ?? null,
      error: '',
      map: prevMap
    };
  } else {
    if (!tab || tab.source !== message.sourceId) return { ignored: true };

    if (message.type === 'heartbeat') {
      tab.active = true;
      tab.heartbeat = now;
    } else if (message.type === 'stop') {
      tab.active = false;
    } else if (message.type === 'collectorError') {
      tab.error = String(message.error ?? '').slice(0, 200);
    } else if (message.type === 'apiObserve') {
      const api = String(message.api ?? '');
      if (getApiReadMode(api, state.settings) === 'none') return { ignored: true };

      const { relay, battleNotify, mapOverlay } = state.settings;
      const server = String(message.server ?? '');
      const time = typeof message.time === 'number' ? message.time : now;
      const envelope = (message.envelope ?? {}) as Record<string, unknown>;
      const apiData = envelope.api_data;

      const senkaObs = relay.senka && apiData !== undefined
        ? extractSenkaObservation(api, server, envelope, time)
        : null;
      if (senkaObs) {
        if (senkaObs.reset) {
          tab.account = null;
        } else {
          if (senkaObs.member != null) {
            tab.account = `${senkaObs.server}|${senkaObs.member}`;
          }
          if (tab.account && tab.account.startsWith(`${senkaObs.server}|`) && senkaObs.exp != null) {
            state.accounts[tab.account] = updateSenkaAccount(
              state.accounts[tab.account],
              senkaObs.exp,
              senkaObs.time,
              senkaObs.api
            );
          }
        }
      }

      const trackMap = relay.sortie || mapOverlay.showMapBadge;
      const prevMap = tab.map;
      const prevReachedBoss = Boolean(tab.reachedBoss);
      if (trackMap) tab.map = applyMapApiEvent(tab.map, api, apiData, time);

      const eventsToPublish: ReaderGameEvent[] = [];
      if (relay.sortie && api === 'api_req_map/start') {
        tab.reachedBoss = tab.map.isBoss;
        if (tab.map.mapLabel !== '--') {
          eventsToPublish.push({
            id: makeEventId(time, `${api}:start`),
            kind: 'sortieStart',
            mapLabel: tab.map.mapLabel,
            mapAreaId: tab.map.mapAreaId,
            mapNo: tab.map.mapNo,
            at: time
          });
          if (tab.map.isBoss) {
            eventsToPublish.push({
              id: makeEventId(time, `${api}:boss`),
              kind: 'bossReached',
              mapLabel: tab.map.mapLabel,
              at: time
            });
          }
        }
      } else if (relay.sortie && api === 'api_req_map/next') {
        if (tab.map.isBoss) {
          tab.reachedBoss = true;
          if (!prevReachedBoss && tab.map.mapLabel !== '--') {
            eventsToPublish.push({
              id: makeEventId(time, `${api}:boss`),
              kind: 'bossReached',
              mapLabel: tab.map.mapLabel,
              at: time
            });
          }
        }
      } else if (relay.sortie && api === 'api_port/port') {
        if (prevMap.inSortie && !prevReachedBoss && prevMap.mapLabel !== '--') {
          eventsToPublish.push({
            id: makeEventId(time, `${api}:retreat`),
            kind: 'retreat',
            mapLabel: prevMap.mapLabel,
            at: time
          });
        }
        tab.reachedBoss = false;
      }

      if (relay.sortie && (api === 'api_req_map/start' || api === 'api_req_map/next')) {
        const node = getReachedNode(tab.map, apiData);
        if (node) {
          eventsToPublish.push({
            id: makeEventId(time, `${api}:node`),
            kind: 'nodeReached',
            ...node,
            at: time
          });
        }
      }

      const isPractice = api === 'api_req_practice/battle_result';
      const isSortieBattle =
        api === 'api_req_sortie/battleresult' ||
        api === 'api_req_combined_battle/battleresult';

      if (isPractice && battleNotify.enabled && battleNotify.includePractice) {
        const notifyEvent = extractBattleEndEvent(api, apiData, {
          readRank: battleNotify.showRank,
          readDrop: false
        });
        if (notifyEvent) await notifyBattleEnd(state, notifyEvent, tabId, false);
      } else if (isSortieBattle && battleNotify.enabled) {
        const notifyEvent = extractBattleEndEvent(api, apiData, {
          readRank: battleNotify.showRank,
          readDrop: battleNotify.showDrop
        });
        if (notifyEvent) await notifyBattleEnd(state, notifyEvent, tabId, false);
      }

      if (isSortieBattle && (relay.battleRank || relay.drop)) {
        const relayEvent = extractBattleEndEvent(api, apiData, {
          readRank: relay.battleRank,
          readDrop: relay.drop
        });
        if (relayEvent) {
          eventsToPublish.push({
            id: makeEventId(time, `${api}:battle`),
            kind: 'battleResult',
            mapLabel: tab.map.mapLabel,
            isBoss: tab.map.isBoss,
            winRank: relayEvent.winRank,
            dropShipName: relayEvent.dropShipName,
            at: time
          });
        }
      }

      const postData = typeof message.postData === 'string' ? message.postData : '';
      if (relay.bucket && (
        api === 'api_req_nyukyo/speedchange' ||
        (api === 'api_req_nyukyo/start' && /(?:^|&)api_highspeed=1(?:&|$)/.test(postData))
      )) {
        eventsToPublish.push({
          id: makeEventId(time, `${api}:bucket`),
          kind: 'bucket',
          mapLabel: tab.map.mapLabel,
          at: time
        });
      }

      for (const ev of eventsToPublish) {
        await publishEventToTab(tabId, ev);
      }

      tab.active = true;
      tab.heartbeat = now;
      tab.error = '';
    } else {
      throw new Error('未対応のメッセージ種別です');
    }
  }

  await saveReaderState(state);
  await publishToTab(state, tabId);
  return { ok: true };
}

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  const job = queue.then(() => handleMessage(message as Record<string, unknown>, sender));
  queue = job.catch(() => {});
  job.then(
    (res) => respond(res),
    (err) => respond({ error: err instanceof Error ? err.message : String(err) })
  );
  return true;
});

chrome.tabs.onRemoved.addListener((tabId) => {
  queue = queue
    .catch(() => {})
    .then(async () => {
      const state = await loadReaderState();
      delete state.tabs[tabId];
      lastSignatures.delete(tabId);
      await saveReaderState(state);
    });
});
