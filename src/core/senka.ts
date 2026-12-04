import type { SenkaAccountState, SenkaSnapshot } from '../shared/types.ts';

const SENKA_APIS = new Set([
  'api_port/port',
  'api_get_member/basic',
  'api_get_member/record',
  'api_req_sortie/battleresult',
  'api_req_combined_battle/battleresult',
  'api_start2/getData'
]);

export interface SenkaObservation {
  api: string;
  server: string;
  time: number;
  reset?: boolean;
  exp?: number;
  member?: string | null;
}

const isNonNegInt = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;

export function extractSenkaObservation(
  api: string,
  server: string,
  envelope: Record<string, unknown>,
  time: number
): SenkaObservation | null {
  if (!SENKA_APIS.has(api)) return null;
  if (api === 'api_start2/getData') return { api, server, time, reset: true };
  const data = envelope.api_data as Record<string, unknown> | undefined;
  if (!data || typeof data !== 'object') return null;

  const basic =
    api === 'api_port/port' ? (data.api_basic as Record<string, unknown> | undefined) : data;
  if (!basic) return null;

  const battle = api.endsWith('/battleresult');
  const exp = battle
    ? data.api_member_exp
    : api === 'api_get_member/record'
      ? (basic.api_experience as unknown[] | undefined)?.[0]
      : basic.api_experience;
  if (!isNonNegInt(exp)) return null;

  const rawId = battle ? null : basic.api_member_id;
  const member = rawId != null && /^\d+$/.test(String(rawId)) ? String(rawId) : null;
  if (!battle && !member) return null;

  return { api, server, time, exp, member };
}

function createAccount(exp: number, time: number): SenkaAccountState {
  return {
    firstSeen: time,
    lastSeen: time,
    lastExp: exp,
    baseExp: exp,
    lastCheck: time,
    lastCutoff: time,
    lastCount: 0
  };
}

function cutoff(account: SenkaAccountState, time: number): void {
  account.lastCount = ((account.lastExp - account.baseExp) * 7) / 10000;
  account.baseExp = account.lastExp;
  account.lastCutoff = time;
}

function checkCutoff(account: SenkaAccountState, time: number): void {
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

export function updateSenkaAccount(
  account: SenkaAccountState | undefined,
  exp: number,
  time: number,
  api = 'api_get_member/basic'
): SenkaAccountState {
  if (!account) return createAccount(exp, time);
  const next: SenkaAccountState = { ...account, lastSeen: time };
  const battle =
    api === 'api_req_sortie/battleresult' || api === 'api_req_combined_battle/battleresult';
  if (battle) checkCutoff(next, time);
  next.lastExp = exp;
  if (!battle) checkCutoff(next, time);
  return next;
}

export function getSenkaSnapshot(account: SenkaAccountState | undefined): SenkaSnapshot | null {
  if (!account) return null;
  return {
    version: 1,
    periodStart: account.lastCutoff,
    senka: ((account.lastExp - account.baseExp) * 7) / 10000,
    observedSince: account.firstSeen,
    updatedAt: account.lastSeen
  };
}
