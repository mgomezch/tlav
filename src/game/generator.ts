import type { LevelSpec, NodeSpec } from './types';

interface DraftNode {
  id: number;
  x: number;
  y: number;
  radius: number;
  degree: number;
}

let generatedLevelCounter = 1;

function rand(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function orient2d(ax: number, ay: number, bx: number, by: number, cx: number, cy: number): number {
  return (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
}

function onSegment(ax: number, ay: number, bx: number, by: number, px: number, py: number): boolean {
  const eps = 1e-6;
  return (
    px >= Math.min(ax, bx) - eps &&
    px <= Math.max(ax, bx) + eps &&
    py >= Math.min(ay, by) - eps &&
    py <= Math.max(ay, by) + eps
  );
}

/**
 * Exact 2D closed-segment intersection test for non-adjacent edges.
 */
export function segmentsIntersect(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
  dx: number,
  dy: number,
): boolean {
  const eps = 1e-7;
  const o1 = orient2d(ax, ay, bx, by, cx, cy);
  const o2 = orient2d(ax, ay, bx, by, dx, dy);
  const o3 = orient2d(cx, cy, dx, dy, ax, ay);
  const o4 = orient2d(cx, cy, dx, dy, bx, by);

  if (((o1 > eps && o2 < -eps) || (o1 < -eps && o2 > eps)) &&
      ((o3 > eps && o4 < -eps) || (o3 < -eps && o4 > eps))) {
    return true;
  }

  if (Math.abs(o1) <= eps && onSegment(ax, ay, bx, by, cx, cy)) return true;
  if (Math.abs(o2) <= eps && onSegment(ax, ay, bx, by, dx, dy)) return true;
  if (Math.abs(o3) <= eps && onSegment(cx, cy, dx, dy, ax, ay)) return true;
  if (Math.abs(o4) <= eps && onSegment(cx, cy, dx, dy, bx, by)) return true;

  return false;
}

export function pointToSegmentDist(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  if (len2 <= 1e-9) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2));
  const projX = ax + t * dx;
  const projY = ay + t * dy;
  return Math.hypot(px - projX, py - projY);
}

function minIncidentAngle(
  node: DraftNode,
  targetX: number,
  targetY: number,
  nodes: DraftNode[],
  edges: [number, number][],
): number {
  const desired = Math.atan2(targetY - node.y, targetX - node.x);
  let minAngle = Math.PI;
  for (const [a, b] of edges) {
    let other: DraftNode | undefined;
    if (a === node.id) other = nodes[b];
    else if (b === node.id) other = nodes[a];
    if (!other) continue;
    const ang = Math.atan2(other.y - node.y, other.x - node.x);
    let diff = Math.abs(desired - ang);
    if (diff > Math.PI) diff = Math.PI * 2 - diff;
    if (diff < minAngle) minAngle = diff;
  }
  return minAngle;
}

function edgeIsPlanarAndClear(
  u: DraftNode,
  v: DraftNode,
  nodes: DraftNode[],
  edges: [number, number][],
  minAngleRad: number,
  ringPadding: number,
): boolean {
  // Prevent narrow wedge edges at shared vertices
  if (minIncidentAngle(u, v.x, v.y, nodes, edges) < minAngleRad) return false;
  if (minIncidentAngle(v, u.x, u.y, nodes, edges) < minAngleRad) return false;

  // Reject any intersection with existing non-adjacent edges
  for (const [aId, bId] of edges) {
    if (aId === u.id || bId === u.id || aId === v.id || bId === v.id) continue;
    const a = nodes[aId];
    const b = nodes[bId];
    if (segmentsIntersect(u.x, u.y, v.x, v.y, a.x, a.y, b.x, b.y)) {
      return false;
    }
  }

  // Reject edges that cut through or graze any unrelated node's orbit ring
  for (const other of nodes) {
    if (other.id === u.id || other.id === v.id) continue;
    const d = pointToSegmentDist(other.x, other.y, u.x, u.y, v.x, v.y);
    if (d < other.radius + ringPadding) {
      return false;
    }
  }

  return true;
}

/**
 * Generates a guaranteed-planar (zero crossing edges), non-overlapping,
 * connected network graph whose size, connectivity, and pace grow gently
 * with `wave` (1, 2, 3, ... infinity).
 */
export function generateEndlessLevel(wave: number): LevelSpec {
  const safeWave = Math.max(1, Math.floor(wave));
  const nodeCount = Math.max(3, Math.round(2.6 + safeWave * 0.72));
  const maxDegree = safeWave >= 8 ? 4 : 3;
  const targetExtraEdges = Math.min(
    Math.floor(nodeCount * 0.42),
    Math.max(0, Math.floor((safeWave - 1) * 0.35)),
  );

  const ringGap = 5.0;
  const nodes: DraftNode[] = [
    {
      id: 0,
      x: 0,
      y: 0,
      radius: Number(rand(9.2, 11.4).toFixed(1)),
      degree: 0,
    },
  ];
  const edges: [number, number][] = [];

  // Phase 1: Grow a strictly planar, well-spaced spanning tree outward
  for (let nextId = 1; nextId < nodeCount; nextId++) {
    const newRadius = Number(rand(8.5, 11.5).toFixed(1));
    let placed = false;

    // Prefer growing from lower-degree nodes for balanced, organic branching
    const parentCandidates = [...nodes]
      .filter((n) => n.degree < maxDegree)
      .sort((a, b) => a.degree - b.degree + (Math.random() - 0.5) * 1.1);

    const orderedParents = parentCandidates.length > 0 ? parentCandidates : [...nodes];

    for (let attempt = 0; attempt < 96 && !placed; attempt++) {
      const parent = orderedParents[attempt % orderedParents.length];
      const angle = Math.random() * Math.PI * 2;
      const dist = parent.radius + newRadius + rand(ringGap + 1.5, ringGap + 8.5);
      const cx = parent.x + Math.cos(angle) * dist;
      const cy = parent.y + Math.sin(angle) * dist;

      // Check orbit ring clearance against all existing nodes
      let overlaps = false;
      for (const other of nodes) {
        if (Math.hypot(cx - other.x, cy - other.y) < newRadius + other.radius + ringGap) {
          overlaps = true;
          break;
        }
      }
      if (overlaps) continue;

      const candidate: DraftNode = {
        id: nextId,
        x: cx,
        y: cy,
        radius: newRadius,
        degree: 0,
      };

      if (!edgeIsPlanarAndClear(parent, candidate, nodes, edges, 0.52, 1.8)) {
        continue;
      }

      candidate.degree = 1;
      parent.degree++;
      nodes.push(candidate);
      edges.push([parent.id, candidate.id]);
      placed = true;
    }

    // Guaranteed fallback: place outside the current outer perimeter connected to nearest boundary node
    if (!placed) {
      let maxExtent = 0;
      for (const n of nodes) {
        maxExtent = Math.max(maxExtent, Math.hypot(n.x, n.y) + n.radius);
      }

      for (let step = 0; step < 36 && !placed; step++) {
        const theta = (step / 36) * Math.PI * 2 + Math.random() * 0.15;
        const r = maxExtent + newRadius + ringGap + 3.0 + Math.floor(step / 12) * 8.0;
        const cx = Math.cos(theta) * r;
        const cy = Math.sin(theta) * r;

        // Pick closest existing node as parent
        const sortedParents = [...nodes].sort(
          (a, b) => Math.hypot(cx - a.x, cy - a.y) - Math.hypot(cx - b.x, cy - b.y),
        );
        const candidate: DraftNode = { id: nextId, x: cx, y: cy, radius: newRadius, degree: 0 };

        for (const parent of sortedParents) {
          if (edgeIsPlanarAndClear(parent, candidate, nodes, edges, 0.35, 1.0)) {
            candidate.degree = 1;
            parent.degree++;
            nodes.push(candidate);
            edges.push([parent.id, candidate.id]);
            placed = true;
            break;
          }
        }
      }
    }
  }

  // Phase 2: Add a controlled number of short, strictly planar cycle edges
  if (targetExtraEdges > 0) {
    const edgeSet = new Set<string>(
      edges.map(([a, b]) => (a < b ? `${a}-${b}` : `${b}-${a}`)),
    );

    const candidatePairs: Array<{ a: number; b: number; dist: number }> = [];
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const key = `${i}-${j}`;
        if (edgeSet.has(key)) continue;
        const d = Math.hypot(nodes[i].x - nodes[j].x, nodes[i].y - nodes[j].y);
        // Only connect reasonably close neighbors so links never stretch across the whole graph
        const maxLinkLen = (nodes[i].radius + nodes[j].radius) * 2.55;
        if (d <= maxLinkLen) {
          candidatePairs.push({ a: i, b: j, dist: d });
        }
      }
    }

    candidatePairs.sort((p, q) => p.dist - q.dist);

    let added = 0;
    for (const pair of candidatePairs) {
      if (added >= targetExtraEdges) break;
      const u = nodes[pair.a];
      const v = nodes[pair.b];
      if (u.degree >= maxDegree || v.degree >= maxDegree) continue;

      if (edgeIsPlanarAndClear(u, v, nodes, edges, 0.56, 2.0)) {
        edges.push([u.id, v.id]);
        u.degree++;
        v.degree++;
        added++;
      }
    }
  }

  // Center the generated graph around (0, 0)
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const n of nodes) {
    minX = Math.min(minX, n.x - n.radius);
    maxX = Math.max(maxX, n.x + n.radius);
    minY = Math.min(minY, n.y - n.radius);
    maxY = Math.max(maxY, n.y + n.radius);
  }
  const midX = (minX + maxX) * 0.5;
  const midY = (minY + maxY) * 0.5;
  for (const n of nodes) {
    n.x = Number((n.x - midX).toFixed(2));
    n.y = Number((n.y - midY).toFixed(2));
  }

  // Choose initial infected nodes (spread out nicely, leaving healthy territory to defend)
  const infectedCount = Math.min(
    nodes.length - 1,
    Math.max(1, Math.round(1 + safeWave * 0.28)),
  );
  const infectedIds = new Set<number>();

  // Start with a random perimeter/outer node, then pick nodes maximizing distance from already infected
  const byOuter = [...nodes].sort(
    (a, b) => Math.hypot(b.x, b.y) - Math.hypot(a.x, a.y),
  );
  const firstInfected = byOuter[Math.floor(Math.random() * Math.min(3, byOuter.length))];
  infectedIds.add(firstInfected.id);

  while (infectedIds.size < infectedCount) {
    let bestId = -1;
    let bestMinDist = -1;
    for (const n of nodes) {
      if (infectedIds.has(n.id)) continue;
      let minDist = Infinity;
      for (const infId of infectedIds) {
        const inf = nodes[infId];
        minDist = Math.min(minDist, Math.hypot(n.x - inf.x, n.y - inf.y));
      }
      // Small jitter so layouts feel varied
      const score = minDist + rand(-6, 6);
      if (score > bestMinDist) {
        bestMinDist = score;
        bestId = n.id;
      }
    }
    if (bestId === -1) break;
    infectedIds.add(bestId);
  }

  const levelNodes: NodeSpec[] = nodes.map((n) => {
    const isInfected = infectedIds.has(n.id);
    const maxInfection = Math.round(900 + (n.radius - 8.5) * 90 + Math.min(350, (safeWave - 1) * 14));
    const initialInfection = isInfected
      ? Number(rand(0.65, 1.0).toFixed(2))
      : 0;

    return {
      id: n.id,
      x: n.x,
      y: n.y,
      radius: n.radius,
      maxInfection,
      initialInfection,
    };
  });

  // Start player on the first infected node so action begins right away
  const startNodeId = firstInfected.id;
  const cycles = edges.length - (nodes.length - 1);
  const cycleDesc = cycles === 0 ? 'Tree' : cycles === 1 ? '1 Loop' : `${cycles} Loops`;

  return {
    id: 10000 + generatedLevelCounter++,
    name: `WAVE ${String(safeWave).padStart(2, '0')}`,
    shortLabel: `Wave ${safeWave}`,
    subtitle: `${nodes.length} Nodes · ${edges.length} Links (${cycleDesc})`,
    nodes: levelNodes,
    edges,
    startNodeId,
    spawnRateMultiplier: Number((1.0 + Math.min(0.65, (safeWave - 1) * 0.025)).toFixed(3)),
    virusSpeedMultiplier: Number((1.0 + Math.min(0.55, (safeWave - 1) * 0.02)).toFixed(3)),
  };
}
