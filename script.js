const VENUE_COLOR = {
  Vis: "#5672b6",
  InfoVis: "#c34f1d",
  VAST: "#907013",
  SciVis: "#0f8087"
};

const INK = "#171717";
const CANVAS = "#fafafa";

const stage = document.getElementById("stage");
const canvas = document.getElementById("chart");
const ctx = canvas.getContext("2d");
const statsEl = document.getElementById("stats");
const plateEl = document.getElementById("plate");
const yearRangeEl = document.getElementById("year-range");
const minPapersEl = document.getElementById("min-papers");
const searchEl = document.getElementById("search");
const searchLegend = document.getElementById("search-legend");
const yearValueEl = document.getElementById("year-value");
const minPapersValueEl = document.getElementById("min-papers-value");
const metricBaseEl = document.getElementById("metric-base");
const colophonText = document.getElementById("colophon-text");

const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const dpr = Math.min(window.devicePixelRatio || 1, 2);

let catalog = null;
let width = 0;
let height = 0;
let transform = d3.zoomIdentity;
let simulation = null;
let nodes = [];
let links = [];
let nodeById = new Map();
let hoverId = null;
let selectedId = null;
let dragging = null;
let mode = "authors";
let sizeMetric = "base";

function metricValue(d) {
  if (sizeMetric === "citations") return d.cites;
  if (sizeMetric === "downloads") return d.dls;
  return d.base;
}

function filters() {
  const venues = new Set(
    [...document.querySelectorAll('wa-checkbox[name="venue"]')]
      .filter((el) => el.checked)
      .map((el) => el.value)
  );
  return {
    mode,
    yearStart: Number(yearRangeEl.minValue),
    yearEnd: Number(yearRangeEl.maxValue),
    venues,
    minPapers: Number(minPapersEl.value),
    query: (searchEl.value || "").trim().toLowerCase()
  };
}

function inRange(paper, f) {
  return paper.y >= f.yearStart && paper.y <= f.yearEnd && f.venues.has(paper.c);
}

function collectPapers(data, f) {
  const authorStats = new Map();
  const ranged = [];

  data.papers.forEach((paper, index) => {
    if (!inRange(paper, f)) return;
    ranged.push({ paper, index });
    paper.a.forEach((id) => {
      const rec = authorStats.get(id) || { id, papers: [], venueCounts: { Vis: 0, InfoVis: 0, VAST: 0, SciVis: 0 } };
      rec.papers.push(paper);
      rec.venueCounts[paper.c] = (rec.venueCounts[paper.c] || 0) + 1;
      authorStats.set(id, rec);
    });
  });

  const prolific = new Set(
    [...authorStats.values()].filter((d) => d.papers.length >= f.minPapers).map((d) => d.id)
  );
  return { authorStats, ranged, prolific };
}

function buildAuthorGraph(data, f) {
  const { authorStats, ranged } = collectPapers(data, f);
  const kept = [...authorStats.values()].filter((d) => d.papers.length >= f.minPapers);
  const keptIds = new Set(kept.map((d) => d.id));
  const pairWeights = new Map();

  ranged.forEach(({ paper }) => {
    const ids = paper.a.filter((id) => keptIds.has(id));
    for (let i = 0; i < ids.length; i++) {
      for (let j = i + 1; j < ids.length; j++) {
        const a = ids[i];
        const b = ids[j];
        const key = a < b ? `${a}|${b}` : `${b}|${a}`;
        pairWeights.set(key, (pairWeights.get(key) || 0) + 1);
      }
    }
  });

  const nextNodes = kept.map((d) => {
    const venue = Object.entries(d.venueCounts).sort((a, b) => b[1] - a[1])[0][0];
    const years = d.papers.map((p) => p.y);
    const id = `a:${d.id}`;
    const prev = nodeById.get(id);
    return {
      id,
      kind: "author",
      name: data.authors[d.id],
      count: d.papers.length,
      base: d.papers.length,
      cites: d.papers.reduce((sum, p) => sum + (p.cc || 0), 0),
      dls: d.papers.reduce((sum, p) => sum + (p.dl || 0), 0),
      venue,
      papers: d.papers.slice().sort((a, b) => b.y - a.y || a.t.localeCompare(b.t)),
      year0: Math.min(...years),
      year1: Math.max(...years),
      x: prev ? prev.x : undefined,
      y: prev ? prev.y : undefined
    };
  });

  const nextLinks = [];
  for (const [key, weight] of pairWeights) {
    const [a, b] = key.split("|").map(Number);
    if (!keptIds.has(a) || !keptIds.has(b)) continue;
    nextLinks.push({ source: `a:${a}`, target: `a:${b}`, weight });
  }

  return finishGraph(nextNodes, nextLinks);
}

function buildPaperGraph(data, f) {
  const { ranged, prolific } = collectPapers(data, f);
  const kept = ranged.filter(({ paper }) => paper.a.some((id) => prolific.has(id)));
  const keptIndex = new Set(kept.map((d) => d.index));
  const papersOfAuthor = new Map();

  kept.forEach(({ paper, index }) => {
    paper.a.forEach((id) => {
      const list = papersOfAuthor.get(id) || [];
      list.push(index);
      papersOfAuthor.set(id, list);
    });
  });

  const pairWeights = new Map();
  for (const list of papersOfAuthor.values()) {
    const ids = list.filter((index) => keptIndex.has(index));
    for (let i = 0; i < ids.length; i++) {
      for (let j = i + 1; j < ids.length; j++) {
        const a = ids[i];
        const b = ids[j];
        const key = a < b ? `${a}|${b}` : `${b}|${a}`;
        pairWeights.set(key, (pairWeights.get(key) || 0) + 1);
      }
    }
  }

  const nextNodes = kept.map(({ paper, index }) => {
    const id = `p:${index}`;
    const prev = nodeById.get(id);
    return {
      id,
      kind: "paper",
      name: paper.t,
      title: paper.t,
      venue: paper.c,
      year: paper.y,
      doi: paper.d,
      authors: paper.a.map((authorId) => data.authors[authorId]),
      base: paper.a.length,
      cites: paper.cc || 0,
      dls: paper.dl || 0,
      x: prev ? prev.x : undefined,
      y: prev ? prev.y : undefined
    };
  });

  const nextLinks = [];
  for (const [key, weight] of pairWeights) {
    if (weight < 2) continue;
    const [a, b] = key.split("|");
    nextLinks.push({ source: `p:${a}`, target: `p:${b}`, weight });
  }

  return finishGraph(nextNodes, nextLinks);
}

function sizeNodes(nodesKept) {
  const max = nodesKept.reduce((m, d) => Math.max(m, metricValue(d)), 0) || 1;
  nodesKept.forEach((d) => {
    d.r = 2.4 + Math.sqrt(Math.max(metricValue(d), 0) / max) * 11;
  });
  nodesKept
    .slice()
    .sort((a, b) => metricValue(b) - metricValue(a))
    .forEach((d, i) => {
      d.rank = i;
    });
}

function finishGraph(nextNodes, nextLinks) {
  const linked = new Set();
  nextLinks.forEach((l) => {
    linked.add(l.source);
    linked.add(l.target);
  });
  const nodesKept = nextNodes.filter((d) => linked.has(d.id));
  const degree = new Map();
  nextLinks.forEach((l) => {
    degree.set(l.source, (degree.get(l.source) || 0) + 1);
    degree.set(l.target, (degree.get(l.target) || 0) + 1);
  });
  nodesKept.forEach((d) => {
    d.degree = degree.get(d.id) || 0;
    if (d.kind === "paper") d.count = d.degree;
  });
  sizeNodes(nodesKept);
  return { nodes: nodesKept, links: nextLinks };
}

function buildGraph(data, f) {
  return f.mode === "papers" ? buildPaperGraph(data, f) : buildAuthorGraph(data, f);
}

function endpointId(end) {
  return typeof end === "object" ? end.id : end;
}

function neighborsOf(id) {
  const set = new Set([id]);
  links.forEach((l) => {
    const s = endpointId(l.source);
    const t = endpointId(l.target);
    if (s === id) set.add(t);
    if (t === id) set.add(s);
  });
  return set;
}

function matchQuery(node, query) {
  if (!query) return false;
  if (node.name.toLowerCase().includes(query)) return true;
  if (node.kind === "paper" && node.authors.some((name) => name.toLowerCase().includes(query))) {
    return true;
  }
  return false;
}

function nodeLabel(node) {
  if (node.kind !== "paper") return node.name;
  const title = node.title || node.name;
  return title.length > 36 ? `${title.slice(0, 35)}…` : title;
}

function num(value) {
  return Number(value || 0).toLocaleString("ja-JP");
}

function esc(value) {
  return String(value).replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[ch]));
}

function focusId() {
  return selectedId ?? hoverId;
}

function resize() {
  const rect = stage.getBoundingClientRect();
  width = rect.width;
  height = rect.height;
  canvas.width = Math.max(1, Math.floor(width * dpr));
  canvas.height = Math.max(1, Math.floor(height * dpr));
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (simulation) {
    simulation.force("x", d3.forceX(width / 2).strength(0.018));
    simulation.force("y", d3.forceY(height / 2).strength(0.018));
    simulation.alpha(0.2).restart();
  }
  draw();
}

function draw() {
  ctx.save();
  ctx.clearRect(0, 0, width, height);
  ctx.translate(transform.x, transform.y);
  ctx.scale(transform.k, transform.k);

  const focus = focusId();
  const neighborhood = focus == null ? null : neighborsOf(focus);
  const query = (searchEl.value || "").trim().toLowerCase();

  ctx.lineCap = "round";
  links.forEach((l) => {
    if (typeof l.source !== "object" || typeof l.target !== "object") return;
    const hot = neighborhood && neighborhood.has(l.source.id) && neighborhood.has(l.target.id);
    const dim = neighborhood && !hot;
    ctx.beginPath();
    ctx.moveTo(l.source.x, l.source.y);
    ctx.lineTo(l.target.x, l.target.y);
    ctx.strokeStyle = INK;
    ctx.globalAlpha = dim ? 0.03 : hot ? 0.44 : 0.1;
    ctx.lineWidth = (hot ? 1.1 : 0.7) * Math.sqrt(l.weight) / transform.k;
    ctx.stroke();
  });
  ctx.globalAlpha = 1;

  nodes.forEach((d) => {
    const hot = !neighborhood || neighborhood.has(d.id);
    const matched = matchQuery(d, query);
    ctx.beginPath();
    ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
    ctx.fillStyle = VENUE_COLOR[d.venue] || INK;
    ctx.globalAlpha = hot ? 0.95 : 0.12;
    ctx.fill();
    ctx.globalAlpha = hot ? 0.7 : 0.14;
    ctx.lineWidth = 0.8 / transform.k;
    ctx.strokeStyle = INK;
    ctx.stroke();
    if (matched || d.id === selectedId) {
      ctx.beginPath();
      ctx.arc(d.x, d.y, d.r + 3 / transform.k, 0, Math.PI * 2);
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.2 / transform.k;
      ctx.globalAlpha = 1;
      ctx.stroke();
    }
  });
  ctx.restore();

  const cap = mode === "papers" ? 10 : 18;
  const labeled = nodes
    .filter((d) => {
      if (d.id === focus || matchQuery(d, query)) return true;
      return !neighborhood && transform.k >= 0.85 && d.rank < cap;
    })
    .sort((a, b) => a.rank - b.rank)
    .slice(0, cap + 4);

  ctx.save();
  ctx.font = "500 12px Geist, -apple-system, 'Hiragino Sans', sans-serif";
  ctx.textBaseline = "middle";
  labeled.forEach((d) => {
    const x = d.x * transform.k + transform.x + d.r * transform.k + 5;
    const y = d.y * transform.k + transform.y;
    ctx.lineWidth = 4;
    ctx.strokeStyle = CANVAS;
    ctx.fillStyle = INK;
    ctx.strokeText(nodeLabel(d), x, y);
    ctx.fillText(nodeLabel(d), x, y);
  });
  ctx.restore();
}

function findNode(event) {
  const [px, py] = d3.pointer(event, canvas);
  const x = transform.invertX(px);
  const y = transform.invertY(py);
  let best = null;
  let bestDist = Infinity;
  nodes.forEach((d) => {
    const dist = Math.hypot(d.x - x, d.y - y);
    const hit = Math.max(d.r + 3 / transform.k, 6 / transform.k);
    if (dist < hit && dist < bestDist) {
      best = d;
      bestDist = dist;
    }
  });
  return best;
}

function collaborators(node) {
  const counts = new Map();
  links.forEach((l) => {
    const s = endpointId(l.source);
    const t = endpointId(l.target);
    let otherId = null;
    if (s === node.id) otherId = t;
    if (t === node.id) otherId = s;
    if (otherId == null) return;
    const other = nodeById.get(otherId);
    if (other) counts.set(other, (counts.get(other) || 0) + l.weight);
  });
  return [...counts.entries()].sort((a, b) => b[1] - a[1]);
}

function renderPlate(node) {
  if (!node) {
    plateEl.hidden = true;
    plateEl.innerHTML = "";
    return;
  }
  const related = collaborators(node).slice(0, 6);
  if (node.kind === "paper") {
    const href = node.doi ? `https://doi.org/${esc(node.doi)}` : "";
    const title = href
      ? `<a href="${href}" target="_blank" rel="noopener">${esc(node.title)}</a>`
      : esc(node.title);
    plateEl.hidden = false;
    plateEl.innerHTML = `
      <div class="plate-head">
        <h2>${title}</h2>
        <button type="button" class="plate-close" data-close aria-label="パネルを閉じる">閉じる</button>
      </div>
      <p class="meta">${node.year} · ${esc(node.venue)} · 著者 ${node.authors.length}人 · 共通著者の論文 ${node.count}編<br>引用 ${num(node.cites)} · DL ${num(node.dls)}</p>
      <ol>
        ${node.authors.map((name) => `<li>${esc(name)}</li>`).join("")}
      </ol>
      <ol>
        ${related
          .map(
            ([other, n]) =>
              `<li>共通著者 ${n}人 — <button type="button" data-focus="${other.id}">${esc(nodeLabel(other))}</button></li>`
          )
          .join("")}
      </ol>
    `;
    return;
  }

  const papers = node.papers.slice(0, 5);
  plateEl.hidden = false;
  plateEl.innerHTML = `
    <div class="plate-head">
      <h2>${esc(node.name)}</h2>
      <button type="button" class="plate-close" data-close aria-label="パネルを閉じる">閉じる</button>
    </div>
    <p class="meta">${node.year0}–${node.year1} · ${node.count}本 · 主会議 ${esc(node.venue)}<br>引用計 ${num(node.cites)} · DL計 ${num(node.dls)}</p>
    <ol>
      ${related
        .map(
          ([person, n]) =>
            `<li>共著 ${n}本 — <button type="button" data-focus="${person.id}">${esc(person.name)}</button></li>`
        )
        .join("")}
    </ol>
    <ol>
      ${papers
        .map((p) => {
          const href = p.d ? `https://doi.org/${esc(p.d)}` : "";
          const title = href
            ? `<a href="${href}" target="_blank" rel="noopener">${esc(p.t)}</a>`
            : esc(p.t);
          return `<li><em>${p.y} ${esc(p.c)}</em><br>${title}</li>`;
        })
        .join("")}
    </ol>
  `;
}

function restartLayout(resetZoom) {
  if (!catalog) return;
  const f = filters();
  yearValueEl.textContent = `${f.yearStart} – ${f.yearEnd}`;
  minPapersValueEl.textContent = String(f.minPapers);

  const graph = buildGraph(catalog, f);
  nodes = graph.nodes;
  links = graph.links;
  nodeById = new Map(nodes.map((d) => [d.id, d]));

  if (selectedId != null && !nodeById.has(selectedId)) selectedId = null;
  if (hoverId != null && !nodeById.has(hoverId)) hoverId = null;

  statsEl.textContent =
    nodes.length === 0
      ? mode === "papers"
        ? "条件に合う論文がありません"
        : "条件に合う共著者がいません"
      : mode === "papers"
        ? `${nodes.length}編 · ${links.length.toLocaleString("ja-JP")}組`
        : `${nodes.length}人 · ${links.length.toLocaleString("ja-JP")}組`;

  const source =
    '出典: <a href="https://sites.google.com/site/vispubdata/">vispubdata.org</a>（Isenberg et al., IEEE TVCG 2017）。';
  const sizeText =
    sizeMetric === "citations"
      ? mode === "papers"
        ? "点の大きさはCrossRefの被引用数"
        : "点の大きさは期間内の論文の被引用数の合計（CrossRef）"
      : sizeMetric === "downloads"
        ? mode === "papers"
          ? "点の大きさはIEEE Xploreのダウンロード数"
          : "点の大きさは期間内の論文のダウンロード数の合計（IEEE Xplore）"
        : mode === "papers"
          ? "点の大きさは著者数"
          : "点の大きさは期間内の論文数";
  const linkText =
    mode === "papers"
      ? "線は共通著者が2人以上いる論文同士。色は発表した会議。"
      : "線は共著した回数。色は著者が最も多く発表した会議。";
  colophonText.innerHTML = `${sizeText}、${linkText}${source}`;
  canvas.setAttribute(
    "aria-label",
    mode === "papers"
      ? "IEEE VIS 論文の共著者ネットワーク"
      : "IEEE VIS 共著者の force-directed ネットワーク"
  );
  searchLegend.textContent = mode === "papers" ? "論文" : "著者";
  metricBaseEl.textContent = mode === "papers" ? "著者数" : "論文数";
  searchEl.placeholder = mode === "papers" ? "タイトル・著者で探す" : "名前で探す";

  nodes.forEach((d) => {
    if (d.x == null) {
      d.x = width / 2 + (Math.random() - 0.5) * 120;
      d.y = height / 2 + (Math.random() - 0.5) * 120;
    }
  });

  if (simulation) simulation.stop();

  const charge = -Math.min(86, 5200 / Math.sqrt(Math.max(nodes.length, 1)));
  simulation = d3
    .forceSimulation(nodes)
    .force(
      "link",
      d3
        .forceLink(links)
        .id((d) => d.id)
        .distance((d) => 34 + 22 / Math.sqrt(d.weight))
        .strength((d) => 0.14 + Math.min(0.5, d.weight / 10))
    )
    .force("charge", d3.forceManyBody().strength(charge).theta(0.9))
    .force("collide", d3.forceCollide().radius((d) => d.r + 2.2).iterations(2))
    .force("x", d3.forceX(width / 2).strength(0.018))
    .force("y", d3.forceY(height / 2).strength(0.018))
    .on("tick", draw);

  if (reducedMotion) {
    simulation.stop();
    for (let i = 0; i < 180; i++) simulation.tick();
    draw();
  } else {
    simulation.alpha(1).restart();
  }

  if (resetZoom) {
    d3.select(canvas).call(zoom.transform, d3.zoomIdentity);
  }

  const selected = selectedId == null ? null : nodeById.get(selectedId);
  renderPlate(selected);

  if (f.query) {
    const hits = nodes.filter((d) => matchQuery(d, f.query));
    if (hits.length === 1) selectNode(hits[0]);
  }
}

function selectNode(node) {
  selectedId = node ? node.id : null;
  renderPlate(node);
  draw();
}

const zoom = d3
  .zoom()
  .scaleExtent([0.25, 8])
  .filter((event) => {
    if (event.type === "mousedown" || event.type === "touchstart") {
      return !findNode(event);
    }
    return !event.button;
  })
  .on("zoom", (event) => {
    transform = event.transform;
    draw();
  });

d3.select(canvas).call(zoom);

canvas.addEventListener("pointermove", (event) => {
  if (dragging) return;
  const node = findNode(event);
  const next = node ? node.id : null;
  canvas.style.cursor = node ? "pointer" : "grab";
  if (next !== hoverId) {
    hoverId = next;
    draw();
  }
});

canvas.addEventListener("pointerdown", (event) => {
  const node = findNode(event);
  if (!node) {
    if (selectedId != null) selectNode(null);
    return;
  }
  event.preventDefault();
  dragging = node;
  node.fx = node.x;
  node.fy = node.y;
  selectNode(node);
  if (!reducedMotion) simulation.alphaTarget(0.28).restart();
  canvas.setPointerCapture(event.pointerId);
});

canvas.addEventListener("pointermove", (event) => {
  if (!dragging) return;
  const [px, py] = d3.pointer(event, canvas);
  dragging.fx = transform.invertX(px);
  dragging.fy = transform.invertY(py);
});

canvas.addEventListener("pointerup", (event) => {
  if (!dragging) return;
  if (!reducedMotion) simulation.alphaTarget(0);
  dragging.fx = null;
  dragging.fy = null;
  dragging = null;
  canvas.releasePointerCapture(event.pointerId);
});

canvas.addEventListener("pointerleave", () => {
  if (dragging) return;
  hoverId = null;
  draw();
});

plateEl.addEventListener("click", (event) => {
  if (event.target.closest("[data-close]")) {
    selectNode(null);
    return;
  }
  const btn = event.target.closest("button[data-focus]");
  if (!btn) return;
  const node = nodeById.get(btn.dataset.focus);
  if (node) selectNode(node);
});

document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape" || selectedId == null) return;
  if (event.target.closest("input, textarea, select, wa-input")) return;
  selectNode(null);
});

function syncModeButtons() {
  document.querySelectorAll("[data-mode]").forEach((el) => {
    el.appearance = el.dataset.mode === mode ? "accent" : "outlined";
  });
}

function syncMetricButtons() {
  document.querySelectorAll("[data-metric]").forEach((el) => {
    el.appearance = el.dataset.metric === sizeMetric ? "accent" : "outlined";
  });
}

document.getElementById("controls").addEventListener("submit", (event) => {
  event.preventDefault();
});

yearRangeEl.addEventListener("input", () => restartLayout(true));

document.querySelectorAll("[data-mode]").forEach((button) => {
  button.addEventListener("click", () => {
    const next = button.dataset.mode;
    if (next === mode) return;
    mode = next;
    syncModeButtons();
    selectedId = null;
    hoverId = null;
    nodeById = new Map();
    restartLayout(true);
  });
});

document.querySelectorAll("[data-metric]").forEach((button) => {
  button.addEventListener("click", () => {
    const next = button.dataset.metric;
    if (next === sizeMetric) return;
    sizeMetric = next;
    syncMetricButtons();
    restartLayout(false);
  });
});

minPapersEl.addEventListener("input", () => restartLayout(true));
document.querySelectorAll("wa-checkbox[name='venue']").forEach((el) => {
  el.addEventListener("change", () => restartLayout(true));
});

let searchTimer = 0;
searchEl.addEventListener("input", () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    const f = filters();
    const hits = nodes.filter((d) => matchQuery(d, f.query));
    if (hits.length === 1) selectNode(hits[0]);
    else draw();
  }, 80);
});
searchEl.addEventListener("wa-clear", () => {
  clearTimeout(searchTimer);
  draw();
});

new ResizeObserver(resize).observe(stage);

Promise.all([
  customElements.whenDefined("wa-slider"),
  customElements.whenDefined("wa-checkbox"),
  customElements.whenDefined("wa-input"),
  customElements.whenDefined("wa-button"),
  d3.json("data/vispubdata-network.json")
]).then(([, , , , data]) => {
  catalog = data;
  yearRangeEl.min = data.years[0];
  yearRangeEl.max = data.years[1];
  yearRangeEl.minValue = data.years[0];
  yearRangeEl.maxValue = data.years[1];
  yearRangeEl.valueFormatter = (value) => String(Math.round(value));
  minPapersEl.valueFormatter = (value) => String(Math.round(value));
  resize();
  restartLayout(true);
});
