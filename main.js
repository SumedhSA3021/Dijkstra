/* main.js — App entry point */

const graph = new Graph();
const ui = new UI(graph);

// ── GLOBAL CALLBACK from UI ────────────────────────────────────
function onGraphChange() {
  updateNodeDropdowns();
}

// ── TOOLBAR MODE ───────────────────────────────────────────────
document.querySelectorAll('.mode-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.mode-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    ui.setMode(btn.dataset.mode);
  });
});

// ── EDGE FORM ──────────────────────────────────────────────────
document.getElementById('ef-submit').addEventListener('click', () => {
  const from = document.getElementById('ef-from').value.trim().toUpperCase();
  const to = document.getElementById('ef-to').value.trim().toUpperCase();
  const weightStr = document.getElementById('ef-weight').value.trim();
  const directed = document.getElementById('ef-directed').checked;

  if (!from || !to) { ui.showEdgeFormError('Enter both From and To node names.'); return; }
  if (!graph.getNode(from)) { ui.showEdgeFormError(`Node "${from}" does not exist.`); return; }
  if (!graph.getNode(to)) { ui.showEdgeFormError(`Node "${to}" does not exist.`); return; }

  const weight = parseInt(weightStr, 10);
  if (!weightStr || isNaN(weight) || weight < 1) {
    ui.showEdgeFormError('Weight must be a positive integer.'); return;
  }

  const edge = graph.addEdge(from, to, weight, directed);
  if (!edge) { ui.showEdgeFormError('Edge already exists between these nodes.'); return; }

  document.getElementById('ef-error').textContent = '';
  ui.render();
  onGraphChange();
});

// ── NODE DROPDOWNS ─────────────────────────────────────────────
function updateNodeDropdowns() {
  const sourceEl = document.getElementById('algo-source');
  const targetEl = document.getElementById('algo-target');

  const prevSource = sourceEl.value;
  const prevTarget = targetEl.value;

  const ids = Array.from(graph.nodes.keys()).sort();

  sourceEl.innerHTML = '<option value="">-- node --</option>';
  targetEl.innerHTML = '<option value="">(all)</option>';

  for (const id of ids) {
    const opt1 = document.createElement('option');
    opt1.value = id; opt1.textContent = id;
    if (id === prevSource) opt1.selected = true;
    sourceEl.appendChild(opt1);

    const opt2 = document.createElement('option');
    opt2.value = id; opt2.textContent = id;
    if (id === prevTarget) opt2.selected = true;
    targetEl.appendChild(opt2);
  }
}

// ── RUN DIJKSTRA ───────────────────────────────────────────────
document.getElementById('btn-run').addEventListener('click', () => {
  const sourceId = document.getElementById('algo-source').value;
  const targetId = document.getElementById('algo-target').value;

  if (!sourceId) { alert('Please select a source node.'); return; }
  if (!graph.getNode(sourceId)) { alert('Source node not found.'); return; }

  // Warn if source has no edges
  const hasEdges = graph.edges.some(e => e.from === sourceId || (!e.directed && e.to === sourceId));
  if (!hasEdges) {
    const go = confirm(`Node "${sourceId}" has no outgoing edges. Run anyway?`);
    if (!go) return;
  }

  const { dist, prev, prevEdge, log } = graph.dijkstra(sourceId);

  // Determine highlighted edges and nodes
  let edgeIds, nodeIds;
  if (targetId && graph.getNode(targetId)) {
    const r = graph.pathEdges(prev, prevEdge, targetId);
    edgeIds = r.edgeIds;
    nodeIds = r.nodeIds;
  } else {
    const r = graph.pathEdges(prev, prevEdge, null);
    edgeIds = r.edgeIds;
    nodeIds = r.nodeIds;
  }

  ui.showResult({ dist, edgeIds, nodeIds, sourceId, targetId });
  renderResultsTable(dist, prev, sourceId, targetId);
  renderStepLog(log);
});

// ── RESULTS TABLE ──────────────────────────────────────────────
function renderResultsTable(dist, prev, sourceId, targetId) {
  const tbody = document.getElementById('results-tbody');
  tbody.innerHTML = '';

  const ids = Array.from(dist.keys()).sort();
  const target = targetId || null;

  const buildRow = (id) => {
    const d = dist.get(id);
    const path = graph.reconstructPath(prev, id);
    const pathStr = path.length > 0 ? path.join(' → ') : '—';

    // Penultimate = second-to-last node in path
    const penultimate = path.length >= 2 ? path[path.length - 2] : (id === sourceId ? '—' : '—');

    const tr = document.createElement('tr');
    if (d === Infinity) tr.classList.add('dist-inf-row');
    if (id === sourceId) tr.classList.add('source-row');

    tr.innerHTML = `
      <td>${id}${id === sourceId ? ' <span class="src-badge">SRC</span>' : ''}</td>
      <td class="${d === Infinity ? 'dist-inf' : 'dist-val'}">${d === Infinity ? '∞' : d}</td>
      <td class="penult-cell">${d === Infinity ? '—' : (id === sourceId ? '—' : penultimate)}</td>
      <td class="path-cell">${d === Infinity ? 'Unreachable' : pathStr}</td>
    `;
    tbody.appendChild(tr);
    return d;
  };

  if (target) {
    // Show source + target rows only
    if (target !== sourceId) buildRow(sourceId);
    buildRow(target);
  } else {
    for (const id of ids) buildRow(id);
  }

  document.getElementById('results-placeholder').style.display = 'none';
  document.getElementById('results-table-wrap').style.display = 'block';

  // ── TOTAL SHORTEST DISTANCE SUMMARY ──────────────────────────
  const summaryBox = document.getElementById('min-path-box');
  const summaryWrap = document.getElementById('min-path-summary');

  if (target) {
    // Single target mode: show distance + penultimate for that target
    const d = dist.get(target) ?? Infinity;
    const path = graph.reconstructPath(prev, target);
    const penult = path.length >= 2 ? path[path.length - 2] : '—';

    if (d < Infinity) {
      summaryWrap.style.display = 'block';
      summaryBox.innerHTML = `
        <div class="min-path-card">
          <div class="min-path-row">
            <span class="min-label">Distance to <strong>${target}</strong></span>
            <span class="min-val">${d}</span>
          </div>
          <div class="min-path-row">
            <span class="min-label">Penultimate node</span>
            <span class="min-val accent">${penult}</span>
          </div>
          <div class="min-path-route">${path.join(' → ')}</div>
        </div>
      `;
    } else {
      summaryWrap.style.display = 'block';
      summaryBox.innerHTML = `<div class="min-path-card"><span class="dist-inf">Node ${target} is unreachable from ${sourceId}.</span></div>`;
    }
  } else {
    // All-nodes mode: sum all finite shortest distances from source
    let total = 0;
    let reachable = 0;
    let unreachable = 0;
    let farthestDist = 0, farthestNode = null;
    let penultOfFarthest = '—';

    for (const id of ids) {
      if (id === sourceId) continue;
      const d = dist.get(id);
      if (d < Infinity) {
        total += d;
        reachable++;
        if (d > farthestDist) {
          farthestDist = d;
          farthestNode = id;
          const p = graph.reconstructPath(prev, id);
          penultOfFarthest = p.length >= 2 ? p[p.length - 2] : '—';
        }
      } else {
        unreachable++;
      }
    }

    summaryWrap.style.display = 'block';
    summaryBox.innerHTML = `
      <div class="min-path-card">
        <div class="min-path-row">
          <span class="min-label">Total shortest distance</span>
          <span class="min-val highlight">${total}</span>
        </div>
        <div class="min-path-row">
          <span class="min-label">Reachable nodes</span>
          <span class="min-val">${reachable} / ${reachable + unreachable}</span>
        </div>
        ${farthestNode ? `
        <div class="min-path-divider"></div>
        <div class="min-path-row">
          <span class="min-label">Farthest node</span>
          <span class="min-val accent">${farthestNode} (dist ${farthestDist})</span>
        </div>
        <div class="min-path-row">
          <span class="min-label">Penultimate to farthest</span>
          <span class="min-val accent">${penultOfFarthest}</span>
        </div>` : ''}
        ${unreachable > 0 ? `
        <div class="min-path-row" style="margin-top:6px">
          <span class="min-label dist-inf">${unreachable} node(s) unreachable (∞)</span>
        </div>` : ''}
      </div>
    `;
  }
}

// ── STEP LOG ───────────────────────────────────────────────────
function renderStepLog(log) {
  const ol = document.getElementById('step-log');
  ol.innerHTML = '';

  for (const entry of log) {
    const li = document.createElement('li');
    const distStr = entry.dist === Infinity ? '∞' : entry.dist;
    const viaStr = entry.via ? `via <span class="log-via">${entry.via}</span>` : 'start';
    li.innerHTML = `
      Settled <span class="log-node">${entry.node}</span>
      — dist <span class="log-dist">${distStr}</span>
      — ${viaStr}
    `;
    ol.appendChild(li);
  }

  document.getElementById('step-log-placeholder').style.display = 'none';
  document.getElementById('step-log').style.display = 'flex';
}

// ── RESET COLORS ────────────────────────────────────────────────
document.getElementById('btn-reset-colors').addEventListener('click', () => {
  ui.resetHighlights();
  document.getElementById('results-placeholder').style.display = 'block';
  document.getElementById('results-table-wrap').style.display = 'none';
  document.getElementById('min-path-summary').style.display = 'none';
  document.getElementById('step-log-placeholder').style.display = 'block';
  document.getElementById('step-log').style.display = 'none';
  document.getElementById('results-tbody').innerHTML = '';
  document.getElementById('step-log').innerHTML = '';
});

// ── LOAD SAMPLE ────────────────────────────────────────────────
document.getElementById('btn-sample').addEventListener('click', () => {
  if (graph.nodes.size > 0) {
    const ok = confirm('Load sample graph? This will replace the current graph.');
    if (!ok) return;
  }
  graph.loadSample();

  // Scale node positions to actual canvas size
  const rect = document.getElementById('canvas').getBoundingClientRect();
  const scaleX = rect.width / 700;
  const scaleY = rect.height / 460;
  for (const node of graph.allNodes()) {
    node.x *= scaleX;
    node.y *= scaleY;
  }

  ui.resetHighlights();
  ui.render();
  onGraphChange();

  // Clear results
  document.getElementById('results-placeholder').style.display = 'block';
  document.getElementById('results-table-wrap').style.display = 'none';
  document.getElementById('min-path-summary').style.display = 'none';
  document.getElementById('step-log-placeholder').style.display = 'block';
  document.getElementById('step-log').style.display = 'none';
});

// ── CLEAR ALL ──────────────────────────────────────────────────
document.getElementById('btn-clear').addEventListener('click', () => {
  if (!confirm('Clear the entire graph?')) return;
  graph.clear();
  ui.resetHighlights();
  ui.render();
  onGraphChange();
  document.getElementById('results-placeholder').style.display = 'block';
  document.getElementById('results-table-wrap').style.display = 'none';
  document.getElementById('min-path-summary').style.display = 'none';
  document.getElementById('step-log-placeholder').style.display = 'block';
  document.getElementById('step-log').style.display = 'none';
});

// ── THEME TOGGLE ───────────────────────────────────────────────
document.getElementById('btn-theme').addEventListener('click', () => {
  const html = document.documentElement;
  html.dataset.theme = html.dataset.theme === 'dark' ? 'light' : 'dark';
});

// ── INIT ────────────────────────────────────────────────────────
ui.setMode('addNode');
document.getElementById('canvas-hint').textContent = 'Click canvas to place a node';
