'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const core = require('./core.js');
const at = text => Date.parse(text + '+09:00');
const time = at('2026-09-20T12:00:00');
const url = api => `http://example.test/kcsapi/${api}`;
const body = data => 'svdata=' + JSON.stringify({ api_result: 1, api_data: data });

test('母港・基本・戦績・通常戦/連合戦から経験値だけを抽出', () => {
  const basic = { api_member_id: 123, api_experience: 10000, api_nickname: '転送しない' };
  for (const [api, data] of [
    ['api_port/port', { api_basic: basic }], ['api_get_member/basic', basic],
    ['api_get_member/record', { ...basic, api_experience: [10000, 20000] }],
    ['api_req_sortie/battleresult', { api_member_exp: 10000 }],
    ['api_req_combined_battle/battleresult', { api_member_exp: 10000 }]
  ]) {
    const value = core.extract(url(api), body(data), 200, time);
    assert.equal(value.exp, 10000);
    assert.equal(Object.hasOwn(value, 'api_nickname'), false);
  }
});
test('未対応API・失敗レスポンス・不正値を加算しない', () => {
  assert.equal(core.extract(url('api_req_practice/battle_result'), body({ api_member_exp: 100 }), 200, time), null);
  assert.equal(core.extract(url('api_port/port'), body({}), 500, time), null);
  assert.equal(core.extract(url('api_port/port'), 'svdata={"api_result":0}', 200, time), null);
  assert.equal(core.extract(url('api_get_member/basic'), body({ api_experience: 500 }), 200, time), null);
  assert.equal(core.extract(url('api_req_sortie/battleresult'), body({ api_member_exp: -1 }), 200, time), null);
  assert.throws(() => core.extract(url('api_port/port'), '<html>', 200, time));
});
test('初回は基準だけを作り、整数差分を7/10000で換算', () => {
  let state = core.update(null, 10000, time);
  assert.equal(core.snapshot(state, time).senka, 0);
  for (let n = 1; n <= 100; n++) state = core.update(state, 10000 + n, time + n);
  assert.equal(core.snapshot(state, time).senka, 0.07);
});
