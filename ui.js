/* ui.js — SVG canvas rendering, interactions (Optimized for Scaling & Touch) */

class UI {
  constructor(graph) {
    this.graph = graph;
    this.svg = document.getElementById('canvas');
    this.edgesLayer = document.getElementById('edges-layer');
    this.nodesLayer = document.getElementById('nodes-layer');

    this.mode = 'addNode';
    this.pendingEdgeFrom = null;
    this.dragging = null;
    this.lastResult = null;

    this._nodeEls = new Map();
    this._edgeEls = new Map();

    // Set internal coordinate system for consistent scaling
    this.svg.setAttribute('viewBox', '0 0 800 600');
    this.svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');

    this._bindCanvasEvents();
  }

  // Helper: get SVG-local coords handling CSS scaling and transforms
  _getPointerPos(e) {
    const touch = e.touches ? e.touches[0] : (e.changedTouches ? e.changedTouches[0] : e);
    const point = this.svg.createSVGPoint();
    point.x = touch.clientX;
    point.y = touch.clientY;

    // This converts screen pixels to SVG user units regardless of CSS scaling
    const ctm = this.svg.getScreenCTM().inverse();
    const svgPt = point.matrixTransform(ctm);

    return {
      x: svgPt.x,
      y: svgPt.y,
      rect: this.svg.viewBox.baseVal // Use viewBox for bounds instead of clientRect
    };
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
    for (const id of existing) {
      if (!current.has(id)) { this._nodeEls.get(id).g.remove(); this._nodeEls.delete(id); }
    }
    for (const node of this.graph.allNodes()) {
      if (!this._nodeEls.has(node.id)) this._createNodeEl(node);
      this._updateNodePos(node);
    }
  }

  _createNodeEl(node) {
    const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    g.setAttribute('class', 'node-group');
    g.dataset.id = node.id;

    const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    circle.setAttribute('r', this._nodeRadius());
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

  _nodeRadius() {
    return window.innerWidth <= 480 ? 18 : 22;
  }

  _updateNodePos(node) {
    const el = this._nodeEls.get(node.id);
    if (!el) return;
    el.g.setAttribute('transform', `translate(${node.x},${node.y})`);
  }

  _renderEdges() {
    const existing = new Set(this._edgeEls.keys());
    const current = new Set(this.graph.edges.map(e => e.id));
    for (const id of existing) {
      if (!current.has(id)) { this._edgeEls.get(id).g.remove(); this._edgeEls.delete(id); }
    }
    for (const edge of this.graph.edges) {
      if (!this._edgeEls.has(edge.id)) this._createEdgeEl(edge);
      this._updateEdgePos(edge);
    }
  }

  _createEdgeEl(edge) {
    const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    g.dataset.edgeId = edge.id;
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    line.setAttribute('class', 'edge-line');
    const hitLine = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    hitLine.setAttribute('stroke', 'transparent');
    hitLine.setAttribute('stroke-width', '25'); // Thicker for mobile thumbs
    hitLine.style.cursor = 'pointer';
    const weightLabel = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    weightLabel.setAttribute('class', 'edge-weight');
    weightLabel.textContent = edge.weight;
    g.appendChild(hitLine); g.appendChild(line); g.appendChild(weightLabel);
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
    const r = this._nodeRadius();
    const dx = b.x - a.x, dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len, uy = dy / len;
    const x1 = a.x + ux * r, y1 = a.y + uy * r;
    const x2 = edge.directed ? b.x - ux * (r + 4) : b.x - ux * r;
    const y2 = edge.directed ? b.y - uy * (r + 4) : b.y - uy * r;
    [el.line, el.hitLine].forEach(l => {
      l.setAttribute('x1', x1); l.setAttribute('y1', y1);
      l.setAttribute('x2', x2); l.setAttribute('y2', y2);
    });
    const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    const perp = 14;
    el.weightLabel.setAttribute('x', mx - uy * perp);
    el.weightLabel.setAttribute('y', my + ux * perp);
    const currentClass = el.line.getAttribute('class') || 'edge-line';
    if (edge.directed) {
      const marker = currentClass.includes('on-path') ? 'url(#arrow-path)'
        : currentClass.includes('visited-edge') ? 'url(#arrow-visited)' : 'url(#arrow-default)';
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
      if (id === sourceId) el.circle.classList.add('source');
      else if (nodeIds.has(id) || (dist.get(id) < Infinity && !targetId)) el.circle.classList.add('visited');
      const d = dist.get(id);
      el.distLabel.textContent = d === Infinity ? '∞' : d === 0 && id === sourceId ? '0' : String(d);
    }
    for (const [id, el] of this._edgeEls) {
      const edge = this.graph.edges.find(e => e.id === id);
      el.line.classList.remove('on-path', 'visited-edge');
      el.weightLabel.classList.remove('on-path');
      if (edgeIds.has(id)) { el.line.classList.add('on-path'); el.weightLabel.classList.add('on-path'); }
      else if (edge) {
        const da = dist.get(edge.from), db = dist.get(edge.to);
        if (da < Infinity && db < Infinity && !targetId) el.line.classList.add('visited-edge');
      }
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

  showResult(result) { this.lastResult = result; this._applyHighlights(); }

  // ── NODE EVENTS ────────────────────────────────────────────

  _bindNodeEvents(g, nodeId) {
    const handler = (e) => {
      e.stopPropagation();
      if (e.cancelable) e.preventDefault();
      if (this.mode === 'move') {
        const pos = this._getPointerPos(e);
        const node = this.graph.getNode(nodeId);
        this.dragging = { nodeId, offsetX: pos.x - node.x, offsetY: pos.y - node.y };
        return;
      }
      if (this.mode === 'delete') {
        this.graph.removeNode(nodeId); this.render(); this._onGraphChange(); return;
      }
      if (this.mode === 'addEdge') { this._handleEdgeNodeClick(nodeId); return; }
    };
    g.addEventListener('mousedown', handler);
    g.addEventListener('touchstart', handler, { passive: false });
  }

  _handleEdgeNodeClick(nodeId) {
    if (!this.pendingEdgeFrom) {
      this.pendingEdgeFrom = nodeId;
      const el = this._nodeEls.get(nodeId);
      if (el) el.circle.classList.add('pending');
      document.getElementById('pending-hint').style.display = 'block';
    } else {
      if (this.pendingEdgeFrom === nodeId) { this._clearPendingEdge(); return; }
      const weight = parseInt(document.getElementById('ef-weight').value, 10) || 1;
      const directed = document.getElementById('ef-directed').checked;
      const result = this.graph.addEdge(this.pendingEdgeFrom, nodeId, weight, directed);
      if (!result) this._showEdgeError('Edge already exists between these nodes.');
      this._clearPendingEdge(); this.render(); this._onGraphChange();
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
    const handler = (e) => {
      e.stopPropagation();
      if (e.cancelable) e.preventDefault();
      if (this.mode === 'delete') {
        this.graph.removeEdge(edgeId); this.render(); this._onGraphChange();
      }
    };
    hitLine.addEventListener('mousedown', handler);
    hitLine.addEventListener('touchstart', handler, { passive: false });
  }

  // ── CANVAS EVENTS ──────────────────────────────────────────

  _bindCanvasEvents() {
    const addNodeHandler = (e) => {
      if (this.mode !== 'addNode' || this.dragging) return;
      const pos = this._getPointerPos(e);
      const node = this.graph.addNode(pos.x, pos.y);
      if (node) { this.render(); this._onGraphChange(); }
    };

    this.svg.addEventListener('mousedown', addNodeHandler);
    this.svg.addEventListener('touchstart', (e) => {
      if (this.mode !== 'addNode') return;
      if (e.cancelable) e.preventDefault();
      addNodeHandler(e);
    }, { passive: false });

    // Universal Pointer Move for dragging
    const moveHandler = (e) => {
      if (!this.dragging) return;
      if (e.cancelable) e.preventDefault();
      const pos = this._getPointerPos(e);
      const node = this.graph.getNode(this.dragging.nodeId);
      if (!node) return;

      node.x = pos.x - this.dragging.offsetX;
      node.y = pos.y - this.dragging.offsetY;

      // Clamp within internal viewBox (800x600)
      node.x = Math.max(24, Math.min(776, node.x));
      node.y = Math.max(24, Math.min(576, node.y));

      this._updateNodePos(node);
      for (const edge of this.graph.edges) {
        if (edge.from === node.id || edge.to === node.id) this._updateEdgePos(edge);
      }
    };

    this.svg.addEventListener('mousemove', moveHandler);
    this.svg.addEventListener('touchmove', moveHandler, { passive: false });

    const stopDrag = () => { this.dragging = null; };
    this.svg.addEventListener('mouseup', stopDrag);
    this.svg.addEventListener('mouseleave', stopDrag);
    this.svg.addEventListener('touchend', stopDrag);
    this.svg.addEventListener('touchcancel', stopDrag);
  }

  setMode(mode) {
    this._clearPendingEdge();
    this.mode = mode;
    const hints = {
      addNode: 'Tap canvas to place a node',
      addEdge: 'Tap two nodes to connect',
      move: 'Drag nodes to reposition',
      delete: 'Tap a node or edge to delete',
    };
    document.getElementById('canvas-hint').textContent = hints[mode] || '';
    const cursors = { addNode: 'crosshair', addEdge: 'pointer', move: 'grab', delete: 'not-allowed' };
    this.svg.style.cursor = cursors[mode] || 'default';
    document.getElementById('edge-form-section').style.display = mode === 'addEdge' ? 'block' : 'none';
  }

  _onGraphChange() { if (typeof onGraphChange === 'function') onGraphChange(); }
  _showEdgeError(msg) {
    const el = document.getElementById('ef-error');
    el.textContent = msg; setTimeout(() => { el.textContent = ''; }, 3000);
  }
  showEdgeFormError(msg) { this._showEdgeError(msg); }
}