

## Plan: Cap Deserts at 2, Add "Epic" Map Size

### Changes Overview

**1. Cap deserts to max 2 across all map sizes** (`src/engine/board.ts`)

Update `MAP_CONFIGS` terrain arrays:
- **Small** (7 hexes, radius 1): 1 desert (unchanged)
- **Standard** (19 hexes, radius 2): 1 desert (unchanged)
- **Large** (37 hexes, radius 3): 2 deserts — currently has 2, unchanged
- **Huge** (61 hexes, radius 4): Reduce from 3 deserts to 2, redistribute 1 extra hex among resource terrains, add 1 more number token
- **Enormous** (91 hexes, radius 5): Reduce from 4 deserts to 2, redistribute 2 extra hexes among resource terrains, add 2 more number tokens

**2. Add new "Epic" map size** (`src/engine/types.ts`, `src/engine/board.ts`)

- Add `'epic'` to `MapSize` union type
- Radius 6 → 127 hexes total (hex count for radius 6)
- 2 deserts, 125 resource hexes distributed evenly across 5 types (25 each)
- 125 number tokens
- Hex size ~22
- Port count: 10 resource ports (2 per resource type at 2:1) + generics to fill out ~22 total ports
- Update `getPortTypes` to accept mapSize so "epic" can have doubled resource ports

**3. Update `getPortTypes` for Epic's extra resource ports** (`src/engine/board.ts`)

Modify port generation so Epic gets 2 of each resource 2:1 port (10 resource ports) plus generics, while other sizes keep existing behavior (1 of each resource port).

**4. Update lobby UI** (`src/pages/Lobby.tsx`)

Add Epic option to `MAP_SIZE_OPTIONS` array: `{ label: '🌌 Epic', value: 'epic', desc: '127 hexes' }`

**5. Update `hexSizeForMap`** (`src/engine/board.ts`)

Add `case 'epic': return 22;`

### Files to Modify
- `src/engine/types.ts` — add `'epic'` to `MapSize`
- `src/engine/board.ts` — update huge/enormous terrain counts, add epic config, update port logic, hex size, port counts
- `src/pages/Lobby.tsx` — add Epic to map size options

