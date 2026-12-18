import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyMapApiEvent, createEmptyMapState, getReachedNode } from '../map.ts';

test('derives the arrival symbol on sortie start and on each new route', () => {
  const initial = { api_maparea_id: 1, api_mapinfo_no: 4, api_no: 1 };
  let map = applyMapApiEvent(createEmptyMapState(), 'api_req_map/start', initial, 1);
  assert.deepEqual(getReachedNode(map, initial), {
    mapLabel: '1-4', edgeId: 1, nodeName: 'A', isBoss: false
  });

  for (const api_no of [12, 16]) {
    const arrival = { api_no, api_event_id: 5 };
    map = applyMapApiEvent(map, 'api_req_map/next', arrival, 2);
    assert.deepEqual(getReachedNode(map, arrival), {
      mapLabel: '1-4', edgeId: api_no, nodeName: 'L', isBoss: true
    });
  }
  assert.equal(getReachedNode(map, { api_event_id: 5 }), null);
  assert.equal(getReachedNode(map, { api_no: 0 }), null);
});

test('retains the API boss flag on a map missing from the bundled data', () => {
  const arrival = { api_maparea_id: 999, api_mapinfo_no: 1, api_no: 17, api_event_id: 5 };
  const map = applyMapApiEvent(createEmptyMapState(), 'api_req_map/start', arrival, 1);
  assert.deepEqual(getReachedNode(map, arrival), {
    mapLabel: 'E-1', edgeId: 17, nodeName: null, isBoss: true
  });
});
