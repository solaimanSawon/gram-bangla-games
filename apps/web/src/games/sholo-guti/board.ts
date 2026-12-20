import type { BoardEdge, BoardPoint, BoardRegion, JumpTriple } from './types';

interface BuiltBoard {
  points: readonly BoardPoint[];
  edges: readonly BoardEdge[];
  adjacency: readonly (readonly number[])[];
  jumpsFrom: readonly (readonly JumpTriple[])[];
  pointByCoord: ReadonlyMap<string, number>;
  initialTopPoints: readonly number[];
  initialBottomPoints: readonly number[];
  middleRowPoints: readonly number[];
}

function coordKey(x: number, y: number): string {
  return `${x},${y}`;
}

/**
 * Generates the traditional 37-point Sholo Guti (১৬ গুটি) board graph purely from
 * integer coordinates (x in 0..4, y in 0..8):
 * - Top triangle (6 points): base y=0 at x={0,2,4}, cross y=1 at x={1,2,3}, tip shared at (2,2)
 * - 5x5 Alquerque grid (25 points): x in 0..4, y in 2..6 (diagonals through even x+y points)
 * - Bottom triangle (6 points): tip shared at (2,6), cross y=7 at x={1,2,3}, base y=8 at x={0,2,4}
 */
function buildTraditionalBoard(): BuiltBoard {
  const points: BoardPoint[] = [];
  const pointByCoord = new Map<string, number>();

  const addPoint = (x: number, y: number, region: BoardRegion) => {
    const id = points.length;
    points.push({ id, x, y, region });
    pointByCoord.set(coordKey(x, y), id);
  };

  // Top triangle: base row (y=0) and cross row (y=1)
  for (const x of [0, 2, 4]) addPoint(x, 0, 'top_triangle');
  for (const x of [1, 2, 3]) addPoint(x, 1, 'top_triangle');

  // 5x5 grid: y=2..6, x=0..4
  for (let y = 2; y <= 6; y++) {
    for (let x = 0; x <= 4; x++) {
      addPoint(x, y, 'grid');
    }
  }

  // Bottom triangle: cross row (y=7) and base row (y=8)
  for (const x of [1, 2, 3]) addPoint(x, 7, 'bottom_triangle');
  for (const x of [0, 2, 4]) addPoint(x, 8, 'bottom_triangle');

  const adjSets: Set<number>[] = points.map(() => new Set<number>());
  const edgeKeys = new Set<string>();
  const edges: BoardEdge[] = [];

  const connectCoords = (x1: number, y1: number, x2: number, y2: number) => {
    const a = pointByCoord.get(coordKey(x1, y1));
    const b = pointByCoord.get(coordKey(x2, y2));
    if (a === undefined || b === undefined || a === b) return;

    adjSets[a].add(b);
    adjSets[b].add(a);

    const min = Math.min(a, b);
    const max = Math.max(a, b);
    const key = `${min}-${max}`;
    if (!edgeKeys.has(key)) {
      edgeKeys.add(key);
      edges.push([min, max]);
    }
  };

  const connectChain = (coords: readonly (readonly [number, number])[]) => {
    for (let i = 0; i < coords.length - 1; i++) {
      connectCoords(coords[i][0], coords[i][1], coords[i + 1][0], coords[i + 1][1]);
    }
  };

  // 1. 5x5 grid horizontal & vertical lines
  for (let y = 2; y <= 6; y++) {
    for (let x = 0; x < 4; x++) {
      connectCoords(x, y, x + 1, y);
    }
  }
  for (let x = 0; x <= 4; x++) {
    for (let y = 2; y < 6; y++) {
      connectCoords(x, y, x, y + 1);
    }
  }

  // 2. 5x5 Alquerque diagonals through alternate points where (x + y) is even
  for (let y = 2; y <= 6; y++) {
    for (let x = 0; x <= 4; x++) {
      if ((x + y) % 2 !== 0) continue;
      for (const [dx, dy] of [
        [-1, -1],
        [1, -1],
        [-1, 1],
        [1, 1],
      ] as const) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx >= 0 && nx <= 4 && ny >= 2 && ny <= 6) {
          connectCoords(x, y, nx, ny);
        }
      }
    }
  }

  // 3. Top triangle lines: 2 sides from tip (2,2), middle line, cross row, base row
  connectChain([
    [0, 0],
    [1, 1],
    [2, 2],
  ]);
  connectChain([
    [4, 0],
    [3, 1],
    [2, 2],
  ]);
  connectChain([
    [2, 0],
    [2, 1],
    [2, 2],
  ]);
  connectChain([
    [1, 1],
    [2, 1],
    [3, 1],
  ]);
  connectChain([
    [0, 0],
    [2, 0],
    [4, 0],
  ]);

  // 4. Bottom triangle lines: 2 sides from tip (2,6), middle line, cross row, base row
  connectChain([
    [2, 6],
    [1, 7],
    [0, 8],
  ]);
  connectChain([
    [2, 6],
    [3, 7],
    [4, 8],
  ]);
  connectChain([
    [2, 6],
    [2, 7],
    [2, 8],
  ]);
  connectChain([
    [1, 7],
    [2, 7],
    [3, 7],
  ]);
  connectChain([
    [0, 8],
    [2, 8],
    [4, 8],
  ]);

  const adjacency = adjSets.map((set) => Array.from(set).sort((a, b) => a - b));

  // 5. Precompute all collinear straight-line jump triples (from -> over -> to)
  const jumpsFrom: JumpTriple[][] = points.map(() => []);

  for (const fromPt of points) {
    for (const overId of adjacency[fromPt.id]) {
      const overPt = points[overId];
      const dx1 = overPt.x - fromPt.x;
      const dy1 = overPt.y - fromPt.y;

      for (const toId of adjacency[overId]) {
        if (toId === fromPt.id) continue;
        const toPt = points[toId];
        const dx2 = toPt.x - overPt.x;
        const dy2 = toPt.y - overPt.y;

        // Exact integer collinearity (cross === 0) and strictly forward direction (dot > 0)
        const cross = dx1 * dy2 - dy1 * dx2;
        const dot = dx1 * dx2 + dy1 * dy2;
        if (cross === 0 && dot > 0) {
          jumpsFrom[fromPt.id].push({ from: fromPt.id, over: overId, to: toId });
        }
      }
    }
  }

  const initialTopPoints = points.filter((p) => p.y <= 3).map((p) => p.id);
  const middleRowPoints = points.filter((p) => p.y === 4).map((p) => p.id);
  const initialBottomPoints = points.filter((p) => p.y >= 5).map((p) => p.id);

  return {
    points,
    edges,
    adjacency,
    jumpsFrom,
    pointByCoord,
    initialTopPoints,
    initialBottomPoints,
    middleRowPoints,
  };
}

export const SHOLO_GUTI_BOARD: BuiltBoard = buildTraditionalBoard();

export function getPointIdByCoord(x: number, y: number): number | undefined {
  return SHOLO_GUTI_BOARD.pointByCoord.get(coordKey(x, y));
}
