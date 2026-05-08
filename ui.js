/* ui.js — SVG canvas rendering, interactions */

class UI {
  constructor(graph) {
    this.graph = graph;
    this.svg = document.getElementById('canvas');
    this.edgesLayer = document.getElementById('edges-layer');
    this.nodesLayer = document.getElementById('nodes-layer');

    this.mode = 'addNode';
    this.pendingEdgeFrom = null;   // node id while adding edge by click
    this.dragging = null;          // { nodeId, offsetX, offsetY }
    this.lastResult = null;        // last dijkstra result for highlighting

    // SVG element maps
    this._nodeEls = new Map();     // nodeId -> { g, circle, label, dist }
    this._edgeEls = new Map();     // edgeId -> { g, line, weightLabel }

    this._bindCanvasEvents();
  }

  // ── RENDERING ────────────────────────────────────────────────

  render() {
    this._renderEdges();
    this._renderNodes();
    this._applyHighlights();
  }

  _renderNodes() {
    const existing = new Set(this._nodeEls.keys());
    const current = new Set(this.graph.nodes.keys());

    // Remove deleted
    for (const id of existing) {
      if (!current.has(id)) {
        this._nodeEls.get(id).g.remove();
        this._nodeEls.delete(id);
      }
    }

    // Add/update
    for (const node of this.graph.allNodes()) {
      if (!this._nodeEls.has(node.id)) {
        this._createNodeEl(node);
      }
      this._updateNodePos(node);
    }
  }

  _createNodeEl(node) {
    const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    g.setAttribute('class', 'node-group');
    g.dataset.id = node.id;

    const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    circle.setAttribute('r', 22);
    circle.setAttribute('class', 'node-circle');

    const label = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    label.setAttribute('class', 'node-label');
    label.textContent = node.id;

    const distLabel = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    distLabel.setAttribute('class', 'node-dist');
    distLabel.setAttribute('dy', '-30');
    distLabel.textContent = '';

    g.appendChild(circle);
    g.appendChild(label);
    g.appendChild(distLabel);
    this.nodesLayer.appendChild(g);

    this._bindNodeEvents(g, node.id);
    this._nodeEls.set(node.id, { g, circle, label, distLabel });
  }

  _updateNodePos(node) {
    const el = this._nodeEls.get(node.id);
    if (!el) return;
    el.g.setAttribute('transform', `translate(${node.x},${node.y})`);
  }

  _renderEdges() {
    const existing = new Set(this._edgeEls.keys());
    const current = new Set(this.graph.edges.map(e => e.id));

    // Remove deleted
    for (const id of existing) {
      if (!current.has(id)) {
        this._edgeEls.get(id).g.remove();
        this._edgeEls.delete(id);
      }
    }

    // Add/update
    for (const edge of this.graph.edges) {
      if (!this._edgeEls.has(edge.id)) {
        this._createEdgeEl(edge);
      }
      this._updateEdgePos(edge);
    }
  }

  _createEdgeEl(edge) {
    const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    g.dataset.edgeId = edge.id;

    const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    line.setAttribute('class', 'edge-line');

    // Invisible hit area
    const hitLine = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    hitLine.setAttribute('stroke', 'transparent');
    hitLine.setAttribute('stroke-width', '14');
    hitLine.style.cursor = 'pointer';

    const weightLabel = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    weightLabel.setAttribute('class', 'edge-weight');
    weightLabel.textContent = edge.weight;

    g.appendChild(hitLine);
    g.appendChild(line);
    g.appendChild(weightLabel);
    this.edgesLayer.appendChild(g);

    this._bindEdgeEvents(hitLine, edge.id);
    this._edgeEls.set(edge.id, { g, line, hitLine, weightLabel });
  }

  _updateEdgePos(edge) {
    const el = this._edgeEls.get(edge.id);
    if (!el) return;
    const a = this.graph.getNode(edge.from);
    const b = this.graph.getNode(edge.to);
    if (!a || !b) return;

    const r = 22;
    // For directed edges, shorten line to not overlap arrowhead
    const dx = b.x - a.x, dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len, uy = dy / len;

    const x1 = a.x + ux * r;
    const y1 = a.y + uy * r;
    const x2 = edge.directed ? b.x - ux * (r + 4) : b.x - ux * r;
    const y2 = edge.directed ? b.y - uy * (r + 4) : b.y - uy * r;

    [el.line, el.hitLine].forEach(l => {
      l.setAttribute('x1', x1); l.setAttribute('y1', y1);
      l.setAttribute('x2', x2); l.setAttribute('y2', y2);
    });

    // Weight label at midpoint with slight perpendicular offset
    const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    const perp = 12;
    el.weightLabel.setAttribute('x', mx - uy * perp);
    el.weightLabel.setAttribute('y', my + ux * perp);

    // Arrow marker
    const currentClass = el.line.getAttribute('class') || 'edge-line';
    if (edge.directed) {
      const marker = currentClass.includes('on-path') ? 'url(#arrow-path)'
        : currentClass.includes('visited-edge') ? 'url(#arrow-visited)'
        : 'url(#arrow-default)';
      el.line.setAttribute('marker-end', marker);
    } else {
      el.line.removeAttribute('marker-end');
    }
  }

  _applyHighlights() {
    if (!this.lastResult) return;
    const { dist, edgeIds, nodeIds, sourceId, targetId } = this.lastResult;

    for (const [id, el] of this._nodeEls) {
      el.circle.classList.remove('source', 'visited', 'pending');
      if (id === sourceId) {
        el.circle.classList.add('source');
      } else if (nodeIds.has(id) || (dist.get(id) < Infinity && !targetId)) {
        el.circle.classList.add('visited');
      }
      const d = dist.get(id);
      el.distLabel.textContent = d === Infinity ? '∞' : d === 0 && id === sourceId ? '0' : String(d);
    }

    for (const [id, el] of this._edgeEls) {
      const edge = this.graph.edges.find(e => e.id === id);
      el.line.classList.remove('on-path', 'visited-edge');
      el.weightLabel.classList.remove('on-path');
      if (edgeIds.has(id)) {
        el.line.classList.add('on-path');
        el.weightLabel.classList.add('on-path');
      } else {
        // check if both endpoints reachable (for visited-edge class)
        if (edge) {
          const da = dist.get(edge.from), db = dist.get(edge.to);
          if (da < Infinity && db < Infinity && !targetId) {
            el.line.classList.add('visited-edge');
          }
        }
      }
      // update arrow marker after class change
      if (edge && edge.directed) this._updateEdgePos(edge);
    }
  }

  resetHighlights() {
    this.lastResult = null;
    for (const el of this._nodeEls.values()) {
      el.circle.classList.remove('source', 'visited', 'pending');
      el.distLabel.textContent = '';
    }
    for (const [id, el] of this._edgeEls) {
      el.line.classList.remove('on-path', 'visited-edge');
      el.weightLabel.classList.remove('on-path');
      const edge = this.graph.edges.find(e => e.id === id);
      if (edge && edge.directed) this._updateEdgePos(edge);
    }
  }

  showResult(result) {
    this.lastResult = result;
    this._applyHighlights();
  }

  // ── NODE INTERACTION EVENTS ────────────────────────────────

  _bindNodeEvents(g, nodeId) {
    g.addEventListener('mousedown', (e) => {
      e.stopPropagation();
      if (this.mode === 'move') {
        const svgRect = this.svg.getBoundingClientRect();
        const node = this.graph.getNode(nodeId);
        this.dragging = {
          nodeId,
          offsetX: e.clientX - svgRect.left - node.x,
          offsetY: e.clientY - svgRect.top - node.y,
        };
        return;
      }
      if (this.mode === 'delete') {
        this.graph.removeNode(nodeId);
        this.render();
        this._onGraphChange();
        return;
      }
      if (this.mode === 'addEdge') {
        this._handleEdgeNodeClick(nodeId);
        return;
      }
    });
  }

  _handleEdgeNodeClick(nodeId) {
    if (!this.pendingEdgeFrom) {
      this.pendingEdgeFrom = nodeId;
      const el = this._nodeEls.get(nodeId);
      if (el) el.circle.classList.add('pending');
      document.getElementById('pending-hint').style.display = 'block';
    } else {
      if (this.pendingEdgeFrom === nodeId) {
        // clicked same node, cancel
        this._clearPendingEdge();
        return;
      }
      const weight = parseInt(document.getElementById('ef-weight').value, 10) || 1;
      const directed = document.getElementById('ef-directed').checked;
      const result = this.graph.addEdge(this.pendingEdgeFrom, nodeId, weight, directed);
      if (!result) {
        this._showEdgeError('Edge already exists between these nodes.');
      }
      this._clearPendingEdge();
      this.render();
      this._onGraphChange();
    }
  }

  _clearPendingEdge() {
    if (this.pendingEdgeFrom) {
      const el = this._nodeEls.get(this.pendingEdgeFrom);
      if (el) el.circle.classList.remove('pending');
    }
    this.pendingEdgeFrom = null;
    document.getElementById('pending-hint').style.display = 'none';
  }

  _bindEdgeEvents(hitLine, edgeId) {
    hitLine.addEventListener('mousedown', (e) => {
      e.stopPropagation();
      if (this.mode === 'delete') {
        this.graph.removeEdge(edgeId);
        this.render();
        this._onGraphChange();
      }
    });
  }

  // ── CANVAS EVENTS ────────────────────────────────────────────

  _bindCanvasEvents() {
    this.svg.addEventListener('mousedown', (e) => {
      if (this.mode !== 'addNode') return;
      const rect = this.svg.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      const node = this.graph.addNode(x, y);
      if (node) {
        this.render();
        this._onGraphChange();
      }
    });

    this.svg.addEventListener('mousemove', (e) => {
      if (!this.dragging) return;
      const rect = this.svg.getBoundingClientRect();
      const node = this.graph.getNode(this.dragging.nodeId);
      if (!node) return;
      node.x = e.clientX - rect.left - this.dragging.offsetX;
      node.y = e.clientY - rect.top - this.dragging.offsetY;
      // Clamp
      node.x = Math.max(24, Math.min(rect.width - 24, node.x));
      node.y = Math.max(24, Math.min(rect.height - 24, node.y));
      this._updateNodePos(node);
      for (const edge of this.graph.edges) {
        if (edge.from === node.id || edge.to === node.id) {
          this._updateEdgePos(edge);
        }
      }
    });

    this.svg.addEventListener('mouseup', () => {
      this.dragging = null;
    });

    this.svg.addEventListener('mouseleave', () => {
      this.dragging = null;
    });
  }

  // ── MODE ─────────────────────────────────────────────────────

  setMode(mode) {
    this._clearPendingEdge();
    this.mode = mode;
    const hints = {
      addNode: 'Click canvas to place a node',
      addEdge: 'Click two nodes to connect, or use form below',
      move: 'Drag nodes to reposition',
      delete: 'Click a node or edge to delete it',
    };
    document.getElementById('canvas-hint').textContent = hints[mode] || '';

    // Canvas cursor
    const cursors = { addNode: 'crosshair', addEdge: 'pointer', move: 'grab', delete: 'not-allowed' };
    this.svg.style.cursor = cursors[mode] || 'default';

    document.getElementById('edge-form-section').style.display =
      mode === 'addEdge' ? 'block' : 'none';
  }

  // ── GRAPH CHANGE CALLBACK ─────────────────────────────────────

  _onGraphChange() {
    // Notify main.js to update dropdowns etc.
    if (typeof onGraphChange === 'function') onGraphChange();
  }

  _showEdgeError(msg) {
    const el = document.getElementById('ef-error');
    el.textContent = msg;
    setTimeout(() => { el.textContent = ''; }, 3000);
  }

  showEdgeFormError(msg) { this._showEdgeError(msg); }
}
