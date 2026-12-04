import type { TabSnapshot } from '../shared/types.ts';

interface OverlayAppProps {
  snapshot: TabSnapshot | null;
}

export function OverlayApp({ snapshot }: OverlayAppProps) {
  if (!snapshot) return null;

  const { map, showMapBadge } = snapshot;

  return (
    <>
      {showMapBadge && map.inSortie && map.mapLabel !== '--' && (
        <div className="kco-reader-map-badge">
          <span>海域: {map.mapLabel}</span>
          {map.cellId > 0 && <span>マス {map.cellId}</span>}
          {map.isBoss && <span className="kco-reader-map-boss">BOSS</span>}
        </div>
      )}
    </>
  );
}
