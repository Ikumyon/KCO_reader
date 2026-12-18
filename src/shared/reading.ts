import type { ReadingSettings } from './types.ts';

const API_READERS = new Map<string, readonly (keyof ReadingSettings)[]>([
  ['api_start2/getData', ['senka']],
  ['api_port/port', ['senka', 'sortie']],
  ['api_get_member/basic', ['senka']],
  ['api_get_member/record', ['senka']],
  ['api_req_map/start', ['sortie']],
  ['api_req_map/next', ['sortie']],
  ['api_req_sortie/battleresult', ['senka', 'battleResult']],
  ['api_req_combined_battle/battleresult', ['senka', 'battleResult']],
  ['api_req_practice/battle_result', ['practiceResult']],
  ['api_req_nyukyo/start', ['bucket']],
  ['api_req_nyukyo/speedchange', ['bucket']]
]);

export function createReadingSettings(checked: boolean): ReadingSettings {
  return { senka: checked, sortie: checked, battleResult: checked, practiceResult: checked, bucket: checked };
}

export function shouldReadApi(api: string, settings: ReadingSettings): boolean {
  return API_READERS.get(api)?.some((reader) => settings[reader]) ?? false;
}
