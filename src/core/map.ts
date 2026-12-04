import type { MapState } from '../shared/types.ts';

export function createEmptyMapState(): MapState {
  return {
    inSortie: false,
    mapAreaId: 0,
    mapNo: 0,
    mapLabel: '--',
    cellId: 0,
    isBoss: false,
    eventKind: 0,
    updatedAt: 0
  };
}

function formatMapLabel(mapAreaId: number, mapNo: number): string {
  if (!mapAreaId || !mapNo) return '--';
  if (mapAreaId >= 10) return `E-${mapNo}`;
  return `${mapAreaId}-${mapNo}`;
}

export function applyMapApiEvent(
  prevState: MapState | undefined,
  apiName: string,
  apiData: unknown,
  now: number
): MapState {
  const state = prevState ?? createEmptyMapState();
  if (!apiData || typeof apiData !== 'object') return state;
  const data = apiData as Record<string, unknown>;

  if (apiName === 'api_port/port') {
    return {
      ...state,
      inSortie: false,
      cellId: 0,
      isBoss: false,
      eventKind: 0,
      updatedAt: now
    };
  }

  if (apiName === 'api_req_map/start' || apiName === 'api_req_map/next') {
    const mapAreaId = Number.isInteger(data.api_maparea_id)
      ? (data.api_maparea_id as number)
      : state.mapAreaId;
    const mapNo = Number.isInteger(data.api_mapinfo_no)
      ? (data.api_mapinfo_no as number)
      : state.mapNo;
    const cellId = Number.isInteger(data.api_no) ? (data.api_no as number) : state.cellId;
    const eventId = Number.isInteger(data.api_event_id) ? (data.api_event_id as number) : 0;

    return {
      inSortie: true,
      mapAreaId,
      mapNo,
      mapLabel: formatMapLabel(mapAreaId, mapNo),
      cellId,
      isBoss: eventId === 5,
      eventKind: eventId,
      updatedAt: now
    };
  }

  return state;
}
