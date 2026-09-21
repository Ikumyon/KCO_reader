'use strict';
importScripts('core.js');
const KEY = 'kcoSenkaReaderV1';
let queue = Promise.resolve();
const published = new Map();
async function load() {
  const stored = (await chrome.storage.local.get(KEY))[KEY];
  return stored?.version === 1 && stored.accounts && stored.tabs ? stored : { version: 1, accounts: {}, tabs: {} };
}
function view(state, tabId) {
  const tab = state.tabs[tabId];
  const active = Boolean(tab?.active && Date.now() - tab.heartbeat < 45000);
  return { active, error: tab?.error || '',
    data: active && tab.account ? SenkaCore.snapshot(state.accounts[tab.account]) : null };
}
async function publish(state, tabId) {
  const next = view(state, tabId);
  const senka = next.data?.senka;
  if (!Number.isFinite(senka) || senka < 0) return;
  // 経験値・観測時刻などはリーダー内に保持し、外部へは算出済み戦果だけを送る。
  const signature = String(senka);
  if (published.get(tabId) === signature) return;
  published.set(tabId, signature);
  try { await chrome.tabs.sendMessage(tabId, { type: 'senkaSnapshot', senka }, { frameId: 0 }); }
  catch { /* オーバーレイがないページやページ遷移中でも集計を維持する。 */ }
}
async function handle(message, sender) {
  if (!message || typeof message !== 'object') throw new Error('不正なメッセージ');
  const state = await load();
  if (message.type === 'read') {
    const tabId = sender.tab?.id ?? message.tabId;
    if (!Number.isInteger(tabId)) return { active: false, data: null, error: '' };
    return view(state, tabId);
  }
  // ページ側から届いたメッセージを観測として扱わない。
  if (sender.url !== chrome.runtime.getURL('devtools.html') || !Number.isInteger(message.tabId)
      || typeof message.sourceId !== 'string' || message.sourceId.length > 100) throw new Error('観測元が不正です');
  const id = message.tabId;
  let tab = state.tabs[id];
  if (message.type === 'start') {
    tab = state.tabs[id] = { source: message.sourceId, active: true, heartbeat: Date.now(), account: null, error: '' };
  } else {
    if (!tab || tab.source !== message.sourceId) return { ignored: true };
    if (message.type === 'heartbeat') { tab.active = true; tab.heartbeat = Date.now(); }
    else if (message.type === 'stop') tab.active = false;
    else if (message.type === 'collectorError') tab.error = String(message.error).slice(0, 200);
    else if (message.type === 'observe') {
      const obs = message.observation;
      if (!obs || !Number.isFinite(obs.time) || obs.time < 0 || obs.time > Date.now() + 300000
          || SenkaCore.endpoint(`${obs.server}/kcsapi/${obs.api}`)?.server !== obs.server) throw new Error('観測データが不正です');
      if (obs.reset) tab.account = null;
      else {
        if (obs.member != null) {
          if (!/^\d+$/.test(obs.member)) throw new Error('アカウント情報が不正です');
          tab.account = `${obs.server}|${obs.member}`;
        }
        if (!tab.account || !tab.account.startsWith(`${obs.server}|`)) return { waitingForPort: true };
        state.accounts[tab.account] = SenkaCore.update(state.accounts[tab.account], obs.exp, obs.time, obs.api);
      }
      tab.active = true;
      tab.heartbeat = Date.now();
      tab.error = '';
    } else throw new Error('未対応のメッセージ');
  }
  await chrome.storage.local.set({ [KEY]: state });
  await publish(state, id);
  return { ok: true };
}
chrome.runtime.onMessage.addListener((message, sender, respond) => {
  const job = queue.then(() => handle(message, sender));
  queue = job.catch(() => {});
  job.then(respond, error => respond({ error: error.message }));
  return true;
});
chrome.tabs.onRemoved.addListener(tabId => {
  queue = queue.catch(() => {}).then(async () => {
    const state = await load();
    delete state.tabs[tabId];
    published.delete(tabId);
    await chrome.storage.local.set({ [KEY]: state });
  });
});
