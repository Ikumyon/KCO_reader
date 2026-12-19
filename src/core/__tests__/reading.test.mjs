import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildBattleNotificationContent, extractBattleEndEvent } from '../battle.ts';
import { createRelaySettings, getApiReadMode, hasAnyActiveFeature } from '../../shared/reading.ts';

function makeSettings(overrides = {}) {
  return {
    relay: createRelaySettings(false),
    battleNotify: {
      enabled: false,
      includePractice: false,
      showRank: false,
      showDrop: false,
      silent: false
    },
    mapOverlay: { showMapBadge: false },
    ...overrides
  };
}

test('getApiReadMode returns signal when only battle notification is enabled without details', () => {
  const settings = makeSettings({
    battleNotify: {
      enabled: true,
      includePractice: true,
      showRank: false,
      showDrop: false,
      silent: false
    }
  });
  assert.equal(getApiReadMode('api_req_sortie/battleresult', settings), 'signal');
  assert.equal(getApiReadMode('api_req_combined_battle/battleresult', settings), 'signal');
  assert.equal(getApiReadMode('api_req_practice/battle_result', settings), 'signal');
  assert.equal(getApiReadMode('api_port/port', settings), 'none');
});

test('getApiReadMode returns none when everything is disabled', () => {
  const settings = makeSettings();
  assert.equal(hasAnyActiveFeature(settings), false);
  assert.equal(getApiReadMode('api_req_sortie/battleresult', settings), 'none');
  assert.equal(getApiReadMode('api_port/port', settings), 'none');
});

test('getApiReadMode returns body when rank or drop is enabled', () => {
  const withDrop = makeSettings({ relay: { ...createRelaySettings(false), drop: true } });
  assert.equal(getApiReadMode('api_req_sortie/battleresult', withDrop), 'body');

  const withRankNotify = makeSettings({
    battleNotify: { enabled: true, includePractice: true, showRank: true, showDrop: false, silent: false }
  });
  assert.equal(getApiReadMode('api_req_sortie/battleresult', withRankNotify), 'body');
  assert.equal(getApiReadMode('api_req_practice/battle_result', withRankNotify), 'body');
});

test('extractBattleEndEvent and buildBattleNotificationContent respect showRank and showDrop', () => {
  const apiData = { api_win_rank: 'S', api_get_ship: { api_ship_name: '大鯨' } };
  const plain = extractBattleEndEvent('api_req_sortie/battleresult', apiData);
  assert.deepEqual(plain, {
    kind: 'sortie',
    label: '戦闘終了',
    winRank: '',
    dropShipName: '',
    enemyDeckName: ''
  });

  const withBoth = extractBattleEndEvent('api_req_sortie/battleresult', apiData, {
    readRank: true,
    readDrop: true
  });
  assert.equal(withBoth.winRank, 'S');
  assert.equal(withBoth.dropShipName, '大鯨');

  const content = buildBattleNotificationContent(withBoth, {
    enabled: true,
    includePractice: true,
    showRank: true,
    showDrop: false,
    silent: false
  });
  assert.equal(content.title, '【艦これ】戦闘終了（S勝利）');
  assert.equal(content.message, '1戦闘が終了しました。');
});
