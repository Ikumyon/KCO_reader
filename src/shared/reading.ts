import type { ReaderSettings, RelaySettings } from './types.ts';

export type ApiReadMode = 'none' | 'signal' | 'body';

export function createRelaySettings(checked: boolean): RelaySettings {
  return {
    senka: checked,
    sortie: checked,
    battleRank: checked,
    drop: checked,
    bucket: checked
  };
}

export function hasAnyActiveFeature(settings: ReaderSettings): boolean {
  return (
    settings.battleNotify.enabled ||
    settings.mapOverlay.showMapBadge ||
    Object.values(settings.relay).some(Boolean)
  );
}

export function getApiReadMode(api: string, settings: ReaderSettings): ApiReadMode {
  const { relay, battleNotify, mapOverlay } = settings;
  const needSenka = relay.senka;
  const needMap = relay.sortie || mapOverlay.showMapBadge;
  const needSortieBattleNotify = battleNotify.enabled;
  const needSortieBattleBody =
    relay.senka ||
    relay.battleRank ||
    relay.drop ||
    (battleNotify.enabled && (battleNotify.showRank || battleNotify.showDrop));
  const needPracticeNotify = battleNotify.enabled && battleNotify.includePractice;
  const needPracticeBody = needPracticeNotify && battleNotify.showRank;
  const needBucket = relay.bucket;

  switch (api) {
    case 'api_start2/getData':
    case 'api_get_member/basic':
    case 'api_get_member/record':
      return needSenka ? 'body' : 'none';
    case 'api_port/port':
      return needSenka || needMap ? 'body' : 'none';
    case 'api_req_map/start':
    case 'api_req_map/next':
      return needMap ? 'body' : 'none';
    case 'api_req_sortie/battleresult':
    case 'api_req_combined_battle/battleresult':
      return needSortieBattleBody ? 'body' : (needSortieBattleNotify ? 'signal' : 'none');
    case 'api_req_practice/battle_result':
      return needPracticeBody ? 'body' : (needPracticeNotify ? 'signal' : 'none');
    case 'api_req_nyukyo/start':
    case 'api_req_nyukyo/speedchange':
      return needBucket ? 'body' : 'none';
    default:
      return 'none';
  }
}
