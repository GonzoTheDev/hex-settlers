import React, { useCallback, useState, useRef } from 'react';
import { useGameStore } from '@/stores/gameStore';
import { hexCenter, hexPolygonPoints } from '@/engine/board';
import { playBuild } from '@/lib/sounds';
import { Check, X } from 'lucide-react';

const TERRAIN_COLORS: Record<string, string> = {
  forest: '#2d6a30', fields: '#dbb340', pasture: '#7ec850',
  hills: '#c0643a', mountains: '#7a7d80', desert: '#e8d5a3',
};
const TERRAIN_EMOJI: Record<string, string> = {
  forest: '🌲', fields: '🌾', pasture: '🐑',
  hills: '🧱', mountains: '⛰️', desert: '🏜️',
};
const PROB_DOTS: Record<number, number> = { 2: 1, 3: 2, 4: 3, 5: 4, 6: 5, 8: 5, 9: 4, 10: 3, 11: 2, 12: 1 };

/* Ping type now lives in gameStore */

export function HexBoard() {
  const state = useGameStore(s => s.state);
  const mode = useGameStore(s => s.mode);
  const validTargets = useGameStore(s => s.validTargets);
  const onVertexClick = useGameStore(s => s.onVertexClick);
  const onEdgeClick = useGameStore(s => s.onEdgeClick);
  const onHexClick = useGameStore(s => s.onHexClick);
  const addPing = useGameStore(s => s.addPing);
  const pings = useGameStore(s => s.pings);
  const networkMode = useGameStore(s => s.networkMode);
  const pendingPlacement = useGameStore(s => s.pendingPlacement);
  const confirmPlacement = useGameStore(s => s.confirmPlacement);
  const cancelMode = useGameStore(s => s.cancelMode);
  const localPlayerId = useGameStore(s => s.localPlayerId);

  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const dragging = useRef(false);
  const last = useRef({ x: 0, y: 0 });
  const svgRef = useRef<SVGSVGElement>(null);
  const dragMoved = useRef(false);

  // Robber drag state
  const [robberDrag, setRobberDrag] = useState<{ fromHex: string; cx: number; cy: number } | null>(null);


  const isVertexMode = ['setup_settlement', 'place_settlement', 'place_city', 'demolish_city', 'demolish_settlement'].includes(mode);
  const isEdgeMode = ['setup_road', 'place_road', 'road_building', 'demolish_road'].includes(mode);
  const isHexMode = mode === 'move_robber';
  const isInteractiveMode = isVertexMode || isEdgeMode || isHexMode;

  const clampPan = useCallback((p: { x: number; y: number }, z: number) => {
    const maxPan = 200 + 300 * z;
    return {
      x: Math.max(-maxPan, Math.min(maxPan, p.x)),
      y: Math.max(-maxPan, Math.min(maxPan, p.y)),
    };
  }, []);

  // Convert screen coords to SVG viewBox coords
  const screenToSvg = useCallback((clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const ctm = svg.getScreenCTM();
    if (!ctm) return { x: 0, y: 0 };
    return {
      x: (clientX - ctm.e) / ctm.a,
      y: (clientY - ctm.f) / ctm.d,
    };
  }, []);

  // Convert SVG viewBox coords to content coords (inside the transform group)
  const svgToContent = useCallback((svgX: number, svgY: number) => {
    return {
      x: (svgX + pan.x) / zoom,
      y: (svgY + pan.y) / zoom,
    };
  }, [pan, zoom]);


  const onWheel = useCallback((e: React.WheelEvent) => {
    e.preventDefault();
    setZoom(z => {
      const nz = Math.max(0.5, Math.min(3, z - e.deltaY * 0.001));
      setPan(p => clampPan(p, nz));
      return nz;
    });
  }, [clampPan]);

  const startDrag = useCallback((x: number, y: number) => {
    dragging.current = true;
    dragMoved.current = false;
    last.current = { x, y };
  }, []);

  const moveDrag = useCallback((clientX: number, clientY: number) => {
    // Handle robber drag
    if (robberDrag) {
      const svgPos = screenToSvg(clientX, clientY);
      const content = svgToContent(svgPos.x, svgPos.y);
      setRobberDrag(prev => prev ? { ...prev, cx: content.x, cy: content.y } : null);
      return;
    }
    if (!dragging.current) return;
    const curr = screenToSvg(clientX, clientY);
    const prev = screenToSvg(last.current.x, last.current.y);
    const dx = curr.x - prev.x;
    const dy = curr.y - prev.y;
    if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) dragMoved.current = true;
    setPan(p => clampPan({ x: p.x - dx, y: p.y - dy }, zoom));
    last.current = { x: clientX, y: clientY };
  }, [zoom, clampPan, screenToSvg, svgToContent, robberDrag]);

  const endDrag = useCallback((clientX?: number, clientY?: number, wasDragging?: boolean) => {
    if (robberDrag && state) {
      const size = state.hexSize;
      let nearest = '';
      let minDist = Infinity;
      for (const hex of state.hexes) {
        const c = hexCenter(hex.q, hex.r, size);
        const d = Math.hypot(c.x - robberDrag.cx, c.y - robberDrag.cy);
        if (d < minDist && !hex.hasRobber) { minDist = d; nearest = `${hex.q},${hex.r}`; }
      }
      if (nearest && nearest !== robberDrag.fromHex) {
        onHexClick(nearest, robberDrag.fromHex);
      }
      setRobberDrag(null);
      dragging.current = false;
      return;
    }

    dragging.current = false;
  }, [robberDrag, state, onHexClick]);

  const onContextMenu = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    const svgPos = screenToSvg(e.clientX, e.clientY);
    const content = svgToContent(svgPos.x, svgPos.y);
    addPing(content.x, content.y);
  }, [screenToSvg, svgToContent, addPing]);

  const handleRobberDown = useCallback((e: React.MouseEvent | React.TouchEvent, hexKey: string) => {
    e.stopPropagation();
    const clientX = 'touches' in e ? e.touches[0].clientX : (e as React.MouseEvent).clientX;
    const clientY = 'touches' in e ? e.touches[0].clientY : (e as React.MouseEvent).clientY;
    const svgPos = screenToSvg(clientX, clientY);
    const content = svgToContent(svgPos.x, svgPos.y);
    setRobberDrag({ fromHex: hexKey, cx: content.x, cy: content.y });
  }, [screenToSvg, svgToContent]);

  const onMD = useCallback((e: React.MouseEvent) => startDrag(e.clientX, e.clientY), [startDrag]);
  const onMM = useCallback((e: React.MouseEvent) => moveDrag(e.clientX, e.clientY), [moveDrag]);
  const onMU = useCallback((e: React.MouseEvent) => {
    const was = dragging.current;
    endDrag(e.clientX, e.clientY, was);
  }, [endDrag]);
  const onML = useCallback(() => { dragging.current = false; }, []);
  const onTS = useCallback((e: React.TouchEvent) => { if (e.touches.length === 1) startDrag(e.touches[0].clientX, e.touches[0].clientY); }, [startDrag]);
  const onTM = useCallback((e: React.TouchEvent) => { if (e.touches.length === 1) { e.preventDefault(); moveDrag(e.touches[0].clientX, e.touches[0].clientY); } }, [moveDrag]);
  const onTE = useCallback((e: React.TouchEvent) => {
    const t = e.changedTouches[0];
    const was = dragging.current;
    endDrag(t?.clientX, t?.clientY, was);
  }, [endDrag]);
  const resetView = useCallback(() => { setZoom(1); setPan({ x: 0, y: 0 }); }, []);

  if (!state) return null;
  const size = state.hexSize;
  const scale = size / 50;
  const bgSize = 4000;

  return (
    <div className="relative w-full h-full">
      <svg
        ref={svgRef}
        className="w-full h-full cursor-grab active:cursor-grabbing select-none"
        viewBox="-300 -270 600 540"
        onWheel={onWheel} onMouseDown={onMD} onMouseMove={onMM} onMouseUp={onMU} onMouseLeave={onML} onContextMenu={onContextMenu}
        onTouchStart={onTS} onTouchMove={onTM} onTouchEnd={onTE}
        preserveAspectRatio="xMidYMid slice"
      >
        <defs>
          <radialGradient id="ocean-gradient" cx="50%" cy="50%" r="70%">
            <stop offset="0%" stopColor="hsl(200, 55%, 42%)" />
            <stop offset="100%" stopColor="hsl(215, 65%, 22%)" />
          </radialGradient>
          <filter id="wave-turbulence">
            <feTurbulence type="fractalNoise" baseFrequency="0.015 0.04" numOctaves={3} seed={2}>
              <animate attributeName="baseFrequency" values="0.015 0.04;0.018 0.035;0.015 0.04" dur="8s" repeatCount="indefinite" />
            </feTurbulence>
            <feDisplacementMap in="SourceGraphic" scale={12} />
          </filter>
          <pattern id="wave-lines" x="0" y="0" width="120" height="30" patternUnits="userSpaceOnUse">
            <path d="M0 15 Q30 5 60 15 Q90 25 120 15" fill="none" stroke="hsla(195,70%,70%,0.12)" strokeWidth="1.5">
              <animate attributeName="d" values="M0 15 Q30 5 60 15 Q90 25 120 15;M0 15 Q30 25 60 15 Q90 5 120 15;M0 15 Q30 5 60 15 Q90 25 120 15" dur="4s" repeatCount="indefinite" />
            </path>
            <animateTransform attributeName="patternTransform" type="translate" values="0 0;60 0;120 0" dur="12s" repeatCount="indefinite" />
          </pattern>
          <pattern id="wave-lines2" x="0" y="10" width="80" height="25" patternUnits="userSpaceOnUse">
            <path d="M0 12 Q20 4 40 12 Q60 20 80 12" fill="none" stroke="hsla(200,60%,60%,0.08)" strokeWidth="1">
              <animate attributeName="d" values="M0 12 Q20 20 40 12 Q60 4 80 12;M0 12 Q20 4 40 12 Q60 20 80 12;M0 12 Q20 20 40 12 Q60 4 80 12" dur="5s" repeatCount="indefinite" />
            </path>
            <animateTransform attributeName="patternTransform" type="translate" values="0 0;-40 0;-80 0" dur="10s" repeatCount="indefinite" />
          </pattern>
        </defs>
        <rect x={-bgSize / 2} y={-bgSize / 2} width={bgSize} height={bgSize} fill="url(#ocean-gradient)" />
        <rect x={-bgSize / 2} y={-bgSize / 2} width={bgSize} height={bgSize} fill="url(#wave-lines)" />
        <rect x={-bgSize / 2} y={-bgSize / 2} width={bgSize} height={bgSize} fill="url(#wave-lines2)" />
        <circle cx="-120" cy="-80" r="60" fill="hsla(190,60%,65%,0.06)">
          <animate attributeName="r" values="60;75;60" dur="6s" repeatCount="indefinite" />
          <animate attributeName="cx" values="-120;-100;-120" dur="8s" repeatCount="indefinite" />
        </circle>
        <circle cx="100" cy="60" r="50" fill="hsla(195,50%,55%,0.05)">
          <animate attributeName="r" values="50;65;50" dur="7s" repeatCount="indefinite" />
          <animate attributeName="cy" values="60;40;60" dur="9s" repeatCount="indefinite" />
        </circle>
        <g transform={`translate(${-pan.x},${-pan.y}) scale(${zoom})`}>
          {/* Hexes */}
          {state.hexes.map(hex => {
            const hk = `${hex.q},${hex.r}`;
            const c = hexCenter(hex.q, hex.r, size);
            return (
              <g key={hk}>
                <polygon points={hexPolygonPoints(hex.q, hex.r, size)}
                  fill={TERRAIN_COLORS[hex.terrain]} stroke="#5c4a32" strokeWidth={Math.max(1, 2 * scale)} />
                <text x={c.x} y={c.y - 10 * scale} textAnchor="middle" fontSize={18 * scale}>{TERRAIN_EMOJI[hex.terrain]}</text>
                {hex.number && !(state.hideNumbers && ['map_vote', 'setup_settlement', 'setup_road'].includes(state.phase)) && (
                  <>
                    <circle cx={c.x} cy={c.y + 12 * scale} r={14 * scale} fill="#fef3c7" stroke="#92400e" strokeWidth={1.5 * scale} />
                    <text x={c.x} y={c.y + 16 * scale} textAnchor="middle" fontSize={13 * scale} fontWeight="bold"
                      fill={hex.number === 6 || hex.number === 8 ? '#dc2626' : '#1a1a1a'}>{hex.number}</text>
                    <text x={c.x} y={c.y + 25 * scale} textAnchor="middle" fontSize={5 * scale} fill="#666">
                      {'•'.repeat(PROB_DOTS[hex.number] || 0)}
                    </text>
                  </>
                )}
                {hex.number && state.hideNumbers && ['map_vote', 'setup_settlement', 'setup_road'].includes(state.phase) && (
                  <circle cx={c.x} cy={c.y + 12 * scale} r={14 * scale} fill="#a0a0a0" stroke="#666" strokeWidth={1.5 * scale} opacity={0.5} />
                )}
                {hex.hasRobber && (
                  <text
                    x={c.x + 18 * scale} y={c.y - 8 * scale}
                    textAnchor="middle" fontSize={20 * scale}
                    className={isHexMode ? 'cursor-grab active:cursor-grabbing' : ''}
                    onMouseDown={isHexMode ? (e) => handleRobberDown(e, hk) : undefined}
                    onTouchStart={isHexMode ? (e) => handleRobberDown(e, hk) : undefined}
                    opacity={robberDrag?.fromHex === hk ? 0.3 : 1}
                    style={isHexMode ? { pointerEvents: 'all' } : undefined}
                  >
                    🦹
                  </text>
                )}
              </g>
            );
          })}

          {/* Port labels */}
          {(() => {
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
            const PORT_ICON: Record<string, string> = { generic: '❓', wood: '🌲', wheat: '🌾', sheep: '🐑', brick: '🧱', ore: '⛏️' };
            return portEdges.map(({ v1, v2, port }, i) => {
              const mx = (v1.x + v2.x) / 2;
              const my = (v1.y + v2.y) / 2;
              const dist = Math.sqrt(mx * mx + my * my) || 1;
              const lx = mx + (mx / dist) * 32 * scale;
              const ly = my + (my / dist) * 32 * scale;
              return (
                <g key={`port-${i}`}>
                  <line x1={v1.x} y1={v1.y} x2={lx} y2={ly} stroke="#795548" strokeWidth={1.5 * scale} strokeDasharray="3,2" opacity={0.5} />
                  <line x1={v2.x} y1={v2.y} x2={lx} y2={ly} stroke="#795548" strokeWidth={1.5 * scale} strokeDasharray="3,2" opacity={0.5} />
                  <circle cx={lx} cy={ly} r={14 * scale} fill="#fff8e1" stroke="#795548" strokeWidth={1.2 * scale} />
                  <text x={lx} y={ly - 2 * scale} textAnchor="middle" fontSize={10 * scale}>{PORT_ICON[port.type]}</text>
                  <text x={lx} y={ly + 9 * scale} textAnchor="middle" fontSize={7 * scale} fontWeight="bold" fill="#5d4037">{port.ratio}:1</text>
                </g>
              );
            });
          })()}

          {/* Roads */}
          {Object.values(state.edges).filter(e => e.road).map(e => (
            <line key={`r-${e.key}`}
              x1={state.vertices[e.v1].x} y1={state.vertices[e.v1].y}
              x2={state.vertices[e.v2].x} y2={state.vertices[e.v2].y}
              stroke={state.players[e.road!.player].color} strokeWidth={5 * scale} strokeLinecap="round" />
          ))}

          {/* Valid edge targets */}
          {isEdgeMode && validTargets.map(ek => {
            const edge = state.edges[ek];
            if (!edge) return null;
            const isPending = pendingPlacement === ek;
            return (
              <line key={`et-${ek}`}
                x1={state.vertices[edge.v1].x} y1={state.vertices[edge.v1].y}
                x2={state.vertices[edge.v2].x} y2={state.vertices[edge.v2].y}
                stroke={isPending ? '#22c55e' : '#fbbf24'} strokeWidth={(isPending ? 7 : 5) * scale} strokeLinecap="round" opacity={isPending ? 0.9 : 0.5}
                className="cursor-pointer hover:opacity-100" onClick={() => onEdgeClick(ek)} />
            );
          })}

          {/* Buildings */}
          {Object.values(state.vertices).filter(v => v.building).map(v => {
            const isCity = v.building!.type === 'city';
            const s = (isCity ? 10 : 7) * scale;
            return (
              <rect key={`b-${v.key}`} x={v.x - s} y={v.y - s} width={s * 2} height={s * 2}
                fill={state.players[v.building!.player].color} stroke="#1a1a1a"
                strokeWidth={(isCity ? 2 : 1.5) * scale} rx={(isCity ? 3 : 2) * scale} />
            );
          })}

          {/* Pending vertex placement preview (ghost building) */}
          {isVertexMode && pendingPlacement && state.vertices[pendingPlacement] && (() => {
            const v = state.vertices[pendingPlacement];
            const pid = networkMode === 'local' ? state.currentPlayer : localPlayerId;
            const color = state.players[pid]?.color || '#fbbf24';
            const isCity = mode === 'place_city';
            const s = (isCity ? 10 : 7) * scale;
            return (
              <rect x={v.x - s} y={v.y - s} width={s * 2} height={s * 2}
                fill={color} stroke="#22c55e"
                strokeWidth={2.5 * scale} rx={(isCity ? 3 : 2) * scale} opacity={0.7}>
                <animate attributeName="opacity" values="0.5;0.9;0.5" dur="1.5s" repeatCount="indefinite" />
              </rect>
            );
          })()}

          {/* Pending edge placement preview (ghost road) */}
          {isEdgeMode && pendingPlacement && state.edges[pendingPlacement] && (() => {
            const edge = state.edges[pendingPlacement];
            const pid = networkMode === 'local' ? state.currentPlayer : localPlayerId;
            const color = state.players[pid]?.color || '#fbbf24';
            return (
              <line
                x1={state.vertices[edge.v1].x} y1={state.vertices[edge.v1].y}
                x2={state.vertices[edge.v2].x} y2={state.vertices[edge.v2].y}
                stroke={color} strokeWidth={5 * scale} strokeLinecap="round" opacity={0.7}
                style={{ pointerEvents: 'none' }}>
                <animate attributeName="opacity" values="0.5;0.9;0.5" dur="1.5s" repeatCount="indefinite" />
              </line>
            );
          })()}

          {/* Valid vertex targets */}
          {isVertexMode && validTargets.map(vk => {
            const v = state.vertices[vk];
            if (!v) return null;
            const isPending = pendingPlacement === vk;
            return (
              <circle key={`vt-${vk}`} cx={v.x} cy={v.y} r={(isPending ? 10 : 8) * scale}
                fill={isPending ? '#22c55e' : '#fbbf24'} stroke={isPending ? '#166534' : '#92400e'} strokeWidth={1.5 * scale} opacity={isPending ? 0.9 : 0.6}
                className="cursor-pointer hover:opacity-100" onClick={() => onVertexClick(vk)} />
            );
          })}

          {/* Confirm/Cancel buttons near pending placement */}
          {pendingPlacement && (isVertexMode || isEdgeMode) && (() => {
            let cx = 0, cy = 0;
            if (isVertexMode && state.vertices[pendingPlacement]) {
              cx = state.vertices[pendingPlacement].x;
              cy = state.vertices[pendingPlacement].y;
            } else if (isEdgeMode && state.edges[pendingPlacement]) {
              const edge = state.edges[pendingPlacement];
              cx = (state.vertices[edge.v1].x + state.vertices[edge.v2].x) / 2;
              cy = (state.vertices[edge.v1].y + state.vertices[edge.v2].y) / 2;
            } else {
              return null;
            }
            const btnSize = 14 * scale;
            const btnGap = 18 * scale;
            const yOff = 22 * scale;
            return (
              <g style={{ pointerEvents: 'all' }}>
                {/* Confirm */}
                <g className="cursor-pointer" onClick={(e) => { e.stopPropagation(); playBuild(); confirmPlacement(); }}>
                  <circle cx={cx - btnGap / 2} cy={cy + yOff} r={btnSize} fill="#22c55e" stroke="#166534" strokeWidth={1.5 * scale} />
                  <text x={cx - btnGap / 2} y={cy + yOff + 5 * scale} textAnchor="middle" fontSize={14 * scale} fill="white" style={{ pointerEvents: 'none' }}>✓</text>
                </g>
                {/* Cancel */}
                <g className="cursor-pointer" onClick={(e) => { e.stopPropagation(); cancelMode(); }}>
                  <circle cx={cx + btnGap / 2} cy={cy + yOff} r={btnSize} fill="#ef4444" stroke="#991b1b" strokeWidth={1.5 * scale} />
                  <text x={cx + btnGap / 2} y={cy + yOff + 5 * scale} textAnchor="middle" fontSize={14 * scale} fill="white" style={{ pointerEvents: 'none' }}>✗</text>
                </g>
              </g>
            );
          })()}

          {/* Ghost robber during drag */}
          {robberDrag && (
            <text x={robberDrag.cx} y={robberDrag.cy} textAnchor="middle" fontSize={24 * scale} opacity={0.7} style={{ pointerEvents: 'none' }}>
              🦹
            </text>
          )}

          {/* Pings */}
          {pings.map(ping => (
            <g key={ping.id} style={{ pointerEvents: 'none' }}>
              <circle cx={ping.x} cy={ping.y} r={4 * scale} fill={ping.color}
                style={{ animation: 'ping-ripple 1.5s ease-out forwards', transformOrigin: `${ping.x}px ${ping.y}px` }} />
              <circle cx={ping.x} cy={ping.y} r={2 * scale} fill={ping.color}
                style={{ animation: 'ping-dot 1.5s ease-out forwards' }} />
              <circle cx={ping.x} cy={ping.y} r={4 * scale} fill="none" stroke={ping.color} strokeWidth={1.5 * scale}
                style={{ animation: 'ping-ring 0.8s ease-out forwards', transformOrigin: `${ping.x}px ${ping.y}px` }} />
            </g>
          ))}
        </g>
      </svg>
      {(zoom !== 1 || pan.x !== 0 || pan.y !== 0) && (
        <button
          onClick={resetView}
          className="absolute top-2 right-2 bg-card/80 backdrop-blur-sm text-card-foreground text-xs px-2 py-1 rounded border border-border hover:bg-card transition-colors"
        >
          ⟲ Reset View
        </button>
      )}
    </div>
  );
}
