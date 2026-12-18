import type {
  CameraTrapDef,
  CellCoord,
  GoonRoute,
  LaserGateDef,
  MazeData,
  SectorConfig,
} from './types';

export const SECTORS: SectorConfig[] = [
  {
    sector: 1,
    name: 'SECTOR 01 // SUB-LEVEL LABYRINTH',
    subtitle: 'Corporate Data Vault · Standard Security',
    rows: 13,
    cols: 13,
    goonCount: 4,
    cameraCount: 2,
    laserCount: 2,
    shardCount: 5,
    loopFactor: 0.24,
    goonSpeedMult: 1.0,
  },
  {
    sector: 2,
    name: 'SECTOR 02 // R&D BIOMETRIC CORE',
    subtitle: 'High-Density Patrol Grid · Sentinel Units Active',
    rows: 15,
    cols: 15,
    goonCount: 6,
    cameraCount: 4,
    laserCount: 3,
    shardCount: 6,
    loopFactor: 0.26,
    goonSpeedMult: 1.15,
  },
  {
    sector: 3,
    name: 'SECTOR 03 // EXECUTIVE BLACK-SITE',
    subtitle: 'Maximum Security · Adaptive Pursuit Network',
    rows: 17,
    cols: 17,
    goonCount: 8,
    cameraCount: 5,
    laserCount: 4,
    shardCount: 8,
    loopFactor: 0.28,
    goonSpeedMult: 1.28,
  },
];

function createMulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const DIRS: readonly CellCoord[] = [
  { r: -1, c: 0 },
  { r: 1, c: 0 },
  { r: 0, c: -1 },
  { r: 0, c: 1 },
];

export function computeBfsDistances(grid: number[][], target: CellCoord): number[][] {
  const rows = grid.length;
  const cols = grid[0].length;
  const dist: number[][] = Array.from({ length: rows }, () =>
    Array(cols).fill(Infinity),
  );
  if (grid[target.r]?.[target.c] !== 0) return dist;

  const queue: CellCoord[] = [target];
  dist[target.r][target.c] = 0;
  let head = 0;

  while (head < queue.length) {
    const cur = queue[head++];
    const d = dist[cur.r][cur.c];
    for (let i = 0; i < 4; i++) {
      const nr = cur.r + DIRS[i].r;
      const nc = cur.c + DIRS[i].c;
      if (
        nr >= 0 &&
        nr < rows &&
        nc >= 0 &&
        nc < cols &&
        grid[nr][nc] === 0 &&
        dist[nr][nc] > d + 1
      ) {
        dist[nr][nc] = d + 1;
        queue.push({ r: nr, c: nc });
      }
    }
  }
  return dist;
}

export function generateMaze(sectorIdx: number, customSeed?: number): MazeData {
  const cfg = SECTORS[Math.max(0, Math.min(SECTORS.length - 1, sectorIdx - 1))];
  const seed = customSeed ?? Math.floor(Math.random() * 900000) + 100000;
  const rng = createMulberry32(seed);

  const rows = cfg.rows;
  const cols = cfg.cols;
  const cellSize = 3.2;

  const grid: number[][] = Array.from({ length: rows }, () => Array(cols).fill(1));

  const stack: CellCoord[] = [{ r: 1, c: 1 }];
  grid[1][1] = 0;

  while (stack.length > 0) {
    const top = stack[stack.length - 1];
    const neighbors: { r: number; c: number; wr: number; wc: number }[] = [];

    for (let i = 0; i < 4; i++) {
      const nr = top.r + DIRS[i].r * 2;
      const nc = top.c + DIRS[i].c * 2;
      if (nr > 0 && nr < rows - 1 && nc > 0 && nc < cols - 1 && grid[nr][nc] === 1) {
        neighbors.push({
          r: nr,
          c: nc,
          wr: top.r + DIRS[i].r,
          wc: top.c + DIRS[i].c,
        });
      }
    }

    if (neighbors.length === 0) {
      stack.pop();
    } else {
      const pick = neighbors[Math.floor(rng() * neighbors.length)];
      grid[pick.wr][pick.wc] = 0;
      grid[pick.r][pick.c] = 0;
      stack.push({ r: pick.r, c: pick.c });
    }
  }

  // Braid maze: open tactical loops so agent can flank goons & laser gates
  for (let r = 1; r < rows - 1; r++) {
    for (let c = 1; c < cols - 1; c++) {
      if (grid[r][c] !== 1) continue;
      const openNS =
        grid[r - 1][c] === 0 &&
        grid[r + 1][c] === 0 &&
        grid[r][c - 1] === 1 &&
        grid[r][c + 1] === 1;
      const openEW =
        grid[r][c - 1] === 0 &&
        grid[r][c + 1] === 0 &&
        grid[r - 1][c] === 1 &&
        grid[r + 1][c] === 1;
      if ((openNS || openEW) && rng() < cfg.loopFactor) {
        grid[r][c] = 0;
      }
    }
  }

  const exitCell: CellCoord = { r: 1, c: 1 };
  if (grid[1][2] === 1 && grid[2][1] === 1) {
    grid[1][2] = 0;
  }

  const distFromExitInitial = computeBfsDistances(grid, exitCell);
  let vaultCell: CellCoord = { r: rows - 2, c: cols - 2 };
  let maxDist = -1;
  for (let r = 1; r < rows - 1; r++) {
    for (let c = 1; c < cols - 1; c++) {
      const d = distFromExitInitial[r][c];
      if (d < Infinity && d > maxDist) {
        maxDist = d;
        vaultCell = { r, c };
      }
    }
  }

  for (let i = 0; i < 4; i++) {
    const nr = vaultCell.r + DIRS[i].r;
    const nc = vaultCell.c + DIRS[i].c;
    if (nr > 0 && nr < rows - 1 && nc > 0 && nc < cols - 1 && rng() < 0.55) {
      grid[nr][nc] = 0;
    }
  }

  const distToExit = computeBfsDistances(grid, exitCell);
  const distToVault = computeBfsDistances(grid, vaultCell);

  const walkable: CellCoord[] = [];
  for (let r = 1; r < rows - 1; r++) {
    for (let c = 1; c < cols - 1; c++) {
      if (grid[r][c] === 0) {
        const de = distToExit[r][c];
        const dv = distToVault[r][c];
        if (de >= 4 && dv >= 2) {
          walkable.push({ r, c });
        }
      }
    }
  }

  // Place Data Shards
  const shardCells: CellCoord[] = [];
  const shuffledWalkable = [...walkable].sort(() => rng() - 0.5);
  for (const cell of shuffledWalkable) {
    if (shardCells.length >= cfg.shardCount) break;
    const tooClose = shardCells.some(
      (s) => Math.abs(s.r - cell.r) + Math.abs(s.c - cell.c) < 3,
    );
    if (!tooClose) {
      shardCells.push(cell);
    }
  }

  // Build Goon patrol routes
  const goonRoutes: GoonRoute[] = [];
  const goonStartCandidates = walkable.filter((c) => distToExit[c.r][c.c] >= 6);
  const usedStarts: CellCoord[] = [];

  for (let g = 0; g < cfg.goonCount && goonStartCandidates.length > 0; g++) {
    let bestStart: CellCoord | null = null;
    let bestMinDist = -1;
    for (let attempt = 0; attempt < 25; attempt++) {
      const cand =
        goonStartCandidates[Math.floor(rng() * goonStartCandidates.length)];
      let minD = Infinity;
      for (const u of usedStarts) {
        const md = Math.abs(u.r - cand.r) + Math.abs(u.c - cand.c);
        if (md < minD) minD = md;
      }
      if (minD > bestMinDist) {
        bestMinDist = minD;
        bestStart = cand;
      }
    }
    if (!bestStart) break;
    usedStarts.push(bestStart);

    const waypoints: CellCoord[] = [bestStart];
    let cur = bestStart;
    let prev: CellCoord | null = null;
    const routeLen = 5 + Math.floor(rng() * 4);
    for (let step = 0; step < routeLen; step++) {
      const opts: CellCoord[] = [];
      for (let i = 0; i < 4; i++) {
        const nr = cur.r + DIRS[i].r;
        const nc = cur.c + DIRS[i].c;
        if (
          nr > 0 &&
          nr < rows - 1 &&
          nc > 0 &&
          nc < cols - 1 &&
          grid[nr][nc] === 0 &&
          distToExit[nr][nc] >= 3
        ) {
          opts.push({ r: nr, c: nc });
        }
      }
      if (opts.length === 0) break;
      const nonBack = opts.filter((o) => !prev || o.r !== prev.r || o.c !== prev.c);
      const next =
        nonBack.length > 0
          ? nonBack[Math.floor(rng() * nonBack.length)]
          : opts[Math.floor(rng() * opts.length)];
      prev = cur;
      cur = next;
      waypoints.push(cur);
    }

    const isSentinel = g % 3 === 2 || (cfg.sector >= 2 && g % 2 === 1);
    goonRoutes.push({
      id: g,
      variant: isSentinel ? 'sentinel' : 'enforcer',
      waypoints,
      speed: (isSentinel ? 3.25 : 2.7) * cfg.goonSpeedMult,
      visionRange: isSentinel ? 8.8 : 7.4,
      visionHalfAngle: isSentinel ? 0.56 : 0.48,
    });
  }

  // Place Wall-Mounted Security Cameras overlooking corridors (away from start tile)
  const cameraTraps: CameraTrapDef[] = [];
  const wallCandidates: { wall: CellCoord; watch: CellCoord; yaw: number }[] = [];
  for (let r = 1; r < rows - 1; r++) {
    for (let c = 1; c < cols - 1; c++) {
      if (grid[r][c] !== 1) continue;
      for (const dir of DIRS) {
        const wr = r + dir.r;
        const wc = c + dir.c;
        if (
          wr > 0 &&
          wr < rows - 1 &&
          wc > 0 &&
          wc < cols - 1 &&
          grid[wr][wc] === 0 &&
          distToExit[wr][wc] >= 5 &&
          distToVault[wr][wc] >= 2
        ) {
          const yaw = Math.atan2(dir.c, dir.r);
          wallCandidates.push({
            wall: { r, c },
            watch: { r: wr, c: wc },
            yaw,
          });
        }
      }
    }
  }
  wallCandidates.sort(() => rng() - 0.5);
  for (const cand of wallCandidates) {
    if (cameraTraps.length >= cfg.cameraCount) break;
    const tooClose = cameraTraps.some(
      (cam) =>
        Math.abs(cam.mountCell.r - cand.wall.r) +
          Math.abs(cam.mountCell.c - cand.wall.c) <
        4,
    );
    if (!tooClose) {
      cameraTraps.push({
        id: cameraTraps.length,
        mountCell: cand.wall,
        watchCell: cand.watch,
        baseYaw: cand.yaw,
        sweepAngle: 0.58,
        sweepSpeed: 0.9 + rng() * 0.45,
        range: 6.4,
      });
    }
  }

  // Place Timed Laser Security Gates inside straight corridor chokepoints
  const laserGates: LaserGateDef[] = [];
  const gateCandidates: { cell: CellCoord; orientation: 'ns' | 'ew' }[] = [];
  for (const cell of shuffledWalkable) {
    if (distToExit[cell.r][cell.c] < 5 || distToVault[cell.r][cell.c] < 3) continue;
    const wallNS =
      grid[cell.r - 1][cell.c] === 1 &&
      grid[cell.r + 1][cell.c] === 1 &&
      grid[cell.r][cell.c - 1] === 0 &&
      grid[cell.r][cell.c + 1] === 0;
    const wallEW =
      grid[cell.r][cell.c - 1] === 1 &&
      grid[cell.r][cell.c + 1] === 1 &&
      grid[cell.r - 1][cell.c] === 0 &&
      grid[cell.r + 1][cell.c] === 0;
    if (wallNS) {
      // Beams span North-South across corridor
      gateCandidates.push({ cell, orientation: 'ns' });
    } else if (wallEW) {
      gateCandidates.push({ cell, orientation: 'ew' });
    }
  }

  for (const gc of gateCandidates) {
    if (laserGates.length >= cfg.laserCount) break;
    const tooClose = laserGates.some(
      (lg) =>
        Math.abs(lg.cell.r - gc.cell.r) + Math.abs(lg.cell.c - gc.cell.c) < 4,
    );
    if (!tooClose) {
      laserGates.push({
        id: laserGates.length,
        cell: gc.cell,
        orientation: gc.orientation,
        cycleDuration: 4.8 + rng() * 1.4,
        phaseOffset: rng() * 5,
      });
    }
  }

  return {
    rows,
    cols,
    cellSize,
    grid,
    exitCell,
    vaultCell,
    shardCells,
    goonRoutes,
    cameraTraps,
    laserGates,
    distToVault,
    distToExit,
    sector: cfg.sector,
    seed,
  };
}

export function cellToWorld(
  r: number,
  c: number,
  rows: number,
  cols: number,
  cellSize: number,
): { x: number; z: number } {
  const halfW = (cols * cellSize) / 2;
  const halfH = (rows * cellSize) / 2;
  return {
    x: -halfW + (c + 0.5) * cellSize,
    z: -halfH + (r + 0.5) * cellSize,
  };
}

export function worldToCell(
  x: number,
  z: number,
  rows: number,
  cols: number,
  cellSize: number,
): CellCoord {
  const halfW = (cols * cellSize) / 2;
  const halfH = (rows * cellSize) / 2;
  const c = Math.max(0, Math.min(cols - 1, Math.floor((x + halfW) / cellSize)));
  const r = Math.max(0, Math.min(rows - 1, Math.floor((z + halfH) / cellSize)));
  return { r, c };
}

export function hasLineOfSight(
  maze: MazeData,
  x1: number,
  z1: number,
  x2: number,
  z2: number,
): boolean {
  const dx = x2 - x1;
  const dz = z2 - z1;
  const dist = Math.hypot(dx, dz);
  if (dist < 0.01) return true;
  const steps = Math.ceil(dist / (maze.cellSize * 0.2));
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const sx = x1 + dx * t;
    const sz = z1 + dz * t;
    const cell = worldToCell(sx, sz, maze.rows, maze.cols, maze.cellSize);
    if (maze.grid[cell.r][cell.c] === 1) return false;
  }
  return true;
}
