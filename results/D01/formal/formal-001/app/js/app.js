"use strict";
const $ = s => document.querySelector(s);

const state = {
  tab: "add",
  reportYm: null,
  bills: { month: null, member: null, cat: null, q: "" },
  draftAdd: { amount: "", category: null, member: null, date: null, note: "" },
  editId: null,
  draftEdit: null,
  kpCtx: null
};
const addDraft = state.draftAdd;

function fmtDayLabel(dateStr) {
  const [y, m, d] = dateStr.split("-").map(Number);
  const wd = "日一二三四五六"[new Date(y, m - 1, d).getDay()];
  const prefix = dateStr === today() ? "今天 · " : "";
  return `${prefix}${m}月${d}日 周${wd}`;
}
function ymLabel(ym) { const [y, m] = ym.split("-"); return `${y}年${Number(m)}月`; }

/* ================= 初始化 ================= */
async function boot() {
  await data_init();
  const t = today();
  state.reportYm = t.slice(0, 7);
  state.bills.month = state.reportYm;
  addDraft.date = t;
  addDraft.category = getCategories()[0] || null;
  addDraft.member = getMembers()[0] || null;

  $("#app-date").textContent = "今天 " + fmtDayLabel(t).replace("今天 · ", "");
  $("#add-date").max = t;
  $("#add-date").value = addDraft.date;
  $("#add-note").addEventListener("input", e => { addDraft.note = e.target.value; });
  $("#add-date").addEventListener("change", e => { addDraft.date = e.target.value; });
  $("#btn-save").addEventListener("click", saveAdd);
  $("#tabbar").addEventListener("click", e => {
    const b = e.target.closest(".tab"); if (b) switchTab(b.dataset.tab);
  });
  $("#view-add").addEventListener("click", onAddClick);
  $("#view-bills").addEventListener("click", onBillsClick);
  $("#view-report").addEventListener("click", onReportClick);
  $("#keypad").addEventListener("click", onKeypadClick);
  $("#modal").addEventListener("click", onModalClick);
  document.addEventListener("keydown", e => {
    if (e.key === "Escape") {
      closeOverlay($("#keypad"));
      if (!$("#modal").classList.contains("hidden")) { closeOverlay($("#modal")); $("#modal").innerHTML = ""; $("#modal").classList.remove("center"); state.editId = null; }
    }
  });
  window.addEventListener("resize", () => { if (state.tab === "report") renderReport(); });

  $("#boot").remove();
  switchTab("add");
}
function data_init() { return storeInit(); }

function switchTab(tab) {
  state.tab = tab;
  document.querySelectorAll(".tab").forEach(b => b.classList.toggle("active", b.dataset.tab === tab));
  document.querySelectorAll(".view").forEach(v => v.classList.remove("active"));
  if (tab === "add") renderAdd();
  if (tab === "bills") renderBills();
  if (tab === "report") renderReport();
  $("#view-" + tab).classList.add("active");
}

function refreshAll() {
  if (state.tab === "add") renderAdd();
  if (state.tab === "bills") renderBills();
  if (state.tab === "report") renderReport();
}

/* ================= 记账页 ================= */
function chipsHtml(items, active, kind) {
  let h = items.map(n => `<button class="chip${n === active ? " active" : ""}" data-chip-kind="${kind}" data-val="${escapeHtml(n)}">${kind === "cat" ? categoryInfo(n).icon + " " : ""}${escapeHtml(n)}</button>`).join("");
  h += `<button class="chip chip-add" data-act="add-${kind}">＋ ${kind === "cat" ? "新类别" : "新成员"}</button>`;
  return h;
}
function renderAdd() {
  $("#add-cats").innerHTML = chipsHtml(getCategories(), addDraft.category, "cat");
  $("#add-members").innerHTML = chipsHtml(getMembers(), addDraft.member, "member");
  const aEl = $("#add-amount");
  aEl.textContent = displayAmt(addDraft.amount);
  aEl.classList.toggle("zero", !(+addDraft.amount > 0));
  $("#add-note").value = addDraft.note;
  if (!$("#add-date").value) $("#add-date").value = addDraft.date;
}
function displayAmt(s) { const f = parseFen(s || "0"); return isNaN(f) ? "0.00" : (f / 100).toFixed(2); }

function onAddClick(e) {
  const chip = e.target.closest("[data-chip-kind]");
  if (chip) {
    if (chip.dataset.chipKind === "cat") addDraft.category = chip.dataset.val;
    else addDraft.member = chip.dataset.val;
    renderAdd(); setKpDisplay(); return;
  }
  if (e.target.closest("#add-amount") || e.target.closest(".amt-line")) { openKeypad("add"); return; }
  const act = e.target.closest("[data-act]");
  if (act && act.dataset.act === "add-cat") promptText({ title: "新增支出类别", placeholder: "例如：宠物", max: 6, onOk: v => { const r = addCategory(v); if (r.err) return r.err; addDraft.category = v; refreshAll(); toast(`已添加类别「${v}」`); return null; } });
  if (act && act.dataset.act === "add-member") promptText({ title: "新增家庭成员", placeholder: "成员名字", max: 6, onOk: v => { const r = addMember(v); if (r.err) return r.err; addDraft.member = v; refreshAll(); toast(`已添加成员「${v}」`); return null; } });
}

function saveAdd() {
  const errEl = $("#add-err");
  const fail = msg => { errEl.textContent = msg; $(".add-card").classList.remove("shake"); void $(".add-card").offsetWidth; $(".add-card").classList.add("shake"); };
  const fen = parseFen(addDraft.amount);
  if (!(fen > 0)) return fail("请先点击金额数字，输入大于 0 的金额");
  if (!addDraft.category) return fail("请选择支出类别");
  if (!addDraft.member) return fail("请选择家庭成员");
  if (!addDraft.date) return fail("请选择日期");
  if (addDraft.date > today()) return fail("日期不能晚于今天");
  if (addDraft.note.trim().length > 30) return fail("备注请控制在 30 字以内");
  errEl.textContent = "";
  addExpense({ date: addDraft.date, member: addDraft.member, category: addDraft.category, amount: fen, note: addDraft.note.trim() });
  addDraft.amount = ""; addDraft.note = ""; addDraft.date = today();
  $("#add-date").value = addDraft.date;
  closeOverlay($("#keypad"));
  renderAdd();
  toast(`已记录 ${categoryInfo(addDraft.category).icon} ${escapeHtml(addDraft.category)} ¥${fmtMoney(fen)}`);
}

/* ================= 数字键盘 ================= */
const KEYS = ["7","8","9","4","5","6","1","2","3",".","0","del"];
function buildKeypad() {
  $("#kp-panel").innerHTML = `
    <div class="kp-top"><span></span><span class="kp-title" id="kp-title">支出金额</span><button class="kp-close" data-kp="close">完成 ▾</button></div>
    <div class="kp-display" id="kp-display">¥ 0.00</div>
    <div class="kp-grid">
      ${KEYS.map(k => k === "del"
        ? `<button class="kp-key" data-kp="del" aria-label="退格">⌫</button>`
        : `<button class="kp-key" data-kp="${k}">${k}</button>`).join("")}
    </div>`;
}
function openKeypad(ctx) {
  state.kpCtx = ctx;
  buildKeypad();
  $("#kp-title").textContent = ctx === "edit" ? "修改金额" : "支出金额";
  setKpDisplay();
  openOverlay($("#keypad"));
}
function kpAmount() { return state.kpCtx === "edit" ? state.draftEdit.amount : addDraft.amount; }
function setKpAmt(v) { if (state.kpCtx === "edit") state.draftEdit.amount = v; else addDraft.amount = v; }
function setKpDisplay() {
  const el = $("#kp-display"); if (el) el.textContent = "¥ " + displayAmt(kpAmount());
  $("#add-amount").textContent = displayAmt(addDraft.amount);
  $("#add-amount").classList.toggle("zero", !(+addDraft.amount > 0));
  const mEl = document.getElementById("edit-amt");
  if (mEl) { mEl.textContent = displayAmt(state.draftEdit ? state.draftEdit.amount : ""); mEl.classList.toggle("zero", !(+(state.draftEdit && state.draftEdit.amount) > 0)); }
}
function kpPress(k) {
  let a = kpAmount();
  if (k === "del") { a = a.slice(0, -1); if (a === "0") a = ""; }
  else if (k === ".") { if (!a.includes(".")) a = (a === "" ? "0." : a + "."); }
  else {
    if (a.includes(".") && a.split(".")[1].length >= 2) return;
    if (!a.includes(".") && a.length >= 7) return;
    if (a === "0") a = k; else a = a + k;
  }
  setKpAmt(a); setKpDisplay();
}
function onKeypadClick(e) {
  if (e.target.id === "keypad") { closeOverlay($("#keypad")); return; }
  const b = e.target.closest("[data-kp]"); if (!b) return;
  const k = b.dataset.kp;
  if (k === "close") closeOverlay($("#keypad"));
  else kpPress(k);
}

/* ================= 覆盖层 / 提示 ================= */
function openOverlay(el) { el.classList.remove("hidden"); el.setAttribute("aria-hidden", "false"); document.body.style.overflow = "hidden"; }
function closeOverlay(el) {
  if (el.classList.contains("hidden")) return;
  el.classList.remove("center");
  el.classList.add("hidden"); el.setAttribute("aria-hidden", "true");
  if (el.id === "keypad") { state.kpCtx = null; if (state.editId) refreshModalAmt(); }
  if (!document.querySelector(".overlay:not(.hidden)")) document.body.style.overflow = "";
}
let toastTimer = null;
function toast(msg, opts = {}) {
  const host = $("#toast-host");
  host.innerHTML = "";
  const t = document.createElement("div");
  t.className = "toast" + (opts.err ? " err" : "");
  const s = document.createElement("span");
  s.innerHTML = msg;
  t.appendChild(s);
  if (opts.undo) {
    const b = document.createElement("button");
    b.className = "undo"; b.textContent = "撤销";
    b.addEventListener("click", () => { opts.onUndo(); host.innerHTML = ""; refreshAll(); });
    t.appendChild(b);
  }
  host.appendChild(t);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { if (t.parentNode) t.remove(); }, opts.undo ? 5000 : 2200);
}

/* ================= 文本输入弹层（新增成员/类别） ================= */
function promptText({ title, placeholder, max, onOk }) {
  const host = $("#modal");
  host.classList.add("center");
  host.innerHTML = `<div class="dialog">
    <div class="d-text"><b>${escapeHtml(title)}</b><br><span class="muted small">最多 ${max} 个字</span></div>
    <input class="txt-field" id="pt-input" maxlength="${max}" placeholder="${escapeHtml(placeholder)}">
    <div class="err-msg" id="pt-err"></div>
    <div class="btn-row"><button class="btn ghost" data-act="pt-cancel">取消</button><button class="btn primary" data-act="pt-ok">添加</button></div>
  </div>`;
  openOverlay(host);
  const input = $("#pt-input");
  setTimeout(() => input.focus(), 60);
  const submit = () => {
    const v = input.value.trim();
    let err = null;
    if (!v) err = "名字不能为空";
    else if (v.length > max) err = `最多 ${max} 个字`;
    if (!err) err = onOk(v);
    if (err) { $("#pt-err").textContent = err; return; }
    closeOverlay(host); host.classList.remove("center"); host.innerHTML = "";
  };
  host.__onOk = submit;
  input.addEventListener("keydown", e => { if (e.key === "Enter") submit(); });
}

/* ================= 账单页 ================= */
function renderBills() {
  const b = state.bills;
  const cur = today().slice(0, 7);
  const list = b.month ? getExpenses().filter(e => monthKey(b.month, e.date)) : getExpenses().slice();
  const f = list.filter(e =>
    (!b.member || e.member === b.member) &&
    (!b.cat || e.category === b.cat) &&
    (!b.q || ((e.note || "") + e.member + e.category).toLowerCase().includes(b.q.toLowerCase()))
  ).sort((x, y) => y.date === x.date ? (y.id > x.id ? 1 : -1) : (y.date > x.date ? 1 : -1));
  const totalFen = sum(f);

  let h = `<div class="bills-head">
    <div class="month-nav">
      <button data-nav="b-prev" aria-label="上个月">‹</button>
      <span class="month-label">${b.month ? ymLabel(b.month) : "全部月份"}</span>
      <button data-nav="b-next" ${b.month === cur || !b.month ? "disabled" : ""} aria-label="下个月">›</button>
      ${b.month ? `<button class="btn ghost" style="padding:4px 10px;font-size:12px" data-nav="b-all">看全部</button>` : `<button class="btn ghost" style="padding:4px 10px;font-size:12px" data-nav="b-cur">只看本月</button>`}
    </div>
    <span class="bills-count">${f.length ? fmtMoney(totalFen) + " 元" : ""}</span>
  </div>
  <label class="search">
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
    <input id="bill-search" type="search" placeholder="搜备注、成员、类别" value="${escapeHtml(b.q)}">
  </label>
  <div class="fchips-row">
    <button class="fchip${b.member ? " on" : ""}" data-f="member">${escapeHtml(b.member || "全部成员")}<span>▾</span></button>
    <button class="fchip${b.cat ? " on" : ""}" data-f="cat">${b.cat ? categoryInfo(b.cat).icon + " " : ""}${escapeHtml(b.cat || "全部类别")}<span>▾</span></button>
  </div>`;

  if (!f.length) {
    h += `<div class="card empty">${list.length ? "没有符合筛选条件的账单，试试换个条件。" : (b.month ? "这个月还没有账单。" : "还没有任何账单，去「记账」记第一笔吧。")}</div>`;
  } else {
    const groups = [];
    let curDay = null;
    f.forEach(e => {
      if (!curDay || curDay.date !== e.date) { curDay = { date: e.date, items: [], fen: 0 }; groups.push(curDay); }
      curDay.items.push(e); curDay.fen += e.amount;
    });
    groups.forEach(g => {
      h += `<div class="day-group"><div class="day-head"><span>${fmtDayLabel(g.date)}</span><span>¥${fmtMoney(g.fen)}</span></div>`;
      g.items.forEach(e => {
        const c = categoryInfo(e.category), m = memberInfo(e.member);
        h += `<button class="bill-row" data-id="${e.id}">
          <span class="ic" style="background:${hexA(c.color, .14)}">${c.icon}</span>
          <span class="bill-main"><span class="bill-title">${escapeHtml(e.note || e.category)}</span>
          <span class="bill-sub">${escapeHtml(e.member)} · ${escapeHtml(e.category)}</span></span>
          <span class="bill-amt">¥${fmtMoney(e.amount)}</span>
        </button>`;
      });
      h += `</div>`;
    });
  }
  $("#view-bills").innerHTML = h;
  $("#bill-search").addEventListener("input", e => { b.q = e.target.value; debouncedBills(); });
}
let billsTimer = null;
function debouncedBills() {
  clearTimeout(billsTimer);
  billsTimer = setTimeout(() => {
    const input0 = document.activeElement;
    const focused = input0 && input0.id === "bill-search";
    const pos = focused ? input0.selectionStart : 0;
    renderBills();
    if (focused) { const el = $("#bill-search"); el.focus(); el.setSelectionRange(pos, pos); }
  }, 200);
}
function hexA(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
}
function pickFrom(list, title, onPick) {
  const host = $("#modal");
  host.innerHTML = `<div class="sheet"><h3>${title}</h3><div class="chips" style="margin-bottom:4px">
    <button class="chip" data-pick="">全部</button>
    ${list.map(n => `<button class="chip" data-pick="${escapeHtml(n)}">${escapeHtml(n)}</button>`).join("")}
  </div><div class="btn-row"><button class="btn" data-act="pick-cancel">关闭</button></div></div>`;
  openOverlay(host);
  host.__onPick = onPick;
}
function onBillsClick(e) {
  const b = state.bills;
  const nav = e.target.closest("[data-nav]");
  if (nav) {
    const k = nav.dataset.nav;
    if (k === "b-prev") b.month = ymMinus(b.month || today().slice(0, 7), 1);
    if (k === "b-next" && b.month) b.month = ymMinus(b.month, -1);
    if (k === "b-all") b.month = null;
    if (k === "b-cur") b.month = today().slice(0, 7);
    if (b.month && b.month > today().slice(0, 7)) b.month = today().slice(0, 7);
    renderBills(); return;
  }
  const f = e.target.closest("[data-f]");
  if (f) {
    if (f.dataset.f === "member") pickFrom(getMembers(), "按成员筛选", v => { b.member = v || null; });
    else pickFrom(getCategories(), "按类别筛选", v => { b.cat = v || null; });
    return;
  }
  const row = e.target.closest(".bill-row");
  if (row) openEdit(row.dataset.id);
}

/* ================= 报表页 ================= */
function renderReport() {
  const ym = state.reportYm;
  const cur = today().slice(0, 7);
  const exps = byMonth(ym);
  const total = sum(exps);
  const prevYm = ymMinus(ym, 1);
  const prev = monthTotal(prevYm);
  let cmp = "";
  if (prev > 0) {
    const pct = Math.round(Math.abs(total - prev) * 100 / prev);
    if (total > prev) cmp = `比 ${ymLabel(prevYm)} 多 ${pct}% ↑`;
    else if (total < prev) cmp = `比 ${ymLabel(prevYm)} 少 ${pct}% ↓`;
    else cmp = `与 ${ymLabel(prevYm)} 持平`;
  } else if (total > 0) cmp = `${ymLabel(prevYm)} 没有记录`;
  const cnt = exps.length;
  const maxOne = exps.length ? Math.max(...exps.map(e => e.amount)) : 0;
  const days = ym === cur ? Number(today().slice(8, 10)) : Number(ymEnd(ym).slice(8, 10));
  const avg = total ? Math.round(total / Math.max(1, days)) : 0;

  const cats = catBreakdown(ym);
  const mems = memberBreakdown(ym);
  const maxMem = mems.length ? mems[0].fen : 1;

  let h = `<div class="bills-head">
    <div class="month-nav">
      <button data-nav="r-prev" aria-label="上个月">‹</button>
      <span class="month-label">${ymLabel(ym)}</span>
      <button data-nav="r-next" ${ym === cur ? "disabled" : ""} aria-label="下个月">›</button>
    </div>
  </div>`;

  if (!cnt) {
    h += `<div class="card" style="text-align:center;padding:34px 16px">
      <div style="font-size:34px;margin-bottom:8px">📒</div>
      <p class="muted" style="margin:0 0 16px">${ymLabel(ym)}还没有账单</p>
      <button class="btn primary" data-act="go-add">去记一笔</button>
    </div>`;
  } else {
    h += `<div class="total-card">
      <div class="label">${ymLabel(ym)}支出</div>
      <div class="big"><small>¥</small>${fmtMoney(total)}</div>
      ${cmp ? `<span class="compare">${cmp}</span>` : ""}
    </div>
    <div class="stat-row">
      <div class="stat"><b>${cnt}</b><span>笔数</span></div>
      <div class="stat"><b>¥${fmtMoney(avg)}</b><span>日均</span></div>
      <div class="stat"><b>¥${fmtMoney(maxOne)}</b><span>最大单笔</span></div>
    </div>
    <div class="card">
      <div class="card-head"><span class="card-title">钱花在了哪些方面</span><span class="muted small">共 ${cats.length} 类</span></div>
      <div class="ring-wrap">
        <div class="ring" id="ring-box"></div>
        <div class="legend">${cats.map(c => `<div class="lg-item"><span class="dot" style="background:${c.color}"></span><span class="lg-name">${escapeHtml(c.name)}</span><span class="lg-pct">${Math.round(c.fen * 100 / total)}%</span><span class="lg-amt">¥${fmtMoney(c.fen)}</span></div>`).join("")}</div>
      </div>
    </div>
    <div class="card">
      <div class="card-head"><span class="card-title">家庭成员支出</span></div>
      <div class="mbars">${mems.map(m => `<div class="mbar"><div class="mbar-top"><span>${escapeHtml(m.name)}</span><span><span class="mono">¥${fmtMoney(m.fen)}</span> <span class="muted">· ${Math.round(m.fen * 100 / total)}%</span></span></div><div class="mbar-track"><div class="mbar-fill" style="width:${Math.max(4, Math.round(m.fen * 100 / maxMem))}%;background:${m.color}"></div></div></div>`).join("")}</div>
    </div>`;
  }
  h += `<div class="card">
    <div class="card-head"><span class="card-title">近 6 个月趋势<span class="trend-note">单位：元</span></span></div>
    <div class="trend-wrap" id="trend-box"></div>
  </div>`;
  $("#view-report").innerHTML = h;
  if (cnt) drawDonut($("#ring-box"), cats, total);
  drawTrend($("#trend-box"), trendMonths(6));
}
function onReportClick(e) {
  const nav = e.target.closest("[data-nav]");
  if (nav) {
    if (nav.dataset.nav === "r-prev") state.reportYm = ymMinus(state.reportYm, 1);
    if (nav.dataset.nav === "r-next" && state.reportYm < today().slice(0, 7)) state.reportYm = ymMinus(state.reportYm, -1);
    renderReport(); return;
  }
  if (e.target.closest("[data-act='go-add']")) switchTab("add");
}

/* ---- SVG 环形图 ---- */
function arcPath(cx, cy, ro, ri, a0, a1) {
  const p = (r, a) => [cx + r * Math.sin(a), cy - r * Math.cos(a)];
  const full = a1 - a0 >= Math.PI * 2 - 1e-6;
  if (full) {
    return `M ${cx} ${cy - ro} A ${ro} ${ro} 0 1 1 ${cx - 0.01} ${cy - ro} Z M ${cx} ${cy - ri} A ${ri} ${ri} 0 1 0 ${cx - 0.01} ${cy - ri} Z`;
  }
  const large = a1 - a0 > Math.PI ? 1 : 0;
  const [x0, y0] = p(ro, a0), [x1, y1] = p(ro, a1), [x2, y2] = p(ri, a1), [x3, y3] = p(ri, a0);
  return `M ${x0} ${y0} A ${ro} ${ro} 0 ${large} 1 ${x1} ${y1} L ${x2} ${y2} A ${ri} ${ri} 0 ${large} 0 ${x3} ${y3} Z`;
}
function drawDonut(box, cats, total) {
  const w = box.clientWidth || 130, cx = w / 2, r0 = cx - 2, r1 = r0 * 0.62;
  const single = cats.length === 1;
  let a = 0, paths = "";
  cats.forEach(c => {
    const sweep = c.fen / total * Math.PI * 2;
    paths += `<path d="${arcPath(cx, cx, r0, r1, a, a + (single ? Math.PI * 2 : sweep))}" fill="${c.color}" fill-rule="evenodd"></path>`;
    a += single ? 0 : sweep;
  });
  box.innerHTML = `<svg viewBox="0 0 ${w} ${w}" width="${w}" height="${w}">${paths}<text x="${cx}" y="${cx - 6}" text-anchor="middle" font-size="11" fill="#7a8794">合计</text><text x="${cx}" y="${cx + 14}" text-anchor="middle" font-size="13" font-weight="700" fill="#1f2a33">¥${fmtMoney(total)}</text></svg>`;
}

/* ---- SVG 趋势图 ---- */
function drawTrend(box, months) {
  const w = box.clientWidth || 320, h = 148;
  const pl = 8, pr = 8, pt = 12, pb = 24;
  const max = Math.max(1, ...months.map(m => m.fen));
  const step = (w - pl - pr) / (months.length - 1 || 1);
  const pts = months.map((m, i) => [pl + i * step, pt + (1 - m.fen / max) * (h - pt - pb)]);
  const line = pts.map(p => p.map(v => v.toFixed(1)).join(",")).join(" ");
  const area = `${pts[0][0].toFixed(1)},${h - pb} ` + line + ` ${pts[pts.length - 1][0].toFixed(1)},${h - pb}`;
  box.innerHTML = `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">
    <polygon points="${area}" fill="rgba(47,164,111,.10)"></polygon>
    <polyline points="${line}" fill="none" stroke="#2fa46f" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"></polyline>
    ${pts.map((p, i) => `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="${i === pts.length - 1 ? 4 : 2.5}" fill="${i === pts.length - 1 ? "#2fa46f" : "#fff"}" stroke="#2fa46f" stroke-width="2"></circle>
      <text x="${p[0].toFixed(1)}" y="${h - 7}" text-anchor="middle" font-size="11" fill="#7a8794">${months[i].label}</text>`).join("")}
  </svg>`;
}

/* ================= 编辑弹层 ================= */
function openEdit(id) {
  const e = getExpenses().find(x => x.id === id);
  if (!e) return;
  state.editId = id;
  state.draftEdit = { amount: String(e.amount / 100), category: e.category, member: e.member, date: e.date, note: e.note || "" };
  renderModal();
  openOverlay($("#modal"));
}
function renderModal() {
  const d = state.draftEdit, e = getExpenses().find(x => x.id === state.editId);
  $("#modal").innerHTML = `<div class="sheet">
    <h3>编辑账单 <span class="muted small" style="font-weight:400">${e ? e.date : ""}</span></h3>
    <div class="modal-amt" data-act="kp"><span class="cur">¥</span><span class="val${(+d.amount > 0 ? "" : " zero")}" id="edit-amt">${displayAmt(d.amount)}</span><span class="hint">点击修改金额 ✎</span></div>
    <div class="err-msg" id="edit-err"></div>
    <div class="chip-label">类别</div><div id="edit-cats" class="chips">${chipsHtml(getCategories(), d.category, "cat")}</div>
    <div class="chip-label">成员</div><div id="edit-members" class="chips">${chipsHtml(getMembers(), d.member, "member")}</div>
    <div class="field-row"><label class="field-label" for="edit-date">日期</label><input type="date" id="edit-date" value="${d.date}" max="${today()}"></div>
    <div class="field-row"><label class="field-label" for="edit-note">备注</label><input type="text" id="edit-note" maxlength="30" value="${escapeHtml(d.note)}" placeholder="选填"></div>
    <div class="btn-row">
      <button class="btn danger-ghost" data-act="del">删除</button>
      <button class="btn" data-act="close">取消</button>
      <button class="btn primary" data-act="save-edit">保存</button>
    </div>
  </div>`;
  bindModalFields();
}
function bindModalFields() {
  $("#edit-date").addEventListener("change", ev => { state.draftEdit.date = ev.target.value; });
  $("#edit-note").addEventListener("input", ev => { state.draftEdit.note = ev.target.value; });
}
function refreshModalAmt() { setKpDisplay(); }
function onModalClick(e) {
  const host = $("#modal");
  if (e.target === host) { closeOverlay(host); state.editId = null; host.innerHTML = ""; return; }
  if (host.querySelector("#pt-input")) {
    if (e.target.closest("[data-act='pt-ok']")) { host.__onOk && host.__onOk(); if (host.classList.contains("hidden")) host.innerHTML = ""; }
    if (e.target.closest("[data-act='pt-cancel']")) { closeOverlay(host); host.classList.remove("center"); host.innerHTML = ""; }
    return;
  }
  if (host.querySelector("[data-pick]")) {
    const p = e.target.closest("[data-pick]");
    if (p) { host.__onPick && host.__onPick(p.dataset.pick); closeOverlay(host); host.innerHTML = ""; renderBills(); }
    else if (e.target.closest("[data-act='pick-cancel']")) { closeOverlay(host); host.innerHTML = ""; }
    return;
  }
  if (e.target.closest("[data-act='confirm-yes']")) { host.__onYes && host.__onYes(); closeOverlay(host); host.innerHTML = ""; return; }
  if (e.target.closest("[data-act='confirm-no']")) { closeOverlay(host); host.innerHTML = ""; return; }

  const d = state.draftEdit;
  const chip = e.target.closest("[data-chip-kind]");
  if (chip) { if (chip.dataset.chipKind === "cat") d.category = chip.dataset.val; else d.member = chip.dataset.val; renderModal(); return; }
  const act = e.target.closest("[data-act]");
  if (!act) return;
  const k = act.dataset.act;
  if (k === "kp") openKeypad("edit");
  if (k === "close") { closeOverlay(host); state.editId = null; host.innerHTML = ""; }
  if (k === "add-cat") promptText({ title: "新增支出类别", placeholder: "例如：宠物", max: 6, onOk: v => { const r = addCategory(v); if (r.err) return r.err; d.category = v; renderModal(); refreshAll(); return null; } });
  if (k === "add-member") promptText({ title: "新增家庭成员", placeholder: "成员名字", max: 6, onOk: v => { const r = addMember(v); if (r.err) return r.err; d.member = v; renderModal(); refreshAll(); return null; } });
  if (k === "del") confirmDialog("确定删除这笔账单吗？", "删除", () => {
    const removed = removeExpense(state.editId);
    state.editId = null; host.innerHTML = "";
    refreshAll();
    toast("已删除这笔账单", { undo: true, onUndo: () => { if (removed) restoreExpense(removed); } });
  });
  if (k === "save-edit") {
    const fen = parseFen(d.amount);
    const errEl = $("#edit-err");
    const fail = m => { errEl.textContent = m; };
    if (!(fen > 0)) return fail("请输入大于 0 的金额");
      if (!d.category || !d.member) return fail("请选择类别和成员");
    if (!d.date || d.date > today()) return fail("日期不合法，不能晚于今天");
    updateExpense(state.editId, { amount: fen, category: d.category, member: d.member, date: d.date, note: d.note.trim().slice(0, 30) });
    closeOverlay(host); host.innerHTML = ""; state.editId = null;
    refreshAll(); toast("已保存修改 ✓");
  }
}
function confirmDialog(text, yesLabel, onYes) {
  const host = $("#modal");
  host.classList.add("center");
  host.innerHTML = `<div class="dialog"><div class="d-text">${escapeHtml(text)}</div>
    <div class="btn-row"><button class="btn ghost" data-act="confirm-no">取消</button><button class="btn danger-ghost" data-act="confirm-yes">${escapeHtml(yesLabel)}</button></div></div>`;
  openOverlay(host);
  host.__onYes = () => { onYes(); host.classList.remove("center"); };
}

document.addEventListener("DOMContentLoaded", boot);
