'use strict';
// 同じタブのトップフレームに、表示に必要な集計値だけを送る。
function forward(result) {
  const senka = result?.senka ?? result?.data?.senka;
  if (!Number.isFinite(senka) || senka < 0) return;
  window.postMessage({ source: 'kco-senka-reader', type: 'snapshot', version: 1, senka }, location.origin);
}
chrome.runtime.onMessage.addListener(message => {
  if (message?.type === 'senkaSnapshot') forward(message);
});
async function refresh() {
  try { forward(await chrome.runtime.sendMessage({ type: 'read' })); } catch { /* 拡張更新中 */ }
}
window.addEventListener('message', event => {
  if (event.source === window && event.origin === location.origin
      && event.data?.source === 'kco-overlay' && event.data?.type === 'senka-ready') refresh();
});
refresh();
