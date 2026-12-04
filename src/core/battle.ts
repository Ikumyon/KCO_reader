import type { BattleEndEvent, BattleKind, BattleNotifySettings } from '../shared/types.ts';

const BATTLE_APIS: Record<string, { kind: BattleKind; label: string }> = {
  'api_req_sortie/battleresult': { kind: 'sortie', label: '戦闘終了' },
  'api_req_combined_battle/battleresult': { kind: 'combined', label: '戦闘終了（連合）' },
  'api_req_practice/battle_result': { kind: 'practice', label: '演習終了' }
};

export function extractBattleEndEvent(
  apiName: string,
  apiData: unknown
): BattleEndEvent | null {
  const target = BATTLE_APIS[apiName];
  if (!target) return null;

  const data = (apiData && typeof apiData === 'object' ? apiData : {}) as Record<string, unknown>;
  const getShip = data.api_get_ship as Record<string, unknown> | undefined;
  const enemyInfo = data.api_enemy_info as Record<string, unknown> | undefined;

  return {
    kind: target.kind,
    label: target.label,
    winRank: typeof data.api_win_rank === 'string' ? data.api_win_rank : '',
    dropShipName: typeof getShip?.api_ship_name === 'string' ? getShip.api_ship_name : '',
    enemyDeckName: typeof enemyInfo?.api_deck_name === 'string' ? enemyInfo.api_deck_name : ''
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
    return {
      title: '【艦これ】戦闘終了（テスト）',
      message: settings.showDetail
        ? 'テスト通知です（S勝利 / ドロップ表示ON）'
        : 'テスト通知です（詳細非表示）'
    };
  }

  const label = payload.label || '戦闘終了';
  const rankText = settings.showDetail && payload.winRank ? formatWinRank(payload.winRank) : '';
  const title = rankText ? `【艦これ】${label}（${rankText}）` : `【艦これ】${label}`;

  let message: string;
  if (settings.showDetail) {
    if (payload.dropShipName) {
      message = `ドロップ: ${payload.dropShipName}`;
    } else if (payload.enemyDeckName) {
      message = `敵艦隊: ${payload.enemyDeckName}`;
    } else {
      message = payload.kind === 'practice' ? '演習が終了しました。' : '1戦闘が終了しました。';
    }
  } else {
    message = payload.kind === 'practice' ? '演習が終了しました。' : '1戦闘が終了しました。';
  }

  return { title, message };
}
