import React, { useCallback, useState, useRef } from 'react';
import { useGameStore } from '@/stores/gameStore';
import { hexCenter, hexPolygonPoints } from '@/engine/board';
import { PLAYER_COLORS } from '@/engine/types';

const TERRAIN_COLORS: Record<string, string> = {
  forest: '#2d6a30', fields: '#dbb340', pasture: '#7ec850',
  hills: '#c0643a', mountains: '#7a7d80', desert: '#e8d5a3',
};
const TERRAIN_EMOJI: Record<string, string> = {
  forest: '🌲', fields: '🌾', pasture: '🐑',
  hills: '🧱', mountains: '⛰️', desert: '🏜️',
};
const PROB_DOTS: Record<number, number> = { 2: 1, 3: 2, 4: 3, 5: 4, 6: 5, 8: 5, 9: 4, 10: 3, 11: 2, 12: 1 };

export function HexBoard() {
  const state = useGameStore(s => s.state);
  const mode = useGameStore(s => s.mode);
  const validTargets = useGameStore(s => s.validTargets);
  const onVertexClick = useGameStore(s => s.onVertexClick);
  const onEdgeClick = useGameStore(s => s.onEdgeClick);
  const onHexClick = useGameStore(s => s.onHexClick);

  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const dragging = useRef(false);
  const last = useRef({ x: 0, y: 0 });

  const isVertexMode = ['setup_settlement', 'place_settlement', 'place_city'].includes(mode);
  const isEdgeMode = ['setup_road', 'place_road', 'road_building'].includes(mode);
  const isHexMode = mode === 'move_robber';

  const onWheel = useCallback((e: React.WheelEvent) => {
    e.preventDefault();
    setZoom(z => Math.max(0.5, Math.min(3, z - e.deltaY * 0.001)));
  }, []);

  const onMD = useCallback((e: React.MouseEvent) => { dragging.current = true; last.current = { x: e.clientX, y: e.clientY }; }, []);
  const onMM = useCallback((e: React.MouseEvent) => {
    if (!dragging.current) return;
    setPan(p => ({ x: p.x + (e.clientX - last.current.x) / zoom, y: p.y + (e.clientY - last.current.y) / zoom }));
    last.current = { x: e.clientX, y: e.clientY };
  }, [zoom]);
  const onMU = useCallback(() => { dragging.current = false; }, []);

  if (!state) return null;
  const size = state.hexSize;

  return (
    <svg
      className="w-full h-full rounded-lg cursor-grab active:cursor-grabbing select-none"
      style={{ background: 'hsl(210, 60%, 35%)' }}
      viewBox="-300 -270 600 540"
      onWheel={onWheel} onMouseDown={onMD} onMouseMove={onMM} onMouseUp={onMU} onMouseLeave={onMU}
    >
      <g transform={`translate(${pan.x},${pan.y}) scale(${zoom})`}>
        {/* Hexes */}
        {state.hexes.map(hex => {
          const hk = `${hex.q},${hex.r}`;
          const c = hexCenter(hex.q, hex.r, size);
          return (
            <g key={hk} onClick={() => isHexMode && hk !== state.robberHex && onHexClick(hk)}
              className={isHexMode && hk !== state.robberHex ? 'cursor-pointer' : ''}>
              <polygon points={hexPolygonPoints(hex.q, hex.r, size)}
                fill={TERRAIN_COLORS[hex.terrain]} stroke="#5c4a32" strokeWidth={2}
                opacity={isHexMode && hk !== state.robberHex ? 0.85 : 1} />
              <text x={c.x} y={c.y - 10} textAnchor="middle" fontSize={18}>{TERRAIN_EMOJI[hex.terrain]}</text>
              {hex.number && (
                <>
                  <circle cx={c.x} cy={c.y + 12} r={14} fill="#fef3c7" stroke="#92400e" strokeWidth={1.5} />
                  <text x={c.x} y={c.y + 16} textAnchor="middle" fontSize={13} fontWeight="bold"
                    fill={hex.number === 6 || hex.number === 8 ? '#dc2626' : '#1a1a1a'}>{hex.number}</text>
                  <text x={c.x} y={c.y + 25} textAnchor="middle" fontSize={5} fill="#666">
                    {'•'.repeat(PROB_DOTS[hex.number] || 0)}
                  </text>
                </>
              )}
              {hex.hasRobber && <text x={c.x + 18} y={c.y - 8} textAnchor="middle" fontSize={20}>🦹</text>}
            </g>
          );
        })}

        {/* Port labels */}
        {(() => {
          // Group port vertices by edge to show one label per port
          const portEdges: { v1: typeof state.vertices[string]; v2: typeof state.vertices[string]; port: NonNullable<typeof state.vertices[string]['port']> }[] = [];
          const seen = new Set<string>();
          for (const v of Object.values(state.vertices)) {
            if (!v.port) continue;
            for (const adjKey of v.adjacentVertexKeys) {
              const adj = state.vertices[adjKey];
              if (adj?.port?.type === v.port.type) {
                const pairKey = v.key < adjKey ? `${v.key}|${adjKey}` : `${adjKey}|${v.key}`;
                if (!seen.has(pairKey)) {
                  seen.add(pairKey);
                  portEdges.push({ v1: v, v2: adj, port: v.port });
                }
              }
            }
          }
          const PORT_ICON: Record<string, string> = { generic: '❓', wood: '🪵', wheat: '🌾', sheep: '🐑', brick: '🧱', ore: '⛏️' };
          return portEdges.map(({ v1, v2, port }, i) => {
            const mx = (v1.x + v2.x) / 2;
            const my = (v1.y + v2.y) / 2;
            // Push label outward from center
            const dist = Math.sqrt(mx * mx + my * my) || 1;
            const lx = mx + (mx / dist) * 18;
            const ly = my + (my / dist) * 18;
            return (
              <g key={`port-${i}`}>
                <line x1={v1.x} y1={v1.y} x2={lx} y2={ly} stroke="#795548" strokeWidth={1.5} strokeDasharray="3,2" opacity={0.5} />
                <line x1={v2.x} y1={v2.y} x2={lx} y2={ly} stroke="#795548" strokeWidth={1.5} strokeDasharray="3,2" opacity={0.5} />
                <circle cx={lx} cy={ly} r={14} fill="#fff8e1" stroke="#795548" strokeWidth={1.2} />
                <text x={lx} y={ly - 2} textAnchor="middle" fontSize={10}>{PORT_ICON[port.type]}</text>
                <text x={lx} y={ly + 9} textAnchor="middle" fontSize={7} fontWeight="bold" fill="#5d4037">{port.ratio}:1</text>
              </g>
            );
          });
        })()}

        {/* Roads */}
        {Object.values(state.edges).filter(e => e.road).map(e => (
          <line key={`r-${e.key}`}
            x1={state.vertices[e.v1].x} y1={state.vertices[e.v1].y}
            x2={state.vertices[e.v2].x} y2={state.vertices[e.v2].y}
            stroke={state.players[e.road!.player].color} strokeWidth={5} strokeLinecap="round" />
        ))}

        {/* Valid edge targets */}
        {isEdgeMode && validTargets.map(ek => {
          const edge = state.edges[ek];
          if (!edge) return null;
          return (
            <line key={`et-${ek}`}
              x1={state.vertices[edge.v1].x} y1={state.vertices[edge.v1].y}
              x2={state.vertices[edge.v2].x} y2={state.vertices[edge.v2].y}
              stroke="#fbbf24" strokeWidth={5} strokeLinecap="round" opacity={0.5}
              className="cursor-pointer hover:opacity-100" onClick={() => onEdgeClick(ek)} />
          );
        })}

        {/* Buildings */}
        {Object.values(state.vertices).filter(v => v.building).map(v => {
          const isCity = v.building!.type === 'city';
          const s = isCity ? 10 : 7;
          return (
            <rect key={`b-${v.key}`} x={v.x - s} y={v.y - s} width={s * 2} height={s * 2}
              fill={state.players[v.building!.player].color} stroke="#1a1a1a"
              strokeWidth={isCity ? 2 : 1.5} rx={isCity ? 3 : 2} />
          );
        })}

        {/* Valid vertex targets */}
        {isVertexMode && validTargets.map(vk => {
          const v = state.vertices[vk];
          if (!v) return null;
          return (
            <circle key={`vt-${vk}`} cx={v.x} cy={v.y} r={8}
              fill="#fbbf24" stroke="#92400e" strokeWidth={1.5} opacity={0.6}
              className="cursor-pointer hover:opacity-100" onClick={() => onVertexClick(vk)} />
          );
        })}
      </g>
    </svg>
  );
}
