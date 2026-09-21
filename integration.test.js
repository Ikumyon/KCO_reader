'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const core = require('./core.js');
function worker() {
  let listener;
  const store = {};
  const deliveries = [];
  const root = 'chrome-extension://reader/';
  const sandbox = {
    SenkaCore: core, importScripts() {}, console,
    chrome: {
      runtime: { getURL: file => root + file, onMessage: { addListener: fn => { listener = fn; } } },
      storage: { local: {
        get: async key => structuredClone({ [key]: store[key] }),
        set: async value => Object.assign(store, structuredClone(value))
      } },
      tabs: { sendMessage: async (id, value) => deliveries.push({ id, value }), onRemoved: { addListener() {} } }
    }
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'background.js'), 'utf8'), sandbox);
  const send = (message, sender = { url: root + 'devtools.html' }) => new Promise(resolve => listener(message, sender, resolve));
  return { send, deliveries, store };
}
const server = 'http://example.test';
const time = Date.now();
const observe = (tabId, member, exp) => ({ type: 'observe', tabId, sourceId: 'session-' + tabId,
  observation: { api: member ? 'api_get_member/basic' : 'api_req_sortie/battleresult', server, member, exp, time } });
test('ページ側は集計を注入できず、転送内容は戦果値だけ', async () => {
  const w = worker();
  const forged = await w.send(observe(1, '123', 10000), { url: 'https://game.test', tab: { id: 1 } });
  assert.match(forged.error, /観測元/);
  await w.send({ type: 'start', tabId: 1, sourceId: 'session-1' });
  await w.send(observe(1, '123', 10000));
  const payload = w.deliveries.at(-1).value;
  assert.deepEqual(Object.keys(payload).sort(), ['senka', 'type']);
  assert.equal(payload.senka, 0);
});
test('終了と再開で表示を停止・母港待ちにし、前セッションを拒否', async () => {
  const w = worker();
  await w.send({ type: 'start', tabId: 1, sourceId: 'session-1' });
  await w.send(observe(1, '1', 10000));
  await w.send({ type: 'stop', tabId: 1, sourceId: 'session-1' });
  assert.equal((await w.send({ type: 'read', tabId: 1 })).data, null);
  await w.send({ type: 'start', tabId: 1, sourceId: 'new-session' });
  assert.equal((await w.send(observe(1, null, 30000))).ignored, true);
  assert.equal((await w.send({ type: 'read', tabId: 1 })).data, null);
});
test('戦果値が変わった時だけ同じタブへ送信する', async () => {
  const w = worker();
  await w.send({ type: 'start', tabId: 1, sourceId: 'session-1' });
  assert.equal(w.deliveries.length, 0);
  await w.send(observe(1, '1', 10000));
  assert.equal(w.deliveries.length, 1);
  await w.send(observe(1, '1', 10000));
  await w.send({ type: 'heartbeat', tabId: 1, sourceId: 'session-1' });
  assert.equal(w.deliveries.length, 1);
  await w.send(observe(1, '1', 10100));
  assert.equal(w.deliveries.length, 2);
  await w.send({ type: 'stop', tabId: 1, sourceId: 'session-1' });
  assert.equal(w.deliveries.length, 2);
});
test('オーバーレイは同一ページの検証済み数値だけを表示し、従来イベントも維持', () => {
  const listeners = {};
  const sandbox = { currentSenka: '--', currentBgmEnabled: false, renderInfoDisplay() {},
    location: { origin: 'https://game.test' }, postMessage() {},
    addEventListener: (type, fn) => { listeners[type] = fn; },
    chrome: { storage: { local: { get: (_, fn) => fn({}) }, onChanged: { addListener() {} } } } };
  const context = vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../kancolle-overlay/js/kcMedia.js'), 'utf8'), context);
  vm.runInContext('KcMedia.start()', context);
  const source = vm.runInContext('globalThis', context);
  const message = { source, origin: sandbox.location.origin, data: {
    source: 'kco-senka-reader', type: 'snapshot', version: 1, senka: 7
  } };
  listeners.message({ ...message, origin: 'https://another.test' });
  assert.equal(sandbox.currentSenka, '--');
  listeners.message(message);
  assert.equal(sandbox.currentSenka, '7.00');
  message.data.senka = '<img onerror=alert(1)>';
  listeners.message(message);
  assert.equal(sandbox.currentSenka, '7.00');
  listeners['kco:update-senka']({ detail: { senka: '従来形式' } });
  assert.equal(sandbox.currentSenka, '従来形式');
});
