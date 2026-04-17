import type { HexTile, TerrainType, ResourceType, VertexData, EdgeData, MapSize } from './types';

const S3 = Math.sqrt(3);
const VERTEX_OFFSETS: [number, number][] = [
  [0, -1], [S3 / 2, -0.5], [S3 / 2, 0.5],
  [0, 1], [-S3 / 2, 0.5], [-S3 / 2, -0.5],
];

export function hexCenter(q: number, r: number, size: number) {
  return { x: size * S3 * (q + r / 2), y: size * 1.5 * r };
}

export function vKey(x: number, y: number): string {
  return `${Math.round(x * 10) / 10},${Math.round(y * 10) / 10}`;
}

export function eKey(v1: string, v2: string): string {
  return v1 < v2 ? `${v1}|${v2}` : `${v2}|${v1}`;
}

export function hKey(q: number, r: number): string {
  return `${q},${r}`;
}

export function hexPolygonPoints(q: number, r: number, size: number): string {
  const c = hexCenter(q, r, size);
  return VERTEX_OFFSETS.map(([dx, dy]) => `${c.x + dx * size},${c.y + dy * size}`).join(' ');
}

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const MAP_CONFIGS: Record<MapSize, { radius: number; terrains: TerrainType[]; numbers: number[] }> = {
  small: {
    radius: 1,
    terrains: ['forest', 'fields', 'pasture', 'hills', 'mountains', 'desert', 'forest'],
    numbers: [3, 4, 5, 8, 9, 11],
  },
  standard: {
    radius: 2,
    terrains: [
      'forest', 'forest', 'forest', 'forest',
      'fields', 'fields', 'fields', 'fields',
      'pasture', 'pasture', 'pasture', 'pasture',
      'hills', 'hills', 'hills',
      'mountains', 'mountains', 'mountains',
      'desert',
    ],
    numbers: [2, 3, 3, 4, 4, 5, 5, 6, 6, 8, 8, 9, 9, 10, 10, 11, 11, 12],
  },
  large: {
    radius: 3,
    terrains: [
      'forest', 'forest', 'forest', 'forest', 'forest', 'forest',
      'fields', 'fields', 'fields', 'fields', 'fields', 'fields',
      'pasture', 'pasture', 'pasture', 'pasture', 'pasture', 'pasture',
      'hills', 'hills', 'hills', 'hills', 'hills',
      'mountains', 'mountains', 'mountains', 'mountains', 'mountains',
      'desert', 'desert',
      'forest', 'fields', 'pasture', 'hills', 'mountains', 'forest', 'pasture',
    ],
    numbers: [2, 2, 3, 3, 3, 4, 4, 4, 5, 5, 5, 6, 6, 6, 8, 8, 8, 9, 9, 9, 10, 10, 10, 11, 11, 11, 12, 12, 3, 4, 5, 9, 10, 11, 6],
  },
  huge: {
    radius: 4,
    terrains: [
      // 61 hexes total: 12 forest, 12 fields, 12 pasture, 12 hills, 11 mountains, 2 desert
      ...Array(12).fill('forest' as TerrainType),
      ...Array(12).fill('fields' as TerrainType),
      ...Array(12).fill('pasture' as TerrainType),
      ...Array(12).fill('hills' as TerrainType),
      ...Array(11).fill('mountains' as TerrainType),
      ...Array(2).fill('desert' as TerrainType),
    ],
    numbers: [
      // 59 numbers needed (61 - 2 deserts)
      2, 2, 2, 3, 3, 3, 3, 3, 3, 4, 4, 4, 4, 4, 4,
      5, 5, 5, 5, 5, 5, 6, 6, 6, 6, 6,
      8, 8, 8, 8, 8, 9, 9, 9, 9, 9, 9,
      10, 10, 10, 10, 10, 10, 11, 11, 11, 11, 11, 11,
      12, 12, 12,
      2, 3, 4, 5, 9, 10, 11,
    ],
  },
  enormous: {
    radius: 5,
    terrains: [
      // 91 hexes total: 18 forest, 18 fields, 18 pasture, 18 hills, 17 mountains, 2 desert
      ...Array(18).fill('forest' as TerrainType),
      ...Array(18).fill('fields' as TerrainType),
      ...Array(18).fill('pasture' as TerrainType),
      ...Array(18).fill('hills' as TerrainType),
      ...Array(17).fill('mountains' as TerrainType),
      ...Array(2).fill('desert' as TerrainType),
    ],
    numbers: [
      // 89 numbers needed (91 - 2 deserts)
      2, 2, 2, 2, 2, 3, 3, 3, 3, 3, 3, 3, 3, 4, 4, 4, 4, 4, 4, 4, 4,
      5, 5, 5, 5, 5, 5, 5, 5, 6, 6, 6, 6, 6, 6, 6, 6,
      8, 8, 8, 8, 8, 8, 8, 8, 9, 9, 9, 9, 9, 9, 9, 9,
      10, 10, 10, 10, 10, 10, 10, 10, 11, 11, 11, 11, 11, 11, 11, 11,
      12, 12, 12, 12, 12,
      2, 3, 4, 5, 6, 8, 9, 10, 11, 12, 3, 4, 5, 9, 10, 11, 6, 8,
    ],
  },
  mega: {
    radius: 8,
    terrains: [
      // 217 hexes total: 43 each resource type, 2 desert
      ...Array(43).fill('forest' as TerrainType),
      ...Array(43).fill('fields' as TerrainType),
      ...Array(43).fill('pasture' as TerrainType),
      ...Array(43).fill('hills' as TerrainType),
      ...Array(43).fill('mountains' as TerrainType),
      ...Array(2).fill('desert' as TerrainType),
    ],
    numbers: (() => {
      // 215 numbers needed (217 - 2 deserts). Weight 6 and 8 slightly less than middle dice probabilities; mirror epic distribution scaled.
      const counts: Record<number, number> = { 2: 10, 3: 22, 4: 22, 5: 22, 6: 22, 8: 22, 9: 22, 10: 22, 11: 22, 12: 10 };
      // total = 10+22*8+10 = 196, need 215 -> add 19 more across 3..11
      const fillers = [3,4,5,6,8,9,10,11,3,4,5,6,8,9,10,11,3,4,5];
      for (const n of fillers) counts[n]++;
      const arr: number[] = [];
      for (const [n, c] of Object.entries(counts)) for (let i = 0; i < c; i++) arr.push(Number(n));
      return arr;
    })(),
  },
  epic: {
    radius: 6,
    terrains: [
      // 127 hexes total: 25 each resource type, 2 desert
      ...Array(25).fill('forest' as TerrainType),
      ...Array(25).fill('fields' as TerrainType),
      ...Array(25).fill('pasture' as TerrainType),
      ...Array(25).fill('hills' as TerrainType),
      ...Array(25).fill('mountains' as TerrainType),
      ...Array(2).fill('desert' as TerrainType),
    ],
    numbers: [
      // 125 numbers needed (127 - 2 deserts)
      2, 2, 2, 2, 2, 2, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4,
      5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6,
      8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 9, 9, 9, 9, 9, 9, 9, 9, 9, 9, 9,
      10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 11, 11, 11, 11, 11, 11, 11, 11, 11, 11, 11,
      12, 12, 12, 12, 12, 12,
      2, 3, 3, 4, 4, 5, 5, 6, 6, 8, 8, 9, 9, 10, 10, 11, 11, 12, 2, 3, 4, 5, 9, 10, 11, 12, 6, 8, 3,
    ],
  },
};

export function hexSizeForMap(mapSize: MapSize): number {
  switch (mapSize) {
    case 'small': return 65;
    case 'standard': return 50;
    case 'large': return 38;
    case 'huge': return 30;
    case 'enormous': return 26;
    case 'epic': return 22;
    case 'mega': return 17;
  }
}

export function generateHexes(mapSize: MapSize = 'standard'): HexTile[] {
  const config = MAP_CONFIGS[mapSize];
  const radius = config.radius;
  const positions: { q: number; r: number }[] = [];
  for (let q = -radius; q <= radius; q++)
    for (let r = -radius; r <= radius; r++)
      if (Math.abs(q + r) <= radius) positions.push({ q, r });

  const terrains = shuffle(config.terrains);
  const numbers = shuffle(config.numbers);
  let numIdx = 0;

  return positions.map((pos, i) => {
    const isDesert = terrains[i] === 'desert';
    return {
      q: pos.q, r: pos.r,
      terrain: terrains[i],
      number: isDesert ? null : numbers[numIdx++],
      hasRobber: isDesert,
    };
  });
}

export function buildTopology(hexes: HexTile[], size: number, mapSize: MapSize = 'standard') {
  const vertices: Record<string, VertexData> = {};
  const edges: Record<string, EdgeData> = {};

  for (const hex of hexes) {
    const c = hexCenter(hex.q, hex.r, size);
    const hk = `${hex.q},${hex.r}`;
    const vKeys: string[] = [];

    for (let i = 0; i < 6; i++) {
      const vx = c.x + VERTEX_OFFSETS[i][0] * size;
      const vy = c.y + VERTEX_OFFSETS[i][1] * size;
      const k = vKey(vx, vy);
      vKeys.push(k);
      if (!vertices[k]) {
        vertices[k] = { key: k, x: vx, y: vy, building: null, port: null, adjacentHexKeys: [], adjacentVertexKeys: [], adjacentEdgeKeys: [] };
      }
      if (!vertices[k].adjacentHexKeys.includes(hk)) vertices[k].adjacentHexKeys.push(hk);
    }

    for (let i = 0; i < 6; i++) {
      const v1 = vKeys[i], v2 = vKeys[(i + 1) % 6];
      const ek = eKey(v1, v2);
      if (!edges[ek]) edges[ek] = { key: ek, v1, v2, road: null, isCoast: false };
    }
  }

  for (const edge of Object.values(edges)) {
    for (const end of [edge.v1, edge.v2]) {
      const other = end === edge.v1 ? edge.v2 : edge.v1;
      if (!vertices[end].adjacentVertexKeys.includes(other)) vertices[end].adjacentVertexKeys.push(other);
      if (!vertices[end].adjacentEdgeKeys.includes(edge.key)) vertices[end].adjacentEdgeKeys.push(edge.key);
    }
  }

  for (const edge of Object.values(edges)) {
    const shared = vertices[edge.v1].adjacentHexKeys.filter(h => vertices[edge.v2].adjacentHexKeys.includes(h));
    edge.isCoast = shared.length === 1;
  }

  assignPorts(vertices, edges, mapSize);
  return { vertices, edges };
}

const PORT_COUNTS: Record<MapSize, number> = {
  small: 5,
  standard: 9,
  large: 12,
  huge: 15,
  enormous: 18,
  epic: 22,
  mega: 28,
};

function getPortTypes(count: number, mapSize: MapSize = 'standard'): { type: 'generic' | ResourceType; ratio: number }[] {
  const resources: ResourceType[] = ['wood', 'wheat', 'sheep', 'brick', 'ore'];
  const ports: { type: 'generic' | ResourceType; ratio: number }[] = [];
  const resourcePortCount = mapSize === 'mega' ? 4 : mapSize === 'epic' ? 2 : 1;
  for (const r of resources) {
    for (let i = 0; i < resourcePortCount; i++) ports.push({ type: r, ratio: 2 });
  }
  // Fill the rest with generic 3:1
  while (ports.length < count) ports.push({ type: 'generic', ratio: 3 });
  return shuffle(ports);
}

function assignPorts(vertices: Record<string, VertexData>, edges: Record<string, EdgeData>, mapSize: MapSize = 'standard') {
  const coastal = Object.values(edges).filter(e => e.isCoast);
  coastal.sort((a, b) => {
    const ma = { x: (vertices[a.v1].x + vertices[a.v2].x) / 2, y: (vertices[a.v1].y + vertices[a.v2].y) / 2 };
    const mb = { x: (vertices[b.v1].x + vertices[b.v2].x) / 2, y: (vertices[b.v1].y + vertices[b.v2].y) / 2 };
    return Math.atan2(ma.y, ma.x) - Math.atan2(mb.y, mb.x);
  });

  const portCount = PORT_COUNTS[mapSize];
  const portTypes = getPortTypes(portCount, mapSize);

  const step = coastal.length / portCount;
  for (let i = 0; i < portCount; i++) {
    const edge = coastal[Math.floor(i * step)];
    const port = portTypes[i];
    vertices[edge.v1].port = port;
    vertices[edge.v2].port = port;
  }
}
