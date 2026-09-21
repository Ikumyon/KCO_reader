'use strict';
const tabId = chrome.devtools.inspectedWindow.tabId;
let sourceId = crypto.randomUUID();
let chain = Promise.resolve();
const send = value => chrome.runtime.sendMessage({ ...value, tabId, sourceId });
function content(request) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('レスポンス取得がタイムアウトしました')), 10000);
    request.getContent((body, encoding) => {
      clearTimeout(timer);
      try {
        if (encoding === 'base64') body = new TextDecoder().decode(Uint8Array.from(atob(body), c => c.charCodeAt(0)));
        resolve(body);
      } catch (error) { reject(error); }
    });
  });
}
chrome.devtools.network.onRequestFinished.addListener(request => {
  if (!SenkaCore.endpoint(request.request.url)) return;
  const source = sourceId;
  // 本文取得は並行して開始するが、集計への投入順は観測順に固定する。
  const body = content(request).then(value => ({ value }), error => ({ error }));
  chain = chain.catch(() => {}).then(async () => {
    const result = await body;
    if (source !== sourceId) return;
    if (result.error) throw result.error;
    const observation = SenkaCore.extract(request.request.url, result.value, request.response.status, Date.now());
    if (!observation) return;
    const reply = await send({ type: 'observe', observation });
    if (reply?.error) throw new Error(reply.error);
  }).catch(error => send({ type: 'collectorError', error: error.message }).catch(() => {}));
});
chrome.devtools.network.onNavigated.addListener(() => {
  sourceId = crypto.randomUUID();
  send({ type: 'start' }).catch(() => {});
});
send({ type: 'start' }).catch(() => {});
// 定期的な状態通知で、開発者ツールを閉じた後の古い表示を「待機中」にできる。
const heartbeat = setInterval(() => send({ type: 'heartbeat' }).catch(() => {}), 20000);
window.addEventListener('unload', () => {
  clearInterval(heartbeat);
  send({ type: 'stop' }).catch(() => {});
});
