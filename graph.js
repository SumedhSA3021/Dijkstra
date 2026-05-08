/* graph.js — Graph data structure & Dijkstra's algorithm */

class Graph {
  constructor() {
    this.nodes = new Map(); // id -> { id, x, y }
    this.edges = [];        // { id, from, to, weight, directed }
    this._nodeCounter = 0;
  }

  // ── NODE MANAGEMENT ───────────────────────────────────────────

  _nextLabel() {
    // A, B, ..., Z, AA, AB, ...
    let n = this._nodeCounter;
    this._nodeCounter++;
    let label = '';
    do {
      label = String.fromCharCode(65 + (n % 26)) + label;
      n = Math.floor(n / 26) - 1;
    } while (n >= 0);
    return label;
  }

  addNode(x, y, id) {
    id = id || this._nextLabel();
    if (this.nodes.has(id)) return null;
    const node = { id, x, y };
    this.nodes.set(id, node);
    return node;
  }

  removeNode(id) {
    if (!this.nodes.has(id)) return false;
    this.nodes.delete(id);
    this.edges = this.edges.filter(e => e.from !== id && e.to !== id);
    return true;
  }

  getNode(id) { return this.nodes.get(id) || null; }

  allNodes() { return Array.from(this.nodes.values()); }

  // ── EDGE MANAGEMENT ───────────────────────────────────────────

  addEdge(from, to, weight, directed) {
    if (!this.nodes.has(from) || !this.nodes.has(to)) return null;
    weight = parseInt(weight, 10);
    if (!isFinite(weight) || weight < 1) return null;
    // Prevent duplicate (same endpoints, same direction)
    const dup = this.edges.find(e => {
      if (directed) return e.from === from && e.to === to && e.directed;
      return (
        (!e.directed && ((e.from === from && e.to === to) || (e.from === to && e.to === from)))
      );
    });
    if (dup) return null;
    const edge = { id: `${from}-${to}-${Date.now()}`, from, to, weight, directed: !!directed };
    this.edges.push(edge);
    return edge;
  }

  removeEdge(edgeId) {
    const before = this.edges.length;
    this.edges = this.edges.filter(e => e.id !== edgeId);
    return this.edges.length < before;
  }

  getEdgeAt(x, y, threshold = 8) {
    for (const e of this.edges) {
      const a = this.nodes.get(e.from);
      const b = this.nodes.get(e.to);
      if (!a || !b) continue;
      const d = pointToSegmentDist(x, y, a.x, a.y, b.x, b.y);
      if (d <= threshold) return e;
    }
    return null;
  }

  clear() {
    this.nodes.clear();
    this.edges = [];
    this._nodeCounter = 0;
  }

  // ── ADJACENCY ────────────────────────────────────────────────

  // Returns neighbors reachable from `nodeId` respecting direction
  neighbors(nodeId) {
    const result = [];
    for (const e of this.edges) {
      if (e.from === nodeId) {
        result.push({ node: e.to, weight: e.weight, edgeId: e.id });
      } else if (!e.directed && e.to === nodeId) {
        result.push({ node: e.from, weight: e.weight, edgeId: e.id });
      }
    }
    return result;
  }

  // ── DIJKSTRA ─────────────────────────────────────────────────

  /**
   * Run Dijkstra from `sourceId`.
   * Returns { dist, prev, prevEdge, log }
   *   dist: Map<nodeId, number | Infinity>
   *   prev: Map<nodeId, nodeId | null>
   *   prevEdge: Map<nodeId, edgeId | null>
   *   log: Array<{ node, dist, via }>
   */
  dijkstra(sourceId) {
    const dist = new Map();
    const prev = new Map();
    const prevEdge = new Map();
    const visited = new Set();
    const log = [];

    for (const id of this.nodes.keys()) {
      dist.set(id, Infinity);
      prev.set(id, null);
      prevEdge.set(id, null);
    }
    dist.set(sourceId, 0);

    // Min-priority queue via simple sorted array (fine for typical graph sizes)
    const pq = [{ node: sourceId, d: 0 }];

    while (pq.length > 0) {
      pq.sort((a, b) => a.d - b.d);
      const { node: u, d: du } = pq.shift();

      if (visited.has(u)) continue;
      visited.add(u);

      log.push({
        node: u,
        dist: du,
        via: prev.get(u)
      });

      for (const { node: v, weight, edgeId } of this.neighbors(u)) {
        if (visited.has(v)) continue;
        const alt = du + weight;
        if (alt < dist.get(v)) {
          dist.set(v, alt);
          prev.set(v, u);
          prevEdge.set(v, edgeId);
          pq.push({ node: v, d: alt });
        }
      }
    }

    return { dist, prev, prevEdge, log };
  }

  /**
   * Reconstruct path from source to target using prev map.
   * Returns array of node IDs forming the path, or [] if unreachable.
   */
  reconstructPath(prev, target) {
    const path = [];
    let cur = target;
    while (cur !== null) {
      path.unshift(cur);
      cur = prev.get(cur);
      if (cur === undefined) return []; // unreachable
    }
    return path;
  }

  /**
   * Get set of edge IDs on the shortest-path tree (all paths from source),
   * or only the path to target if provided.
   */
  pathEdges(prev, prevEdge, target) {
    const edgeIds = new Set();
    const nodeIds = new Set();

    const traceBack = (t) => {
      let cur = t;
      while (cur !== null) {
        nodeIds.add(cur);
        const eId = prevEdge.get(cur);
        if (eId) edgeIds.add(eId);
        const p = prev.get(cur);
        if (p === undefined || p === null) break;
        cur = p;
      }
    };

    if (target) {
      traceBack(target);
    } else {
      for (const id of prev.keys()) {
        traceBack(id);
      }
    }

    return { edgeIds, nodeIds };
  }

  // ── SAMPLE GRAPH ─────────────────────────────────────────────

  loadSample() {
    this.clear();
    const W = 700, H = 460;
    const positions = [
      { id: 'A', x: W * 0.12, y: H * 0.50 },
      { id: 'B', x: W * 0.28, y: H * 0.18 },
      { id: 'C', x: W * 0.28, y: H * 0.78 },
      { id: 'D', x: W * 0.50, y: H * 0.38 },
      { id: 'E', x: W * 0.50, y: H * 0.72 },
      { id: 'F', x: W * 0.72, y: H * 0.20 },
      { id: 'G', x: W * 0.72, y: H * 0.60 },
      { id: 'H', x: W * 0.88, y: H * 0.42 },
    ];
    for (const p of positions) {
      this.addNode(p.x, p.y, p.id);
      // keep counter in sync
      this._nodeCounter = Math.max(this._nodeCounter,
        p.id.charCodeAt(0) - 64);
    }

    // Mix of directed and undirected edges
    // undirected
    this.addEdge('A', 'B', 4, false);
    this.addEdge('A', 'C', 2, false);
    this.addEdge('B', 'D', 5, false);
    this.addEdge('C', 'E', 3, false);
    this.addEdge('D', 'F', 2, false);
    this.addEdge('G', 'H', 2, false);
    // directed
    this.addEdge('B', 'C', 1, true);  // B→C only
    this.addEdge('D', 'G', 3, true);  // D→G only
    this.addEdge('E', 'G', 6, true);  // E→G only
    this.addEdge('F', 'H', 4, true);  // F→H only
    this.addEdge('G', 'F', 7, true);  // G→F only (creates asymmetry)
    this.addEdge('H', 'G', 1, true);  // H→G (back-edge, interesting path)
  }
}

// ── UTILITY ──────────────────────────────────────────────────────

function pointToSegmentDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - ax, py - ay);
  let t = ((px - ax) * dx + (py - ay) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}
