/**
 * script.js — AQI Prediction Frontend
 * Handles API calls, UI rendering, charts, and animations
 * Backend: Flask API running on http://localhost:5000
 */

const API_BASE = "http://localhost:5000";

// ── AQI Scale (for local reference only) ──────
const AQI_BANDS = [
  { min:0,   max:50,  cat:"Good",         color:"#4ade80", icon:"😊", health:"Air quality is satisfactory. Enjoy outdoor activities!" },
  { min:51,  max:100, cat:"Satisfactory", color:"#a3e635", icon:"🙂", health:"Acceptable air quality. Sensitive people should limit prolonged exertion." },
  { min:101, max:200, cat:"Moderate",     color:"#fbbf24", icon:"😐", health:"Sensitive groups should limit prolonged outdoor exertion." },
  { min:201, max:300, cat:"Poor",         color:"#fb923c", icon:"😷", health:"Everyone may experience health effects. Wear a mask outdoors." },
  { min:301, max:400, cat:"Very Poor",    color:"#f87171", icon:"🚨", health:"Serious health alert! Avoid all outdoor activity." },
  { min:401, max:999, cat:"Severe",       color:"#c084fc", icon:"☠️", health:"Emergency conditions! Stay indoors with air purification." },
];

const POLLUTANT_META = {
  "PM2.5": { icon:"🌫️", unit:"µg/m³", safe:60,  label:"PM 2.5" },
  "PM10":  { icon:"💨", unit:"µg/m³", safe:100, label:"PM 10" },
  "NO2":   { icon:"🟤", unit:"µg/m³", safe:80,  label:"NO₂" },
  "SO2":   { icon:"🟡", unit:"µg/m³", safe:80,  label:"SO₂" },
  "CO":    { icon:"⚫", unit:"mg/m³", safe:2.0, label:"CO" },
  "O3":    { icon:"🔵", unit:"µg/m³", safe:100, label:"O₃" },
};

// Chart instances (saved for re-rendering)
let pollutantChart = null;
let modelsChart    = null;
let featChart      = null;

/* ═════════════════════════════════════════════
   INIT
═════════════════════════════════════════════ */
document.addEventListener("DOMContentLoaded", () => {
  // Render AQI guide bands
  renderAQIBands();

  // Check API status
  checkAPI();

  // Animated background
  initBgCanvas();

  // Enter key on search
  document.getElementById("cityInput").addEventListener("keydown", (e) => {
    if (e.key === "Enter") predict();
  });
});

/* ═════════════════════════════════════════════
   API STATUS CHECK
═════════════════════════════════════════════ */
async function checkAPI() {
  const dot = document.querySelector(".status-dot");
  const txt = document.getElementById("apiStatus");
  try {
    const res = await fetch(`${API_BASE}/`, { signal: AbortSignal.timeout(3000) });
    if (res.ok) {
      dot.classList.add("online");
      txt.innerHTML = `<span class="status-dot online"></span>API Online`;
    } else throw new Error();
  } catch {
    dot.style.background = "#f87171";
    txt.innerHTML = `<span class="status-dot" style="background:#f87171"></span>API Offline — Start Flask server`;
  }
}

/* ═════════════════════════════════════════════
   PREDICT — Main function called on button click
═════════════════════════════════════════════ */
async function predict() {
  const city = document.getElementById("cityInput").value.trim();
  if (!city) {
    showError("Please enter a city name.");
    return;
  }
  hideError();
  showLoading(true);

  try {
    const res  = await fetch(`${API_BASE}/predict`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ city }),
      signal: AbortSignal.timeout(10000),
    });

    const data = await res.json();

    if (!res.ok) {
      throw new Error(data.error || "Prediction failed");
    }

    showLoading(false);
    renderResults(data);

  } catch (err) {
    showLoading(false);
    showError(`Error: ${err.message}. Make sure Flask server is running on port 5000.`);
  }
}

/* ═════════════════════════════════════════════
   RENDER RESULTS
═════════════════════════════════════════════ */
function renderResults(data) {
  const section = document.getElementById("resultsSection");
  section.classList.remove("hidden");

  const band  = getBand(data.aqi);
  const color = band.color;

  // ── Hero Card ─────────────────────────────
  document.getElementById("rCity").textContent    = `${band.icon} ${data.city}`;
  document.getElementById("rAQI").textContent     = data.aqi;
  document.getElementById("rAQI").style.color     = color;
  document.getElementById("rCategory").textContent = data.category;
  document.getElementById("rCategory").style.color = color;
  document.getElementById("rHealth").textContent   = data.health_advice;
  document.getElementById("rHealth").style.borderLeftColor = color;

  // Gauge
  animateGauge(data.aqi, color);

  // Model badge
  document.getElementById("mbName").textContent = data.model_used;
  document.getElementById("mbAcc").textContent  = data.confidence ? `${data.confidence}% confidence` : "—";
  document.getElementById("gaugeVal").textContent = data.aqi;
  document.getElementById("gaugeVal").style.color = color;

  // ── Pollutant Cards ───────────────────────
  renderPollutantCards(data.pollutant_values, data.main_pollutants);

  // ── Charts ────────────────────────────────
  renderPollutantChart(data.pollutant_values);
  renderModelsChart(data.all_models);
  renderFeatChart(data.feature_importance);

  // ── Metrics ───────────────────────────────
  renderMetrics(data.metrics, data.model_used);

  // ── Models Table ──────────────────────────
  renderModelsTable(data.all_models, data.model_used);

  // Smooth scroll to results
  setTimeout(() => section.scrollIntoView({ behavior: "smooth", block: "start" }), 100);
}

/* ─────────────────────────────────────────────
   GAUGE ANIMATION (SVG arc)
───────────────────────────────────────────── */
function animateGauge(aqi, color) {
  const needle  = document.getElementById("gaugeNeedle");
  const arc     = document.getElementById("gaugeArc");

  // Map AQI 0-400 to angle -140deg to +140deg (280 total)
  const pct    = Math.min(aqi / 400, 1);
  const angle  = -140 + pct * 280; // degrees from top
  const rad    = (angle - 90) * (Math.PI / 180);
  const r      = 70;
  const cx     = 100, cy = 100;
  const nx     = cx + r * Math.cos(rad);
  const ny     = cy + r * Math.sin(rad);

  needle.setAttribute("x2", nx.toFixed(1));
  needle.setAttribute("y2", ny.toFixed(1));
  arc.style.stroke = color;

  // Draw arc path
  const startAngle = -140;
  const endAngle   = -140 + pct * 280;
  const arcPath    = describeArc(100, 100, 80, startAngle, endAngle);
  arc.setAttribute("d", arcPath);
}

function polarToCartesian(cx, cy, r, angleDeg) {
  const rad = (angleDeg - 90) * Math.PI / 180;
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
}
function describeArc(cx, cy, r, startAngle, endAngle) {
  const s   = polarToCartesian(cx, cy, r, startAngle);
  const e   = polarToCartesian(cx, cy, r, endAngle);
  const large = endAngle - startAngle > 180 ? 1 : 0;
  return `M ${s.x} ${s.y} A ${r} ${r} 0 ${large} 1 ${e.x} ${e.y}`;
}

/* ─────────────────────────────────────────────
   POLLUTANT CARDS
───────────────────────────────────────────── */
function renderPollutantCards(pollutants, mainPollutants) {
  const grid = document.getElementById("pollutantGrid");
  grid.innerHTML = "";

  Object.entries(pollutants).forEach(([key, val], i) => {
    const meta    = POLLUTANT_META[key];
    if (!meta) return;
    const pct     = Math.min((val / (meta.safe * 2)) * 100, 100);
    const isMain  = mainPollutants.includes(key);
    const isDanger = val > meta.safe;
    const isWarn   = val > meta.safe * 0.7 && !isDanger;
    const cls      = isDanger ? "danger" : isWarn ? "warn" : "safe";
    const barColor = isDanger ? "#f87171" : isWarn ? "#fbbf24" : "#4ade80";
    const status   = isDanger ? "⚠ ABOVE SAFE" : isWarn ? "⚡ NEAR LIMIT" : "✓ SAFE";
    const stColor  = isDanger ? "#fca5a5" : isWarn ? "#fde68a" : "#86efac";

    const card = document.createElement("div");
    card.className = `p-card ${cls}`;
    card.style.animationDelay = `${i * 0.06}s`;
    card.innerHTML = `
      ${isMain ? '<div class="main-pollutant-tag">MAIN</div>' : ''}
      <div class="p-card-icon">${meta.icon}</div>
      <div class="p-card-name">${meta.label}</div>
      <div class="p-card-val">${typeof val === "number" ? (Number.isInteger(val) ? val : val.toFixed(1)) : val}</div>
      <div class="p-card-unit">${meta.unit}</div>
      <div class="p-card-bar">
        <div class="p-card-fill" style="width:${pct}%;background:${barColor}"></div>
      </div>
      <div class="p-card-status" style="color:${stColor}">${status}</div>
    `;
    grid.appendChild(card);
  });
}

/* ─────────────────────────────────────────────
   CHARTS
───────────────────────────────────────────── */
Chart.defaults.color = "#64748b";
Chart.defaults.font.family = "'JetBrains Mono', monospace";
Chart.defaults.font.size   = 11;

function renderPollutantChart(pollutants) {
  if (pollutantChart) pollutantChart.destroy();
  const labels  = Object.keys(pollutants).map(k => POLLUTANT_META[k]?.label || k);
  const vals    = Object.values(pollutants);
  const safes   = Object.keys(pollutants).map(k => POLLUTANT_META[k]?.safe || 100);
  const colors  = vals.map((v, i) => v > safes[i] ? "rgba(248,113,113,0.7)" : "rgba(74,222,128,0.6)");
  const borders = vals.map((v, i) => v > safes[i] ? "#f87171" : "#4ade80");

  const ctx = document.getElementById("pollutantChart").getContext("2d");
  pollutantChart = new Chart(ctx, {
    type: "bar",
    data: {
      labels,
      datasets: [
        { label: "Current Level", data: vals, backgroundColor: colors, borderColor: borders, borderWidth: 1.5, borderRadius: 6 },
        { label: "Safe Limit",    data: safes, backgroundColor: "rgba(99,102,241,0.2)", borderColor: "rgba(99,102,241,0.7)", borderWidth: 1.5, borderRadius: 6, type: "bar" },
      ],
    },
    options: {
      responsive: true,
      plugins: { legend: { labels: { color: "#64748b", boxWidth: 10 } } },
      scales: {
        x: { grid: { color: "rgba(56,189,248,0.06)" }, ticks: { color: "#64748b" } },
        y: { grid: { color: "rgba(56,189,248,0.06)" }, ticks: { color: "#64748b" } },
      },
    },
  });
}

function renderModelsChart(allModels) {
  if (modelsChart) modelsChart.destroy();
  if (!allModels) return;
  const labels = Object.keys(allModels).map(k => k.replace(" Regression","").replace(" Boosting","B."));
  const accs   = Object.values(allModels).map(m => m.accuracy || m.r2 * 100);
  const colors = accs.map(a => a >= 99 ? "rgba(0,245,255,0.7)" : a >= 97 ? "rgba(163,230,53,0.7)" : "rgba(251,191,36,0.7)");

  const ctx = document.getElementById("modelsChart").getContext("2d");
  modelsChart = new Chart(ctx, {
    type: "doughnut",
    data: {
      labels,
      datasets: [{
        data: accs,
        backgroundColor: ["rgba(0,245,255,0.4)","rgba(163,230,53,0.4)","rgba(251,191,36,0.4)","rgba(251,146,60,0.4)","rgba(248,113,113,0.4)","rgba(167,139,250,0.4)"],
        borderColor:     ["#00f5ff","#a3e635","#fbbf24","#fb923c","#f87171","#a78bfa"],
        borderWidth: 2,
      }],
    },
    options: {
      cutout: "60%",
      plugins: { legend: { position: "right", labels: { color: "#64748b", boxWidth: 10, padding: 12, font:{size:10} } } },
    },
  });
}

function renderFeatChart(featImp) {
  if (featChart) featChart.destroy();
  if (!featImp || Object.keys(featImp).length === 0) return;
  const sorted  = Object.entries(featImp).sort((a, b) => b[1] - a[1]);
  const labels  = sorted.map(([k]) => POLLUTANT_META[k]?.label || k);
  const vals    = sorted.map(([, v]) => v);
  const colors  = ["rgba(0,245,255,0.7)","rgba(56,189,248,0.6)","rgba(99,102,241,0.6)","rgba(163,230,53,0.55)","rgba(251,191,36,0.55)","rgba(251,146,60,0.5)","rgba(248,113,113,0.5)"];

  const ctx = document.getElementById("featChart").getContext("2d");
  featChart = new Chart(ctx, {
    type: "bar",
    data: {
      labels,
      datasets: [{
        label: "Importance Score",
        data: vals,
        backgroundColor: colors,
        borderColor:     colors.map(c => c.replace("0.7","1").replace("0.6","1").replace("0.55","1").replace("0.5","1")),
        borderWidth: 1.5, borderRadius: 6,
      }],
    },
    options: {
      indexAxis: "y",
      responsive: true,
      plugins: { legend: { display: false } },
      scales: {
        x: { grid: { color: "rgba(56,189,248,0.06)" }, ticks: { color: "#64748b" }, max: Math.max(...vals) * 1.2 },
        y: { grid: { color: "rgba(56,189,248,0.06)" }, ticks: { color: "#64748b" } },
      },
    },
  });
}

/* ─────────────────────────────────────────────
   METRICS CARDS
───────────────────────────────────────────── */
function renderMetrics(metrics, modelName) {
  const grid = document.getElementById("metricsGrid");
  grid.innerHTML = "";
  const cards = [
    { icon:"🎯", label:"R² Score",   val: metrics.r2   != null ? metrics.r2.toFixed(4)   : "—", sub:"Coefficient of determination" },
    { icon:"📉", label:"MAE",        val: metrics.mae  != null ? metrics.mae.toFixed(2)  : "—", sub:"Mean Absolute Error" },
    { icon:"📊", label:"RMSE",       val: metrics.rmse != null ? metrics.rmse.toFixed(2) : "—", sub:"Root Mean Square Error" },
    { icon:"✅", label:"Accuracy",   val: metrics.accuracy != null ? `${metrics.accuracy}%` : "—", sub:"Model prediction accuracy" },
    { icon:"🤖", label:"Best Model", val: modelName || "—", sub:"Selected via cross-validation", small:true },
  ];
  cards.forEach((c, i) => {
    const el = document.createElement("div");
    el.className = "metric-card";
    el.style.animationDelay = `${i * 0.07}s`;
    el.innerHTML = `
      <div class="metric-icon">${c.icon}</div>
      <div class="metric-label">${c.label}</div>
      <div class="metric-val" style="${c.small?'font-size:1rem;letter-spacing:1px':''}">
        ${c.val}
      </div>
      <div class="metric-sub">${c.sub}</div>
    `;
    grid.appendChild(el);
  });
}

/* ─────────────────────────────────────────────
   MODELS COMPARISON TABLE
───────────────────────────────────────────── */
function renderModelsTable(allModels, bestModel) {
  if (!allModels) return;
  const table = document.getElementById("modelsTable");
  let html = `
    <thead>
      <tr>
        <th>Algorithm</th>
        <th>R² Score</th>
        <th style="min-width:180px">Accuracy</th>
        <th>MAE</th>
        <th>RMSE</th>
      </tr>
    </thead>
    <tbody>
  `;
  Object.entries(allModels).forEach(([name, m]) => {
    const isBest = name === bestModel;
    const acc    = m.accuracy || (m.r2 * 100);
    html += `
      <tr class="${isBest ? "best-model-row" : ""}">
        <td>${name}${isBest ? '<span class="best-tag">★ BEST</span>' : ""}</td>
        <td style="font-family:var(--ff-mono);color:var(--sky)">${(m.r2||0).toFixed(4)}</td>
        <td>
          <div class="acc-bar-wrap">
            <div class="acc-bar-bg"><div class="acc-bar-fill" style="width:${acc}%"></div></div>
            <span class="acc-num">${acc.toFixed(2)}%</span>
          </div>
        </td>
        <td style="color:var(--dim);font-family:var(--ff-mono)">${(m.mae||0).toFixed(2)}</td>
        <td style="color:var(--dim);font-family:var(--ff-mono)">${(m.rmse||0).toFixed(2)}</td>
      </tr>
    `;
  });
  html += "</tbody>";
  table.innerHTML = html;
}

/* ─────────────────────────────────────────────
   AQI REFERENCE BANDS
───────────────────────────────────────────── */
function renderAQIBands() {
  const grid = document.getElementById("aqiBandsGrid");
  AQI_BANDS.forEach(b => {
    const div = document.createElement("div");
    div.className = "aqi-band-card";
    div.style.borderColor = b.color + "44";
    div.style.background  = b.color + "0a";
    div.innerHTML = `
      <div class="band-icon">${b.icon}</div>
      <div class="band-range" style="color:${b.color}">${b.min}–${b.max > 500 ? "400+" : b.max}</div>
      <div class="band-cat" style="color:${b.color}">${b.cat}</div>
      <div class="band-health">${b.health}</div>
    `;
    grid.appendChild(div);
  });
}

/* ─────────────────────────────────────────────
   HELPERS
───────────────────────────────────────────── */
function getBand(aqi) {
  return AQI_BANDS.find(b => aqi >= b.min && aqi <= b.max) || AQI_BANDS.at(-1);
}
function showLoading(show) {
  document.getElementById("loadingOverlay").classList.toggle("show", show);
}
function showError(msg) {
  const el = document.getElementById("errorMsg");
  el.textContent = msg;
  el.classList.add("show");
}
function hideError() {
  document.getElementById("errorMsg").classList.remove("show");
}

/* ═════════════════════════════════════════════
   ANIMATED BACKGROUND — PARTICLE NETWORK
═════════════════════════════════════════════ */
function initBgCanvas() {
  const canvas = document.getElementById("bgCanvas");
  const ctx    = canvas.getContext("2d");
  let W, H, pts;

  function resize() {
    W = canvas.width  = window.innerWidth;
    H = canvas.height = window.innerHeight;
  }
  function mkPt() {
    return {
      x: Math.random() * W, y: Math.random() * H,
      vx: (Math.random() - 0.5) * 0.35,
      vy: (Math.random() - 0.5) * 0.35,
      r: Math.random() * 1.5 + 0.3,
      a: Math.random() * 0.5 + 0.1,
      c: Math.random() < 0.65 ? "0,245,255" : "56,189,248",
    };
  }
  resize();
  pts = Array.from({ length: 110 }, mkPt);
  window.addEventListener("resize", resize);

  function frame() {
    ctx.clearRect(0, 0, W, H);
    // Lines
    for (let i = 0; i < pts.length; i++) {
      for (let j = i + 1; j < pts.length; j++) {
        const dx = pts[i].x - pts[j].x;
        const dy = pts[i].y - pts[j].y;
        const d  = Math.hypot(dx, dy);
        if (d < 110) {
          ctx.beginPath();
          ctx.moveTo(pts[i].x, pts[i].y);
          ctx.lineTo(pts[j].x, pts[j].y);
          ctx.strokeStyle = `rgba(0,245,255,${0.06 * (1 - d / 110)})`;
          ctx.lineWidth = 0.6;
          ctx.stroke();
        }
      }
    }
    // Dots
    pts.forEach(p => {
      p.x += p.vx; p.y += p.vy;
      if (p.x < -10) p.x = W + 10;
      if (p.x > W + 10) p.x = -10;
      if (p.y < -10) p.y = H + 10;
      if (p.y > H + 10) p.y = -10;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(${p.c},${p.a})`;
      ctx.fill();
    });
    requestAnimationFrame(frame);
  }
  frame();
}
