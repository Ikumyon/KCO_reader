// KC3の経験値差分による換算を参考にした独立実装。ゲームへの送信処理は持たない。
(function (root) {
  'use strict';
  const APIS = new Set([
    'api_port/port', 'api_get_member/basic', 'api_get_member/record',
    'api_req_sortie/battleresult', 'api_req_combined_battle/battleresult',
    'api_start2/getData'
  ]);
  const integer = value => Number.isSafeInteger(value) && value >= 0;
  function validateTime(time) {
    if (!Number.isFinite(time) || time < 0) throw new Error('観測日時が不正です');
  }
  function endpoint(url) {
    try {
      const parsed = new URL(url);
      if (!['http:', 'https:'].includes(parsed.protocol)) return null;
      const api = parsed.pathname.match(/^\/kcsapi\/(.+)$/)?.[1];
      return APIS.has(api) ? { api, server: parsed.origin } : null;
    } catch { return null; }
  }
  function extract(url, body, status, time) {
    const route = endpoint(url);
    if (!route || status !== 200) return null;
    const envelope = JSON.parse(String(body).replace(/^\s*svdata=/, ''));
    if (envelope?.api_result !== 1) return null;
    if (route.api === 'api_start2/getData') return { ...route, time, reset: true };
    const data = envelope.api_data;
    if (!data || typeof data !== 'object') return null;
    const basic = route.api === 'api_port/port' ? data.api_basic : data;
    if (!basic) return null;
    const battle = route.api.endsWith('/battleresult');
    const exp = battle ? data.api_member_exp :
      route.api === 'api_get_member/record' ? basic.api_experience?.[0] : basic.api_experience;
    if (!integer(exp)) return null;
    const rawId = battle ? null : basic.api_member_id;
    const member = rawId != null && /^\d+$/.test(String(rawId)) ? String(rawId) : null;
    // アカウントを確定できない母港データは採用しない。
    if (!battle && !member) return null;
    validateTime(time);
    return { ...route, time, exp, member };
  }
  function createAccount(exp, time) {
    return { firstSeen: time, lastSeen: time, lastExp: exp, baseExp: exp,
      lastCheck: time, lastCutoff: time, lastCount: 0 };
  }
  function cutoff(account, time) {
    account.lastCount = (account.lastExp - account.baseExp) * 7 / 10000;
    account.baseExp = account.lastExp;
    account.lastCutoff = time;
  }
  function checkCutoff(account, time) {
    // KC3 checkRankPoints/checkRankCutOff と同じUTC基準・厳密不等号。
    const date = new Date(time);
    const lastDay = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0));
    const hours = date.getUTCDate() === lastDay.getUTCDate() ? [5, 13, 17] : [5, 17];
    let changed = false;
    for (const hour of hours) {
      const boundary = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), hour);
      if (account.lastCheck < boundary && boundary < time) {
        cutoff(account, time);
        changed = true;
      }
    }
    if (!changed && time - account.lastCutoff > 43260000) cutoff(account, time);
    account.lastCheck = time;
  }
  function update(account, exp, time, api = 'api_get_member/basic') {
    if (!integer(exp)) throw new Error('提督経験値が不正です');
    validateTime(time);
    if (!account) return createAccount(exp, time);
    // 旧版の保存データは直近の経験値・集計分を引き継ぐ。
    if (!integer(account.baseExp)) {
      const start = Math.floor((account.lastSeen - 18000000) / 43200000) * 43200000 + 18000000;
      const gain = account.periods?.[start] || 0;
      account = { ...createAccount(account.lastExp, account.lastSeen), firstSeen: account.firstSeen,
        baseExp: account.lastExp - gain, lastCutoff: start };
    }
    const next = { ...account, lastSeen: time };
    const battle = api === 'api_req_sortie/battleresult' || api === 'api_req_combined_battle/battleresult';
    // KC3 resultScreen は更新前、setHQ は更新後に締め判定する。
    if (battle) checkCutoff(next, time);
    next.lastExp = exp;
    if (!battle) checkCutoff(next, time);
    return next;
  }
  function snapshot(account) {
    if (!account) return null;
    if (!integer(account.baseExp)) account = update(account, account.lastExp, account.lastSeen);
    return { version: 1, periodStart: account.lastCutoff,
      senka: (account.lastExp - account.baseExp) * 7 / 10000,
      observedSince: account.firstSeen, updatedAt: account.lastSeen };
  }
  const api = Object.freeze({ endpoint, extract, update, snapshot });
  root.SenkaCore = api;
  if (typeof module !== 'undefined') module.exports = api;
})(globalThis);
