// =====================================================================
// Diario de Trading — lógica principal
// Persistencia: localStorage   |   Sin dependencias de build
// =====================================================================

// ---------- Catálogo de instrumentos (futuros más comunes) -----------
// pointValue = USD por 1.00 punto de movimiento por contrato
// tickSize   = mínimo movimiento del precio
const INSTRUMENTS = {
  MES: { name: 'Micro E-mini S&P 500',  pointValue: 5,    tickSize: 0.25 },
  ES:  { name: 'E-mini S&P 500',        pointValue: 50,   tickSize: 0.25 },
  MNQ: { name: 'Micro E-mini Nasdaq',   pointValue: 2,    tickSize: 0.25 },
  NQ:  { name: 'E-mini Nasdaq 100',     pointValue: 20,   tickSize: 0.25 },
  MYM: { name: 'Micro E-mini Dow',      pointValue: 0.5,  tickSize: 1    },
  YM:  { name: 'E-mini Dow',            pointValue: 5,    tickSize: 1    },
  M2K: { name: 'Micro E-mini Russell',  pointValue: 5,    tickSize: 0.10 },
  MGC: { name: 'Micro Gold',            pointValue: 10,   tickSize: 0.10 },
  GC:  { name: 'Gold',                  pointValue: 100,  tickSize: 0.10 },
  MCL: { name: 'Micro Crude Oil',       pointValue: 100,  tickSize: 0.01 },
  CL:  { name: 'Crude Oil',             pointValue: 1000, tickSize: 0.01 },
  CUSTOM: { name: 'Personalizado ($/punto)', pointValue: 1, tickSize: 0.01 }
};

const STORAGE_KEY = 'diario_trading_v1';
const GOALS_KEY   = 'diario_trading_goals_v1';
const PLAYBOOK_KEY = 'diario_trading_playbook_v1';

// ---------- Estado ---------------------------------------------------
let trades = loadTrades();
let goals = loadGoals();
let playbook = loadPlaybook();
let editingId = null;
let editingPbId = null;
let equityChart = null;
let hmYear = new Date().getFullYear();
let hmMonth = new Date().getMonth();

function loadGoals() {
  try { return JSON.parse(localStorage.getItem(GOALS_KEY)) || {}; } catch { return {}; }
}
function saveGoals() { localStorage.setItem(GOALS_KEY, JSON.stringify(goals)); }
function loadPlaybook() {
  try { return JSON.parse(localStorage.getItem(PLAYBOOK_KEY)) || []; } catch { return []; }
}
function savePlaybook() { localStorage.setItem(PLAYBOOK_KEY, JSON.stringify(playbook)); }

// ---------- Helpers --------------------------------------------------
const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => document.querySelectorAll(sel);
const fmtMoney = (n) => (n >= 0 ? '+' : '−') + '$' + Math.abs(n).toFixed(2);
const localDayKey = (d) => {
  const x = d instanceof Date ? d : new Date(d);
  return `${x.getFullYear()}-${String(x.getMonth()+1).padStart(2,'0')}-${String(x.getDate()).padStart(2,'0')}`;
};
const EMOTIONS = ['Calmado','Confiado','Ansioso','FOMO','Frustrado','Eufórico'];
const MISTAKES = ['Sin plan','Sin SL','Movió SL','Sobreoperar','FOMO','Revenge trade','Tamaño excesivo','Salida temprana'];
let currentMistakes = [];
const fmtMoneyPlain = (n) => '$' + n.toFixed(2);
const fmtPct = (n) => (n * 100).toFixed(1) + '%';
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

function loadTrades() {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY)) || []; }
  catch { return []; }
}
function saveTrades() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(trades));
}

// ---------- Cálculo P&L ---------------------------------------------
function calcTrade(t) {
  const inst = INSTRUMENTS[t.instrument] || INSTRUMENTS.CUSTOM;
  const pv = t.pointValue ?? inst.pointValue;
  const dir = t.side === 'long' ? 1 : -1;
  const points = (t.exit - t.entry) * dir;
  const gross = points * pv * t.qty;
  const pnl = gross - (t.fees || 0);
  let rMultiple = null;
  if (t.stop != null && t.stop !== '' && !isNaN(t.stop)) {
    const riskPts = Math.abs(t.entry - t.stop);
    const risk$ = riskPts * pv * t.qty;
    if (risk$ > 0) rMultiple = pnl / risk$;
  }
  return { points, pnl, rMultiple };
}

// ---------- Estadísticas --------------------------------------------
function computeStats(list) {
  const n = list.length;
  if (!n) return { n: 0, totalPnL: 0, winRate: 0, profitFactor: 0, avgWin: 0, avgLoss: 0, expectancy: 0, best: 0, worst: 0, wins: 0, losses: 0 };
  let totalPnL = 0, wins = 0, losses = 0, grossWin = 0, grossLoss = 0, best = -Infinity, worst = Infinity;
  for (const t of list) {
    const { pnl } = calcTrade(t);
    totalPnL += pnl;
    if (pnl > 0) { wins++; grossWin += pnl; }
    else if (pnl < 0) { losses++; grossLoss += -pnl; }
    if (pnl > best) best = pnl;
    if (pnl < worst) worst = pnl;
  }
  const winRate = (wins + losses) ? wins / (wins + losses) : 0;
  const avgWin = wins ? grossWin / wins : 0;
  const avgLoss = losses ? grossLoss / losses : 0;
  const profitFactor = grossLoss > 0 ? grossWin / grossLoss : (grossWin > 0 ? Infinity : 0);
  const expectancy = winRate * avgWin - (1 - winRate) * avgLoss;
  return { n, totalPnL, winRate, profitFactor, avgWin, avgLoss, expectancy, best, worst, wins, losses };
}

// ---------- Render: stats cards -------------------------------------
function renderStats(list) {
  const s = computeStats(list);
  const cards = [
    { label: 'P&L total', value: fmtMoney(s.totalPnL), tone: s.totalPnL >= 0 ? 'pos' : 'neg' },
    { label: 'Operaciones', value: s.n, sub: `${s.wins}G / ${s.losses}P` },
    { label: 'Win rate', value: fmtPct(s.winRate), tone: s.winRate >= 0.5 ? 'pos' : 'neg' },
    { label: 'Profit factor', value: isFinite(s.profitFactor) ? s.profitFactor.toFixed(2) : '∞', tone: s.profitFactor >= 1 ? 'pos' : 'neg' },
    { label: 'Expectancy', value: fmtMoney(s.expectancy), tone: s.expectancy >= 0 ? 'pos' : 'neg' },
    { label: 'Mejor / Peor', value: `${fmtMoney(s.best === -Infinity ? 0 : s.best)} / ${fmtMoney(s.worst === Infinity ? 0 : s.worst)}` },
  ];
  $('#stats').innerHTML = cards.map(c => `
    <div class="glass rounded-2xl p-4">
      <div class="text-[11px] uppercase tracking-wider text-slate-400">${c.label}</div>
      <div class="text-lg sm:text-xl font-bold mt-1 ${c.tone || ''}">${c.value}</div>
      ${c.sub ? `<div class="text-[11px] text-slate-500 mt-0.5">${c.sub}</div>` : ''}
    </div>
  `).join('');
}

// ---------- Render: gráfico de equity -------------------------------
function renderEquity(list) {
  const sorted = [...list].sort((a, b) => new Date(a.date) - new Date(b.date));
  const labels = [], data = []; let cum = 0;
  for (const t of sorted) {
    cum += calcTrade(t).pnl;
    labels.push(new Date(t.date).toLocaleDateString());
    data.push(cum);
  }
  const ctx = $('#equityChart').getContext('2d');
  const grad = ctx.createLinearGradient(0, 0, 0, 220);
  const positive = (data[data.length - 1] || 0) >= 0;
  grad.addColorStop(0, positive ? 'rgba(16,185,129,0.35)' : 'rgba(239,68,68,0.35)');
  grad.addColorStop(1, 'rgba(16,185,129,0)');
  if (equityChart) equityChart.destroy();
  equityChart = new Chart(ctx, {
    type: 'line',
    data: {
      labels,
      datasets: [{
        label: 'Equity',
        data,
        borderColor: positive ? '#10b981' : '#ef4444',
        backgroundColor: grad,
        fill: true,
        tension: 0.25,
        pointRadius: 2,
        pointHoverRadius: 5,
        borderWidth: 2,
      }]
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c) => fmtMoneyPlain(c.parsed.y) } } },
      scales: {
        x: { ticks: { color: '#64748b', maxTicksLimit: 8 }, grid: { color: 'rgba(100,116,139,0.18)' } },
        y: { ticks: { color: '#64748b', callback: v => '$' + v }, grid: { color: 'rgba(100,116,139,0.18)' } }
      }
    }
  });
  $('#equityNote').textContent = list.length ? `${list.length} op. · acumulado ${fmtMoneyPlain(cum)}` : '';
}

// ---------- Render: tabla -------------------------------------------
function renderTable(list) {
  const body = $('#tradesBody');
  $('#tradesCount').textContent = list.length ? `· ${list.length}` : '';
  if (!list.length) {
    body.innerHTML = '';
    $('#emptyState').classList.remove('hidden');
    return;
  }
  $('#emptyState').classList.add('hidden');
  const sorted = [...list].sort((a, b) => new Date(b.date) - new Date(a.date));
  body.innerHTML = sorted.map(t => {
    const { pnl, rMultiple } = calcTrade(t);
    const cls = pnl > 0 ? 'pos' : (pnl < 0 ? 'neg' : 'text-slate-300');
    const sideBadge = t.side === 'long'
      ? '<span class="badge bg-emerald-500/15 text-emerald-300">LONG</span>'
      : '<span class="badge bg-red-500/15 text-red-300">SHORT</span>';
    return `
      <tr class="row-hover border-t border-white/5">
        <td class="px-4 py-2 whitespace-nowrap text-slate-300">${new Date(t.date).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })}</td>
        <td class="px-4 py-2 font-semibold">${t.instrument}</td>
        <td class="px-4 py-2">${sideBadge}</td>
        <td class="px-4 py-2 text-right">${t.qty}</td>
        <td class="px-4 py-2 text-right tabular-nums">${(+t.entry).toFixed(2)}</td>
        <td class="px-4 py-2 text-right tabular-nums">${(+t.exit).toFixed(2)}</td>
        <td class="px-4 py-2 text-right tabular-nums font-semibold ${cls}">${fmtMoney(pnl)}</td>
        <td class="px-4 py-2 text-right tabular-nums ${rMultiple == null ? 'text-slate-500' : (rMultiple >= 0 ? 'pos' : 'neg')}">${rMultiple == null ? '—' : (rMultiple >= 0 ? '+' : '') + rMultiple.toFixed(2) + 'R'}</td>
        <td class="px-4 py-2 text-slate-300 max-w-[200px]">
          <div class="truncate" title="${escapeHtml(t.setup || '')}">${escapeHtml(t.setup || '—')}</div>
          ${(t.tags && t.tags.length) ? `<div class="flex flex-wrap gap-1 mt-1">${t.tags.map(tg => `<span class="badge bg-blue-500/10 text-blue-300">${escapeHtml(tg)}</span>`).join('')}</div>` : ''}
        </td>
        <td class="px-4 py-2 text-slate-400">${escapeHtml(t.emotion || '—')}</td>
        <td class="px-4 py-2 text-right whitespace-nowrap">
          ${t.screenshot ? `<button data-img="${t.id}" class="text-slate-400 hover:text-emerald-400 mr-2" title="Ver captura">🖼</button>` : ''}
          <button data-edit="${t.id}" class="text-slate-400 hover:text-blue-400 mr-2" title="Editar">✎</button>
          <button data-del="${t.id}" class="text-slate-400 hover:text-red-400" title="Eliminar">🗑</button>
        </td>
      </tr>
    `;
  }).join('');
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// ---------- Filtros --------------------------------------------------
function applyFilters() {
  const from = $('#fDateFrom').value;
  const to = $('#fDateTo').value;
  const inst = $('#fInstrument').value;
  const result = $('#fResult').value;
  const q = $('#fSearch').value.trim().toLowerCase();

  return trades.filter(t => {
    const d = new Date(t.date);
    if (from && d < new Date(from + 'T00:00')) return false;
    if (to && d > new Date(to + 'T23:59')) return false;
    if (inst && t.instrument !== inst) return false;
    if (result) {
      const pnl = calcTrade(t).pnl;
      if (result === 'win' && pnl <= 0) return false;
      if (result === 'loss' && pnl >= 0) return false;
      if (result === 'be' && pnl !== 0) return false;
    }
    if (q) {
      const blob = `${t.setup || ''} ${t.notes || ''} ${t.emotion || ''} ${(t.mistakes || []).join(' ')} ${(t.tags || []).join(' ')}`.toLowerCase();
      if (!blob.includes(q)) return false;
    }
    return true;
  });
}

function renderAll() {
  const filtered = applyFilters();
  renderStats(filtered);
  renderEquity(filtered);
  renderHeatmap(filtered);
  renderTable(filtered);
  renderGoalsBanner();
}

// ---------- Heatmap mensual ----------------------------------------
function renderHeatmap(list) {
  const container = $('#heatmap');
  const months = ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];
  $('#hmLabel').textContent = `${months[hmMonth]} ${hmYear}`;

  // Agrupar P&L por día (YYYY-MM-DD)
  const byDay = {};
  for (const t of list) {
    const d = new Date(t.date);
    if (d.getFullYear() !== hmYear || d.getMonth() !== hmMonth) continue;
    const key = localDayKey(d);
    byDay[key] = (byDay[key] || 0) + calcTrade(t).pnl;
  }
  const values = Object.values(byDay);
  const maxAbs = values.length ? Math.max(...values.map(v => Math.abs(v))) : 0;
  const colorFor = (v) => {
    if (v == null) return 'transparent';
    if (v === 0 || maxAbs === 0) return '#1f2937';
    const r = Math.min(1, Math.abs(v) / maxAbs);
    if (v > 0) {
      if (r > 0.66) return '#10b981';
      if (r > 0.33) return '#059669';
      return '#065f46';
    } else {
      if (r > 0.66) return '#ef4444';
      if (r > 0.33) return '#b91c1c';
      return '#7f1d1d';
    }
  };

  // Construir cuadrícula (Lunes inicio)
  const first = new Date(hmYear, hmMonth, 1);
  const startDow = (first.getDay() + 6) % 7; // Mon=0
  const daysInMonth = new Date(hmYear, hmMonth + 1, 0).getDate();
  const headers = ['L','M','X','J','V','S','D'];

  let cells = '';
  for (let i = 0; i < startDow; i++) cells += '<div></div>';
  let monthTotal = 0, daysTraded = 0, daysWin = 0;
  for (let day = 1; day <= daysInMonth; day++) {
    const key = `${hmYear}-${String(hmMonth+1).padStart(2,'0')}-${String(day).padStart(2,'0')}`;
    const pnl = byDay[key];
    const has = pnl != null;
    if (has) { monthTotal += pnl; daysTraded++; if (pnl > 0) daysWin++; }
    const bg = has ? colorFor(pnl) : 'rgba(255,255,255,0.02)';
    const txt = has ? (pnl >= 0 ? '+$' + pnl.toFixed(0) : '-$' + Math.abs(pnl).toFixed(0)) : '';
    cells += `<div data-day="${key}" title="${key}${has ? ' · ' + (pnl>=0?'+':'') + '$' + pnl.toFixed(2) + ' · clic para filtrar' : ''}" class="rounded-md aspect-square flex flex-col items-center justify-center text-[10px] font-medium border border-white/5 ${has ? 'cursor-pointer hover:ring-2 hover:ring-blue-500/60' : ''}" style="background:${bg}">
      <div class="text-[10px] text-slate-300/80 leading-none">${day}</div>
      <div class="leading-none mt-0.5 ${has ? (pnl>=0 ? 'text-white' : 'text-white') : 'text-transparent'}">${txt}</div>
    </div>`;
  }

  container.innerHTML = `
    <div class="grid grid-cols-7 gap-1 mb-1 text-[10px] uppercase text-slate-500 text-center">
      ${headers.map(h => `<div>${h}</div>`).join('')}
    </div>
    <div class="grid grid-cols-7 gap-1">${cells}</div>
    <div class="flex items-center justify-between mt-3 text-xs text-slate-400 flex-wrap gap-2">
      <span>Días operados: <span class="text-slate-200 font-semibold">${daysTraded}</span> · Verdes: <span class="text-emerald-400 font-semibold">${daysWin}</span> · Rojos: <span class="text-red-400 font-semibold">${daysTraded - daysWin}</span></span>
      ${renderStreaks(list)}
      <span>Total mes: <span class="font-semibold ${monthTotal>=0?'pos':'neg'}">${fmtMoney(monthTotal)}</span></span>
    </div>
  `;
}

// ---------- Rachas de días verdes/rojos ----------------------------
function computeStreaks(list) {
  // Agrupa por día y ordena ascendente
  const byDay = {};
  for (const t of list) {
    const k = localDayKey(t.date);
    byDay[k] = (byDay[k] || 0) + calcTrade(t).pnl;
  }
  const days = Object.keys(byDay).sort().map(k => ({ k, pnl: byDay[k] }));
  let bestWin = 0, bestLoss = 0, runWin = 0, runLoss = 0;
  for (const d of days) {
    if (d.pnl > 0) { runWin++; runLoss = 0; if (runWin > bestWin) bestWin = runWin; }
    else if (d.pnl < 0) { runLoss++; runWin = 0; if (runLoss > bestLoss) bestLoss = runLoss; }
    else { runWin = 0; runLoss = 0; }
  }
  // Racha actual = última secuencia consecutiva del mismo signo desde el final
  let curr = 0, currType = 0;
  for (let i = days.length - 1; i >= 0; i--) {
    const sign = days[i].pnl > 0 ? 1 : days[i].pnl < 0 ? -1 : 0;
    if (sign === 0) break;
    if (currType === 0) { currType = sign; curr = 1; }
    else if (sign === currType) curr++;
    else break;
  }
  return { bestWin, bestLoss, current: curr, currentType: currType };
}

function renderStreaks(list) {
  const s = computeStreaks(list);
  let curr = '<span class="text-slate-500">—</span>';
  if (s.current > 0) {
    curr = s.currentType > 0
      ? `<span class="text-emerald-400 font-semibold">${s.current}🔥</span>`
      : `<span class="text-red-400 font-semibold">${s.current}🧨</span>`;
  }
  return `<span>Racha actual: ${curr} · Mejor verde: <span class="text-emerald-400 font-semibold">${s.bestWin}</span> · Peor roja: <span class="text-red-400 font-semibold">${s.bestLoss}</span></span>`;
}

// ---------- Banner de objetivos diarios ----------------------------
function renderGoalsBanner() {
  const banner = $('#goalsBanner');
  const hasGoals = goals && (goals.maxTrades || goals.maxLoss || goals.dailyTarget);
  if (!hasGoals) { banner.classList.add('hidden'); return; }

  const todayKey = localDayKey(new Date());
  const todayTrades = trades.filter(t => localDayKey(t.date) === todayKey);
  const todayPnL = todayTrades.reduce((acc, t) => acc + calcTrade(t).pnl, 0);
  const count = todayTrades.length;

  const cards = [];
  if (goals.maxTrades) {
    const pct = Math.min(100, (count / goals.maxTrades) * 100);
    const reached = count >= goals.maxTrades;
    cards.push({
      label: 'Operaciones hoy',
      value: `${count} / ${goals.maxTrades}`,
      pct, color: reached ? 'bg-red-500' : 'bg-blue-500',
      warn: reached ? 'Límite alcanzado — stop trading' : null
    });
  }
  if (goals.maxLoss) {
    const lossNow = Math.max(0, -todayPnL);
    const pct = Math.min(100, (lossNow / goals.maxLoss) * 100);
    const reached = lossNow >= goals.maxLoss;
    cards.push({
      label: 'Pérdida hoy',
      value: `${fmtMoneyPlain(lossNow)} / ${fmtMoneyPlain(goals.maxLoss)}`,
      pct, color: reached ? 'bg-red-500' : (pct > 70 ? 'bg-amber-500' : 'bg-emerald-500'),
      warn: reached ? 'Límite de pérdida alcanzado — detente' : null
    });
  }
  if (goals.dailyTarget) {
    const pct = goals.dailyTarget > 0 ? Math.max(0, Math.min(100, (todayPnL / goals.dailyTarget) * 100)) : 0;
    const reached = todayPnL >= goals.dailyTarget;
    cards.push({
      label: 'Objetivo P&L hoy',
      value: `${fmtMoney(todayPnL)} / ${fmtMoneyPlain(goals.dailyTarget)}`,
      pct, color: reached ? 'bg-emerald-500' : 'bg-blue-500',
      warn: reached ? '¡Objetivo alcanzado! Considera parar.' : null
    });
  }

  const anyWarn = cards.some(c => c.warn);
  banner.className = `glass rounded-2xl p-4 mb-3 ${anyWarn ? 'border border-red-500/40' : ''}`;
  banner.classList.remove('hidden');
  banner.innerHTML = `
    <div class="flex items-center justify-between mb-3 flex-wrap gap-2">
      <h2 class="text-sm font-semibold text-slate-300">Hoy · ${new Date().toLocaleDateString()}</h2>
      ${anyWarn ? `<span class="badge bg-red-500/20 text-red-300">⚠ ${cards.find(c=>c.warn).warn}</span>` : ''}
    </div>
    <div class="grid grid-cols-1 sm:grid-cols-${cards.length} gap-3">
      ${cards.map(c => `
        <div>
          <div class="flex justify-between text-xs text-slate-400 mb-1"><span>${c.label}</span><span class="text-slate-200">${c.value}</span></div>
          <div class="h-2 rounded-full bg-white/5 overflow-hidden">
            <div class="h-full ${c.color} transition-all" style="width:${c.pct}%"></div>
          </div>
        </div>
      `).join('')}
    </div>
  `;
}

// ---------- Diálogo: abrir / cerrar ---------------------------------
function openDialog(trade = null) {
  editingId = trade?.id || null;
  $('#dialogTitle').textContent = trade ? 'Editar operación' : 'Nueva operación';
  $('#btnDelete').classList.toggle('hidden', !trade);
  $('#fId').value = trade?.id || '';
  // Fecha por defecto = ahora
  const now = trade ? new Date(trade.date) : new Date();
  const pad = (n) => String(n).padStart(2, '0');
  $('#fDate').value = `${now.getFullYear()}-${pad(now.getMonth()+1)}-${pad(now.getDate())}T${pad(now.getHours())}:${pad(now.getMinutes())}`;
  $('#fInst').value = trade?.instrument || 'MES';
  $('#fSide').value = trade?.side || 'long';
  $('#fQty').value = trade?.qty ?? 1;
  $('#fEntry').value = trade?.entry ?? '';
  $('#fExit').value = trade?.exit ?? '';
  $('#fStop').value = trade?.stop ?? '';
  $('#fTp').value = trade?.tp ?? '';
  $('#fFees').value = trade?.fees ?? 0;
  $('#fSetup').value = trade?.setup || '';
  $('#fEmotion').value = trade?.emotion || '';
  $('#fNotes').value = trade?.notes || '';
  $('#fPointValue').value = trade?.pointValue ?? 1;
  togglePvWrap();
  setSide(trade?.side || 'long');
  currentMistakes = [...(trade?.mistakes || [])];
  renderEmotionChips();
  renderMistakeChips();
  // tags
  setTags(trade?.tags || []);
  // screenshot
  setScreenshot(trade?.screenshot || '');
  // datalist + checklist desde playbook
  refreshSetupDatalist();
  renderChecklistForSetup();
  updatePreview();
  $('#tradeDialog').showModal();
}

// ---------- Tags (chip input) --------------------------------------
let currentTags = [];
function setTags(arr) {
  currentTags = Array.isArray(arr) ? [...arr] : [];
  renderTagsBox();
}
function renderTagsBox() {
  const box = $('#fTagsBox');
  // Limpia todo menos el input
  Array.from(box.querySelectorAll('.tag-chip')).forEach(n => n.remove());
  const input = $('#fTagsInput');
  currentTags.forEach((tag, i) => {
    const chip = document.createElement('span');
    chip.className = 'tag-chip badge bg-blue-500/15 text-blue-300 inline-flex items-center gap-1';
    chip.innerHTML = `${escapeHtml(tag)}<button type="button" data-tagi="${i}" class="text-blue-200 hover:text-red-300">×</button>`;
    box.insertBefore(chip, input);
  });
}
function addTagFromInput() {
  const input = $('#fTagsInput');
  const raw = input.value.trim().replace(/,$/, '').trim();
  if (!raw) return;
  // permite múltiples separados por coma
  raw.split(',').map(s => s.trim()).filter(Boolean).forEach(t => {
    if (!currentTags.includes(t)) currentTags.push(t);
  });
  input.value = '';
  renderTagsBox();
}

// ---------- Datalist de setups + checklist del playbook ------------
function refreshSetupDatalist() {
  const dl = $('#setupList');
  const built = ['Breakout','ORB','Pullback','Reversión','Range','Trend follow'];
  const fromPb = playbook.map(p => p.name);
  const all = Array.from(new Set([...fromPb, ...built]));
  dl.innerHTML = all.map(n => `<option value="${escapeHtml(n)}"></option>`).join('');
}
function renderChecklistForSetup() {
  const box = $('#fChecklist');
  const name = $('#fSetup').value.trim();
  const pb = playbook.find(p => p.name.toLowerCase() === name.toLowerCase());
  if (!pb || !pb.rules?.length) { box.classList.add('hidden'); box.innerHTML = ''; return; }
  box.classList.remove('hidden');
  box.innerHTML = `
    <div class="glass rounded-md p-3">
      <div class="text-[11px] uppercase tracking-wider text-slate-400 mb-2">Checklist · ${escapeHtml(pb.name)}</div>
      ${pb.desc ? `<div class="text-xs text-slate-400 mb-2">${escapeHtml(pb.desc)}</div>` : ''}
      <ul class="space-y-1">
        ${pb.rules.map((r, i) => `
          <li class="flex items-start gap-2 text-xs text-slate-200">
            <input type="checkbox" id="chk_${i}" class="mt-0.5 accent-blue-500" />
            <label for="chk_${i}" class="cursor-pointer">${escapeHtml(r)}</label>
          </li>
        `).join('')}
      </ul>
    </div>
  `;
}

// ---------- Screenshot helpers --------------------------------------
function setScreenshot(dataUrl) {
  $('#fScreenshot').value = dataUrl || '';
  if (dataUrl) {
    $('#fScreenshotImg').src = dataUrl;
    $('#fScreenshotPreview').classList.remove('hidden');
    $('#fScreenshotClear').classList.remove('hidden');
    const sizeKb = Math.round((dataUrl.length * 0.75) / 1024);
    $('#fScreenshotInfo').textContent = `Imagen cargada (~${sizeKb} KB)`;
  } else {
    $('#fScreenshotImg').src = '';
    $('#fScreenshotPreview').classList.add('hidden');
    $('#fScreenshotClear').classList.add('hidden');
    $('#fScreenshotInfo').textContent = 'Sin imagen';
  }
}

function fileToCompressedDataUrl(file, maxW = 1600, quality = 0.82) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxW / img.width);
        const w = Math.round(img.width * scale);
        const h = Math.round(img.height * scale);
        const c = document.createElement('canvas'); c.width = w; c.height = h;
        c.getContext('2d').drawImage(img, 0, 0, w, h);
        resolve(c.toDataURL('image/jpeg', quality));
      };
      img.onerror = reject;
      img.src = e.target.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}
function closeDialog() { $('#tradeDialog').close(); }

// ---------- Chips de emoción y errores ------------------------------
function renderEmotionChips() {
  const cur = $('#fEmotion').value;
  $('#fEmotionChips').innerHTML = EMOTIONS.map(e =>
    `<button type="button" data-emo="${e}" class="chip ${cur === e ? 'on' : ''}">${e}</button>`).join('');
}
function renderMistakeChips() {
  $('#fMistakeChips').innerHTML = MISTAKES.map(m =>
    `<button type="button" data-mis="${m}" class="chip ${currentMistakes.includes(m) ? 'on' : ''}">${m}</button>`).join('');
}
function setSide(side) {
  $('#fSide').value = side;
  $('#sideLong').className = `side-btn rounded-md px-2 py-2 text-sm font-semibold ${side === 'long' ? 'active-long' : ''}`;
  $('#sideShort').className = `side-btn rounded-md px-2 py-2 text-sm font-semibold ${side === 'short' ? 'active-short' : ''}`;
}
function togglePvWrap() {
  $('#pvWrap').classList.toggle('hidden', $('#fInst').value !== 'CUSTOM');
}

// ---------- Preview en vivo del P&L ---------------------------------
function updatePreview() {
  const draft = readForm();
  const box = $('#livePreview');
  if (draft.entry == null || draft.exit == null) { box.innerHTML = ''; return; }
  const { points, pnl, rMultiple } = calcTrade(draft);
  const inst = INSTRUMENTS[draft.instrument];
  const ticks = inst ? (points / inst.tickSize) : 0;
  const r = rMultiple == null ? '—' : (rMultiple>=0?'+':'') + rMultiple.toFixed(2) + 'R';
  box.innerHTML = `
    <div class="glass rounded-lg p-2 flex items-center justify-between text-xs">
      <span class="text-slate-400">Vista previa</span>
      <span class="flex items-center gap-3">
        <span class="text-slate-400">${points.toFixed(2)} pts · ${ticks.toFixed(0)} ticks</span>
        <span class="font-semibold ${pnl>=0?'pos':'neg'}">${fmtMoney(pnl)}</span>
        <span class="${rMultiple==null?'text-slate-500':(rMultiple>=0?'pos':'neg')}">${r}</span>
      </span>
    </div>
  `;
}

function readForm() {
  const num = (id) => {
    const v = $(id).value;
    return v === '' ? null : parseFloat(v);
  };
  const mistakes = [...currentMistakes];
  return {
    id: $('#fId').value || uid(),
    date: $('#fDate').value || new Date().toISOString(),
    instrument: $('#fInst').value,
    side: $('#fSide').value,
    qty: parseInt($('#fQty').value, 10) || 1,
    entry: num('#fEntry'),
    exit: num('#fExit'),
    stop: num('#fStop'),
    tp: num('#fTp'),
    fees: num('#fFees') || 0,
    pointValue: $('#fInst').value === 'CUSTOM' ? (num('#fPointValue') || 1) : undefined,
    setup: $('#fSetup').value.trim(),
    emotion: $('#fEmotion').value,
    mistakes,
    notes: $('#fNotes').value.trim(),
    screenshot: $('#fScreenshot').value || '',
    tags: [...currentTags],
  };
}

// ---------- Export / Import -----------------------------------------
function exportCSV() {
  if (!trades.length) { alert('No hay operaciones para exportar.'); return; }
  const headers = ['id','date','instrument','side','qty','entry','exit','stop','tp','fees','pnl','rMultiple','setup','emotion','mistakes','notes'];
  const rows = trades.map(t => {
    const c = calcTrade(t);
    return headers.map(h => {
      let v;
      if (h === 'pnl') v = c.pnl.toFixed(2);
      else if (h === 'rMultiple') v = c.rMultiple == null ? '' : c.rMultiple.toFixed(3);
      else if (h === 'mistakes') v = (t.mistakes || []).join('|');
      else v = t[h] ?? '';
      const s = String(v).replace(/"/g, '""');
      return /[",\n]/.test(s) ? `"${s}"` : s;
    }).join(',');
  });
  const csv = [headers.join(','), ...rows].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = `diario_trading_${new Date().toISOString().slice(0,10)}.csv`;
  a.click(); URL.revokeObjectURL(url);
  // También JSON para reimportar
  const blob2 = new Blob([JSON.stringify(trades, null, 2)], { type: 'application/json' });
  const url2 = URL.createObjectURL(blob2);
  const a2 = document.createElement('a');
  a2.href = url2; a2.download = `diario_trading_${new Date().toISOString().slice(0,10)}.json`;
  a2.click(); URL.revokeObjectURL(url2);
}

function importJSON(file) {
  const reader = new FileReader();
  reader.onload = (e) => {
    try {
      const data = JSON.parse(e.target.result);
      if (!Array.isArray(data)) throw new Error('Formato inválido');
      if (!confirm(`Importar ${data.length} operaciones? Se añadirán al historial actual.`)) return;
      // Reasignar ids si chocan
      const existing = new Set(trades.map(t => t.id));
      data.forEach(t => { if (!t.id || existing.has(t.id)) t.id = uid(); });
      trades = trades.concat(data);
      saveTrades(); refreshInstrumentFilter(); renderAll();
    } catch (err) { alert('Error al importar: ' + err.message); }
  };
  reader.readAsText(file);
}

// ---------- Inicialización -------------------------------------------
function populateInstrumentSelects() {
  const optsHtml = Object.entries(INSTRUMENTS).map(([k, v]) =>
    `<option value="${k}">${k} — ${v.name}</option>`).join('');
  $('#fInst').innerHTML = optsHtml;
  refreshInstrumentFilter();
}
function refreshInstrumentFilter() {
  const used = Array.from(new Set(trades.map(t => t.instrument))).sort();
  $('#fInstrument').innerHTML = '<option value="">Todos</option>' +
    used.map(k => `<option value="${k}">${k}</option>`).join('');
}

function bindEvents() {
  $('#btnNew').addEventListener('click', () => openDialog());
  $('#btnCancel').addEventListener('click', closeDialog);
  $('#btnClose').addEventListener('click', closeDialog);
  $('#btnExport').addEventListener('click', exportCSV);
  $('#btnImport').addEventListener('click', () => $('#fileImport').click());
  $('#fileImport').addEventListener('change', (e) => { if (e.target.files[0]) importJSON(e.target.files[0]); e.target.value = ''; });

  // Filtros
  ['#fDateFrom', '#fDateTo', '#fInstrument', '#fResult', '#fSearch'].forEach(s =>
    $(s).addEventListener('input', renderAll));
  $('#fClear').addEventListener('click', () => {
    ['#fDateFrom','#fDateTo','#fInstrument','#fResult','#fSearch'].forEach(s => $(s).value = '');
    renderAll();
  });

  // Submit form
  $('#tradeForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const t = readForm();
    if (t.entry == null || t.exit == null) { alert('Entrada y Salida son obligatorias.'); return; }
    if (editingId) {
      const idx = trades.findIndex(x => x.id === editingId);
      if (idx >= 0) trades[idx] = { ...trades[idx], ...t, id: editingId };
    } else {
      trades.push(t);
    }
    saveTrades();
    refreshInstrumentFilter();
    renderAll();
    closeDialog();
  });

  // Live preview en cambios
  ['#fInst','#fQty','#fEntry','#fExit','#fStop','#fFees','#fPointValue'].forEach(s =>
    $(s).addEventListener('input', updatePreview));
  $('#fInst').addEventListener('change', () => { togglePvWrap(); updatePreview(); });
  $('#sideLong').addEventListener('click', () => { setSide('long'); updatePreview(); });
  $('#sideShort').addEventListener('click', () => { setSide('short'); updatePreview(); });
  // Chips emoción (un solo valor, toggle)
  $('#fEmotionChips').addEventListener('click', (e) => {
    const emo = e.target.getAttribute('data-emo');
    if (!emo) return;
    $('#fEmotion').value = ($('#fEmotion').value === emo) ? '' : emo;
    renderEmotionChips();
  });
  // Chips errores (multi)
  $('#fMistakeChips').addEventListener('click', (e) => {
    const m = e.target.getAttribute('data-mis');
    if (!m) return;
    const i = currentMistakes.indexOf(m);
    if (i >= 0) currentMistakes.splice(i, 1); else currentMistakes.push(m);
    renderMistakeChips();
  });
  // Setup -> checklist dinámica
  $('#fSetup').addEventListener('input', renderChecklistForSetup);

  // Tags chip input
  $('#fTagsBox').addEventListener('click', () => $('#fTagsInput').focus());
  $('#fTagsInput').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); addTagFromInput(); }
    else if (e.key === 'Backspace' && !$('#fTagsInput').value && currentTags.length) {
      currentTags.pop(); renderTagsBox();
    }
  });
  $('#fTagsInput').addEventListener('blur', addTagFromInput);
  $('#fTagsBox').addEventListener('click', (e) => {
    const i = e.target.getAttribute('data-tagi');
    if (i != null) { currentTags.splice(parseInt(i, 10), 1); renderTagsBox(); }
  });

  // Eliminar desde diálogo
  $('#btnDelete').addEventListener('click', () => {
    if (!editingId) return;
    if (!confirm('¿Eliminar esta operación?')) return;
    trades = trades.filter(t => t.id !== editingId);
    saveTrades(); refreshInstrumentFilter(); renderAll(); closeDialog();
  });

  // Edit/Del/Img desde tabla (delegación)
  $('#tradesBody').addEventListener('click', (e) => {
    const idEdit = e.target.getAttribute('data-edit');
    const idDel = e.target.getAttribute('data-del');
    const idImg = e.target.getAttribute('data-img');
    if (idEdit) {
      const t = trades.find(x => x.id === idEdit);
      if (t) openDialog(t);
    } else if (idDel) {
      if (!confirm('¿Eliminar esta operación?')) return;
      trades = trades.filter(x => x.id !== idDel);
      saveTrades(); refreshInstrumentFilter(); renderAll();
    } else if (idImg) {
      const t = trades.find(x => x.id === idImg);
      if (t?.screenshot) { $('#imgViewer').src = t.screenshot; $('#imgDialog').showModal(); }
    }
  });

  // Heatmap navegación
  $('#hmPrev').addEventListener('click', () => { hmMonth--; if (hmMonth < 0) { hmMonth = 11; hmYear--; } renderHeatmap(applyFilters()); });
  $('#hmNext').addEventListener('click', () => { hmMonth++; if (hmMonth > 11) { hmMonth = 0; hmYear++; } renderHeatmap(applyFilters()); });
  // Clic en día del heatmap → filtra la tabla a ese día
  $('#heatmap').addEventListener('click', (e) => {
    const cell = e.target.closest('[data-day]');
    if (!cell) return;
    const day = cell.getAttribute('data-day');
    if ($('#fDateFrom').value === day && $('#fDateTo').value === day) {
      $('#fDateFrom').value = ''; $('#fDateTo').value = '';
    } else {
      $('#fDateFrom').value = day; $('#fDateTo').value = day;
    }
    renderAll();
  });
  // Atajo: N abre nueva operación
  document.addEventListener('keydown', (e) => {
    if (e.key.toLowerCase() !== 'n') return;
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (document.querySelector('dialog[open]')) return;
    e.preventDefault();
    openDialog();
  });

  // Screenshot: subir archivo
  $('#fScreenshotFile').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try { setScreenshot(await fileToCompressedDataUrl(file)); }
    catch { alert('No se pudo cargar la imagen.'); }
    e.target.value = '';
  });
  $('#fScreenshotClear').addEventListener('click', () => setScreenshot(''));
  // Pegar imagen con Ctrl+V mientras el diálogo está abierto
  $('#tradeForm').addEventListener('paste', async (e) => {
    const item = Array.from(e.clipboardData?.items || []).find(i => i.type.startsWith('image/'));
    if (!item) return;
    e.preventDefault();
    const file = item.getAsFile();
    if (file) { try { setScreenshot(await fileToCompressedDataUrl(file)); } catch {} }
  });
  // Cerrar visor de imagen
  $('#imgClose').addEventListener('click', () => $('#imgDialog').close());
  $('#imgDialog').addEventListener('click', (e) => { if (e.target.id === 'imgDialog') $('#imgDialog').close(); });

  // Objetivos diarios
  $('#btnGoals').addEventListener('click', () => {
    $('#gMaxTrades').value     = goals.maxTrades     ?? '';
    $('#gMaxLoss').value       = goals.maxLoss       ?? '';
    $('#gDailyTarget').value   = goals.dailyTarget   ?? '';
    $('#gRiskPerTrade').value  = goals.riskPerTrade  ?? '';
    $('#goalsDialog').showModal();
  });
  $('#goalsCancel').addEventListener('click', () => $('#goalsDialog').close());
  $('#goalsClose').addEventListener('click', () => $('#goalsDialog').close());
  $('#goalsReset').addEventListener('click', () => {
    if (!confirm('¿Borrar todos los objetivos?')) return;
    goals = {}; saveGoals(); $('#goalsDialog').close(); renderAll();
  });
  $('#goalsForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const num = (id) => { const v = $(id).value; return v === '' ? undefined : parseFloat(v); };
    goals = {
      maxTrades:    num('#gMaxTrades'),
      maxLoss:      num('#gMaxLoss'),
      dailyTarget:  num('#gDailyTarget'),
      riskPerTrade: num('#gRiskPerTrade'),
    };
    saveGoals();
    $('#goalsDialog').close();
    renderAll();
  });

  // Playbook
  $('#btnPlaybook').addEventListener('click', () => { renderPlaybookList(); $('#playbookDialog').showModal(); });
  $('#pbClose').addEventListener('click', () => $('#playbookDialog').close());
  $('#pbAdd').addEventListener('click', () => openPbEdit(null));
  $('#pbList').addEventListener('click', (e) => {
    const idEdit = e.target.getAttribute('data-pb-edit');
    const idDel  = e.target.getAttribute('data-pb-del');
    if (idEdit) { const p = playbook.find(x => x.id === idEdit); if (p) openPbEdit(p); }
    else if (idDel) {
      if (!confirm('¿Eliminar este setup?')) return;
      playbook = playbook.filter(x => x.id !== idDel);
      savePlaybook(); renderPlaybookList(); refreshSetupDatalist();
    }
  });
  $('#pbEditClose').addEventListener('click', () => $('#pbEditDialog').close());
  $('#pbCancel').addEventListener('click', () => $('#pbEditDialog').close());
  $('#pbDelete').addEventListener('click', () => {
    if (!editingPbId) return;
    if (!confirm('¿Eliminar este setup?')) return;
    playbook = playbook.filter(x => x.id !== editingPbId);
    savePlaybook(); $('#pbEditDialog').close(); renderPlaybookList(); refreshSetupDatalist();
  });
  $('#pbEditForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const data = {
      id: editingPbId || uid(),
      name: $('#pbName').value.trim(),
      desc: $('#pbDesc').value.trim(),
      rules: $('#pbRules').value.split('\n').map(s => s.trim()).filter(Boolean),
    };
    if (!data.name) return;
    if (editingPbId) {
      const idx = playbook.findIndex(x => x.id === editingPbId);
      if (idx >= 0) playbook[idx] = data;
    } else {
      playbook.push(data);
    }
    savePlaybook();
    $('#pbEditDialog').close();
    renderPlaybookList();
    refreshSetupDatalist();
  });
}

function renderPlaybookList() {
  const list = $('#pbList');
  if (!playbook.length) {
    list.innerHTML = `<div class="text-center text-sm text-slate-400 py-6">Aún no tienes setups. Pulsa <span class="text-blue-400">+ Nuevo setup</span> para crear el primero.</div>`;
    return;
  }
  list.innerHTML = playbook.map(p => `
    <div class="glass rounded-lg p-3">
      <div class="flex items-start justify-between gap-2">
        <div class="min-w-0">
          <div class="font-semibold">${escapeHtml(p.name)}</div>
          ${p.desc ? `<div class="text-xs text-slate-400">${escapeHtml(p.desc)}</div>` : ''}
          <ul class="text-xs text-slate-300 mt-2 list-disc list-inside space-y-0.5">
            ${(p.rules || []).map(r => `<li>${escapeHtml(r)}</li>`).join('')}
          </ul>
        </div>
        <div class="shrink-0 flex gap-2">
          <button data-pb-edit="${p.id}" class="text-slate-400 hover:text-blue-400" title="Editar">✎</button>
          <button data-pb-del="${p.id}" class="text-slate-400 hover:text-red-400" title="Eliminar">🗑</button>
        </div>
      </div>
    </div>
  `).join('');
}

function openPbEdit(pb) {
  editingPbId = pb?.id || null;
  $('#pbEditTitle').textContent = pb ? 'Editar setup' : 'Nuevo setup';
  $('#pbId').value = pb?.id || '';
  $('#pbName').value = pb?.name || '';
  $('#pbDesc').value = pb?.desc || '';
  $('#pbRules').value = (pb?.rules || []).join('\n');
  $('#pbDelete').classList.toggle('hidden', !pb);
  $('#pbEditDialog').showModal();
}

// ---------- Demo seed (solo primera vez si no hay datos) -------------
function maybeSeed() {
  if (trades.length) return;
  const today = new Date();
  const mk = (daysAgo, h, inst, side, entry, exit, stop, qty, setup, emotion, notes) => {
    const d = new Date(today); d.setDate(d.getDate() - daysAgo); d.setHours(h, 30, 0, 0);
    return { id: uid(), date: d.toISOString(), instrument: inst, side, qty, entry, exit, stop, tp: null, fees: 1.24 * qty, setup, emotion, mistakes: [], notes };
  };
  trades = [
    mk(5, 9,  'MES','long', 5210.25, 5215.75, 5208.00, 2, 'ORB',       'Calmado', 'Apertura limpia, siguió tendencia.'),
    mk(4, 10, 'MES','short',5220.50, 5216.25, 5223.00, 1, 'Reversión', 'Confiado','Doble techo en VWAP.'),
    mk(3, 11, 'MNQ','long', 18250.00,18242.00,18245.00,1, 'Breakout',  'FOMO',    'Entrada tarde, lección: esperar pullback.'),
    mk(2, 9,  'MES','long', 5198.50, 5205.25, 5196.00, 2, 'Pullback',  'Calmado', 'Buena gestión, salida en objetivo.'),
    mk(1, 14, 'MES','short',5230.75, 5232.00, 5234.00, 1, 'Range',     'Ansioso', 'Cerrada en BE+, evitó pérdida.'),
  ];
  trades.forEach((t, i) => { t.tags = i === 0 ? ['ny-open','high-vol'] : (i === 2 ? ['fomo','tech'] : []); });
  saveTrades();
  if (!playbook.length) {
    playbook = [{
      id: uid(), name: 'ORB',
      desc: 'Apertura del rango de los primeros 5 minutos.',
      rules: ['Esperar cierre del rango 5m','Romper máximo/mínimo con volumen','Stop al lado opuesto del rango','R:R mínimo 1:2','No operar si hay noticia top']
    }];
    savePlaybook();
  }
}

// ---------- Tema claro/oscuro ---------------------------------------
const THEME_KEY = 'diario_trading_theme';
function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  $('#btnTheme').textContent = theme === 'light' ? '☀️' : '🌙';
  localStorage.setItem(THEME_KEY, theme);
  if (equityChart) renderEquity(applyFilters());
}
function toggleTheme() {
  const cur = document.documentElement.getAttribute('data-theme') || 'dark';
  applyTheme(cur === 'light' ? 'dark' : 'light');
}

// ---------- Boot ----------------------------------------------------
populateInstrumentSelects();
maybeSeed();
refreshSetupDatalist();
bindEvents();
applyTheme(localStorage.getItem(THEME_KEY) || 'dark');
$('#btnTheme').addEventListener('click', toggleTheme);
$('#btnHelp').addEventListener('click', () => $('#helpDialog').showModal());
$('#helpClose').addEventListener('click', () => $('#helpDialog').close());
$('#helpDialog').addEventListener('click', (e) => { if (e.target.id === 'helpDialog') $('#helpDialog').close(); });
renderAll();
