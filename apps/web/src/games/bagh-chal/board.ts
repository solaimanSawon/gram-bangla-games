import type { BoardEdge, BoardPoint, JumpTriple } from './types';

interface BuiltBaghChalBoard {
  points: readonly BoardPoint[];
  edges: readonly BoardEdge[];
  adjacency: readonly (readonly number[])[];
  jumpsFrom: readonly (readonly JumpTriple[])[];
  cornerPoints: readonly number[];
  pointByCoord: ReadonlyMap<string, number>;
}

function coordKey(x: number, y: number): string {
  return `${x},${y}`;
}

/**
 * Generates the traditional 5x5 Bagh-Chal (বাঘ-ছাগল) Alquerque board graph
 * purely from coordinates (x in 0..4, y in 0..4):
 * - 25 points
 * - Horizontal & vertical grid lines
 * - Diagonal lines only through alternate points where (x + y) is even
 */
function buildBaghChalBoard(): BuiltBaghChalBoard {
  const points: BoardPoint[] = [];
  const pointByCoord = new Map<string, number>();

  for (let y = 0; y < 5; y++) {
    for (let x = 0; x < 5; x++) {
      const id = points.length;
      points.push({ id, x, y });
      pointByCoord.set(coordKey(x, y), id);
    }
  }

  const adjSets: Set<number>[] = points.map(() => new Set<number>());
  const edgeKeys = new Set<string>();
  const edges: BoardEdge[] = [];

  const connect = (x1: number, y1: number, x2: number, y2: number) => {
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

  // Horizontal & vertical lines
  for (let y = 0; y < 5; y++) {
    for (let x = 0; x < 4; x++) {
      connect(x, y, x + 1, y);
    }
  }
  for (let x = 0; x < 5; x++) {
    for (let y = 0; y < 4; y++) {
      connect(x, y, x, y + 1);
    }
  }

  // Diagonal lines through even-parity (x + y) intersections
  for (let y = 0; y < 5; y++) {
    for (let x = 0; x < 5; x++) {
      if ((x + y) % 2 !== 0) continue;
      for (const [dx, dy] of [
        [-1, -1],
        [1, -1],
        [-1, 1],
        [1, 1],
      ] as const) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx >= 0 && nx < 5 && ny >= 0 && ny < 5) {
          connect(x, y, nx, ny);
        }
      }
    }
  }

  const adjacency = adjSets.map((set) => Array.from(set).sort((a, b) => a - b));

  // Precompute all straight-line jump triples (from -> over -> to)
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

        const cross = dx1 * dy2 - dy1 * dx2;
        const dot = dx1 * dx2 + dy1 * dy2;
        if (cross === 0 && dot > 0) {
          jumpsFrom[fromPt.id].push({ from: fromPt.id, over: overId, to: toId });
        }
      }
    }
  }

  const cornerPoints = [
    pointByCoord.get('0,0')!,
    pointByCoord.get('4,0')!,
    pointByCoord.get('0,4')!,
    pointByCoord.get('4,4')!,
  ];

  return {
    points,
    edges,
    adjacency,
    jumpsFrom,
    cornerPoints,
    pointByCoord,
  };
}

export const BAGH_CHAL_BOARD: BuiltBaghChalBoard = buildBaghChalBoard();

export function getPointIdByCoord(x: number, y: number): number | undefined {
  return BAGH_CHAL_BOARD.pointByCoord.get(coordKey(x, y));
}
