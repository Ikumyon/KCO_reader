import type { BattleEndEvent, BattleKind, BattleNotifySettings } from '../shared/types.ts';

const BATTLE_APIS: Record<string, { kind: BattleKind; label: string }> = {
  'api_req_sortie/battleresult': { kind: 'sortie', label: '戦闘終了' },
  'api_req_combined_battle/battleresult': { kind: 'combined', label: '戦闘終了（連合）' },
  'api_req_practice/battle_result': { kind: 'practice', label: '演習終了' }
};

export function extractBattleEndEvent(
  apiName: string,
  apiData: unknown,
  options?: { readRank?: boolean; readDrop?: boolean }
): BattleEndEvent | null {
  const target = BATTLE_APIS[apiName];
  if (!target) return null;

  const data = (apiData && typeof apiData === 'object' ? apiData : {}) as Record<string, unknown>;
  const getShip = data.api_get_ship as Record<string, unknown> | undefined;

  return {
    kind: target.kind,
    label: target.label,
    winRank: options?.readRank && typeof data.api_win_rank === 'string' ? data.api_win_rank : '',
    dropShipName: options?.readDrop && typeof getShip?.api_ship_name === 'string' ? getShip.api_ship_name : '',
    enemyDeckName: ''
  };
}

function formatWinRank(rank: string): string {
  if (['S', 'SS', 'A', 'B'].includes(rank)) return `${rank}勝利`;
  if (['C', 'D', 'E'].includes(rank)) return `${rank}敗北`;
  return rank;
}

export function buildBattleNotificationContent(
  payload: BattleEndEvent,
  settings: BattleNotifySettings,
  isTest = false
): { title: string; message: string } {
  if (isTest) {
    const details = [
      settings.showRank ? '勝利ランクON' : '勝利ランクOFF',
      settings.showDrop ? 'ドロップON' : 'ドロップOFF'
    ].join(' / ');
    return {
      title: '【艦これ】戦闘終了（テスト）',
      message: `テスト通知です（${details}）`
    };
  }

  const label = payload.label || '戦闘終了';
  const rankText = settings.showRank && payload.winRank ? formatWinRank(payload.winRank) : '';
  const title = rankText ? `【艦これ】${label}（${rankText}）` : `【艦これ】${label}`;

  const message =
    settings.showDrop && payload.dropShipName
      ? `ドロップ: ${payload.dropShipName}`
      : (payload.kind === 'practice' ? '演習が終了しました。' : '1戦闘が終了しました。');

  return { title, message };
}
