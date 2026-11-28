const STORAGE_KEY = "xiaoman-ledger-v1";
const BUSINESS_DATE = "2026-11-28";

const fallbackData = {
  business_date: BUSINESS_DATE,
  members: ["林岚", "陈宇", "小禾"],
  categories: ["餐饮", "日用", "交通", "教育", "健康", "居住"],
  expenses: [
    ["E001", "2026-10-02", "林岚", "餐饮", 3250, "早餐"],
    ["E002", "2026-10-04", "陈宇", "日用", 8620, "家庭日用品"],
    ["E003", "2026-10-05", "小禾", "交通", 1200, "公交充值"],
    ["E004", "2026-10-08", "小禾", "教育", 18900, "绘画课程"],
    ["E005", "2026-10-11", "林岚", "健康", 6850, "门诊"],
    ["E006", "2026-10-12", "陈宇", "居住", 21680, "水电费"],
    ["E007", "2026-10-15", "陈宇", "餐饮", 14650, "周末聚餐"],
    ["E008", "2026-10-18", "林岚", "日用", 4399, "清洁用品"],
    ["E009", "2026-10-21", "陈宇", "交通", 5600, "加油"],
    ["E010", "2026-10-24", "小禾", "教育", 3580, "练习册"],
    ["E011", "2026-10-26", "林岚", "餐饮", 9735, "蔬菜采购"],
    ["E012", "2026-10-30", "陈宇", "居住", 12000, "网络费"],
    ["E013", "2026-11-01", "林岚", "日用", 5680, "纸巾补货"],
    ["E014", "2026-11-03", "陈宇", "餐饮", 4835, "周二晚餐"],
    ["E015", "2026-11-04", "小禾", "交通", 1800, "交通卡"],
    ["E016", "2026-11-06", "林岚", "健康", 9750, "配药"],
    ["E017", "2026-11-07", "小禾", "教育", 26800, "游泳课"],
    ["E018", "2026-11-10", "陈宇", "居住", 23860, "水电费"],
    ["E019", "2026-11-12", "林岚", "餐饮", 12345, "家庭买菜"],
    ["E020", "2026-11-15", "陈宇", "交通", 8800, "加油"],
    ["E021", "2026-11-18", "小禾", "教育", 6580, "故事书"],
    ["E022", "2026-11-20", "林岚", "日用", 7450, "厨具"],
    ["E023", "2026-11-23", "陈宇", "餐饮", 17590, "家庭聚餐"],
    ["E024", "2026-11-26", "林岚", "居住", 9900, "物业维修"]
  ].map(([id, date, member, category, amount_fen, note]) => ({ id, date, member, category, amount_fen, note }))
};

const categoryMeta = {
  餐饮: { icon: "碗", color: "#e58a59", pale: "#f8e5da" },
  日用: { icon: "袋", color: "#789b8c", pale: "#e4efea" },
  交通: { icon: "车", color: "#6689a2", pale: "#e0ebf1" },
  教育: { icon: "书", color: "#d1a24b", pale: "#f6ebcf" },
  健康: { icon: "医", color: "#c36c68", pale: "#f4dfdd" },
  居住: { icon: "家", color: "#7d739b", pale: "#e8e4f0" }
};
const memberColors = ["#39745e", "#d28a52", "#7589a5", "#a66b7c"];

let state = { data: fallbackData, selectedMonth: BUSINESS_DATE.slice(0, 7), editingId: null, selectedCategory: "餐饮" };
const el = {};

document.addEventListener("DOMContentLoaded", init);

async function init() {
  cacheElements();
  state.data = await loadData();
  state.selectedMonth = newestMonth(state.data.expenses) || BUSINESS_DATE.slice(0, 7);
  populateControls();
  bindEvents();
  renderAll();
}

function cacheElements() {
  ["overviewView", "recordsView", "pageTitle", "greeting", "quickAddButton", "mobileAddButton", "viewAllButton", "monthLabel", "prevMonth", "nextMonth", "monthTotal", "monthComparison", "overviewHint", "categoryDonut", "topCategory", "categoryLegend", "categorySummary", "memberBars", "recentRecords", "allRecords", "filteredTotal", "resultsMeta", "searchInput", "monthFilter", "memberFilter", "categoryFilter", "expenseDialog", "expenseForm", "closeDialog", "cancelButton", "amountInput", "amountError", "categoryPicker", "categoryError", "memberInput", "dateInput", "noteInput", "formEyebrow", "formTitle", "deleteButton", "saveButton", "toast", "sidebarAvatars", "familyCount"].forEach(id => el[id] = document.getElementById(id));
}

async function loadData() {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved) {
    try {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed.expenses) && Array.isArray(parsed.members)) return parsed;
    } catch (_) { localStorage.removeItem(STORAGE_KEY); }
  }
  try {
    const response = await fetch("fixture.json");
    if (!response.ok) throw new Error("fixture unavailable");
    const fixture = await response.json();
    localStorage.setItem(STORAGE_KEY, JSON.stringify(fixture));
    return fixture;
  } catch (_) {
    return fallbackData;
  }
}

function saveData() { localStorage.setItem(STORAGE_KEY, JSON.stringify(state.data)); }

function populateControls() {
  el.memberInput.innerHTML = state.data.members.map(name => `<option>${escapeHtml(name)}</option>`).join("");
  el.memberFilter.innerHTML = `<option value="">全部成员</option>` + state.data.members.map(name => `<option>${escapeHtml(name)}</option>`).join("");
  el.categoryFilter.innerHTML = `<option value="">全部分类</option>` + state.data.categories.map(name => `<option>${escapeHtml(name)}</option>`).join("");
  el.categoryPicker.innerHTML = state.data.categories.map(name => {
    const meta = categoryMeta[name] || { icon: name[0] };
    return `<button type="button" class="category-option" data-category="${escapeHtml(name)}"><span>${meta.icon}</span>${escapeHtml(name)}</button>`;
  }).join("");
  el.sidebarAvatars.innerHTML = state.data.members.map((name, index) => `<span class="avatar" style="background:${memberColors[index % memberColors.length]}">${escapeHtml(name[0])}</span>`).join("");
  el.familyCount.textContent = `${state.data.members.length} 位成员`;
  updateMonthFilter();
}

function updateMonthFilter() {
  const current = el.monthFilter.value;
  const months = [...new Set(state.data.expenses.map(x => x.date.slice(0, 7)))].sort().reverse();
  el.monthFilter.innerHTML = `<option value="">全部月份</option>` + months.map(month => `<option value="${month}">${monthText(month)}</option>`).join("");
  if (months.includes(current)) el.monthFilter.value = current;
}

function bindEvents() {
  document.querySelectorAll("[data-view]").forEach(button => button.addEventListener("click", () => switchView(button.dataset.view)));
  el.quickAddButton.addEventListener("click", () => openExpenseDialog());
  el.mobileAddButton.addEventListener("click", () => openExpenseDialog());
  el.viewAllButton.addEventListener("click", () => { el.monthFilter.value = state.selectedMonth; switchView("records"); renderRecords(); });
  el.prevMonth.addEventListener("click", () => changeMonth(-1));
  el.nextMonth.addEventListener("click", () => changeMonth(1));
  [el.searchInput, el.monthFilter, el.memberFilter, el.categoryFilter].forEach(control => control.addEventListener(control === el.searchInput ? "input" : "change", renderRecords));
  el.categoryPicker.addEventListener("click", event => {
    const option = event.target.closest("[data-category]");
    if (!option) return;
    state.selectedCategory = option.dataset.category;
    updateCategoryPicker();
    el.categoryError.textContent = "";
  });
  el.expenseForm.addEventListener("submit", saveExpense);
  el.closeDialog.addEventListener("click", closeExpenseDialog);
  el.cancelButton.addEventListener("click", closeExpenseDialog);
  el.deleteButton.addEventListener("click", deleteExpense);
  el.expenseDialog.addEventListener("click", event => { if (event.target === el.expenseDialog) closeExpenseDialog(); });
  el.amountInput.addEventListener("input", () => { el.amountInput.value = el.amountInput.value.replace(/[^\d.]/g, "").replace(/(\..*)\./g, "$1"); el.amountError.textContent = ""; });
  [el.recentRecords, el.allRecords].forEach(list => list.addEventListener("click", event => {
    const row = event.target.closest("[data-id]");
    if (row) openExpenseDialog(row.dataset.id);
  }));
}

function renderAll() {
  renderOverview();
  renderRecords();
  setGreeting();
}

function setGreeting() {
  const hour = new Date().getHours();
  el.greeting.textContent = hour < 11 ? "早上好" : hour < 18 ? "下午好" : "晚上好";
}

function switchView(view) {
  document.querySelectorAll(".view").forEach(node => node.classList.toggle("active", node.id === `${view}View`));
  document.querySelectorAll("[data-view]").forEach(button => button.classList.toggle("active", button.dataset.view === view));
  el.pageTitle.textContent = view === "overview" ? "家的每一笔，都值得被看见" : "清清楚楚，找到每一笔";
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function renderOverview() {
  const current = expensesForMonth(state.selectedMonth);
  const previousMonth = offsetMonth(state.selectedMonth, -1);
  const previous = expensesForMonth(previousMonth);
  const total = sumFen(current);
  const previousTotal = sumFen(previous);
  el.monthLabel.textContent = monthText(state.selectedMonth);
  el.monthTotal.textContent = moneyNumber(total);
  el.overviewHint.textContent = `${current.length} 笔支出 · 数据已保存在本机`;
  if (!previousTotal) {
    el.monthComparison.innerHTML = `<strong>${current.length} 笔</strong>这是这个月的家庭记录`;
  } else {
    const change = Math.round(Math.abs(total - previousTotal) / previousTotal * 100);
    const isDown = total <= previousTotal;
    el.monthComparison.innerHTML = `<strong>${isDown ? "↓" : "↑"} ${change}%</strong>比上月${isDown ? "少" : "多"}花 ${formatMoney(Math.abs(total - previousTotal))}`;
  }
  renderCategories(current, total);
  renderMembers(current, total);
  renderRecordList(el.recentRecords, [...current].sort(byNewest).slice(0, 5), false);
}

function renderCategories(expenses, total) {
  const totals = state.data.categories.map((name, index) => ({ name, value: sumFen(expenses.filter(x => x.category === name)), color: (categoryMeta[name] || {}).color || memberColors[index % memberColors.length] })).sort((a, b) => b.value - a.value);
  const active = totals.filter(x => x.value > 0);
  let cursor = 0;
  const segments = active.map(item => {
    const start = cursor;
    cursor += total ? item.value / total * 100 : 0;
    return `${item.color} ${start}% ${cursor}%`;
  });
  el.categoryDonut.style.background = segments.length ? `conic-gradient(${segments.join(",")})` : "#e8e8e2";
  el.topCategory.textContent = active[0]?.name || "暂无";
  el.categorySummary.textContent = active.length ? `共 ${active.length} 类支出` : "还没有支出";
  el.categoryLegend.innerHTML = (active.length ? active : totals.slice(0, 4)).map(item => `<div class="legend-row"><span class="legend-dot" style="background:${item.color}"></span><span>${escapeHtml(item.name)}<small>${total ? Math.round(item.value / total * 100) : 0}%</small></span><strong>${formatMoney(item.value)}</strong></div>`).join("");
}

function renderMembers(expenses, total) {
  const memberTotals = state.data.members.map((name, index) => ({ name, value: sumFen(expenses.filter(x => x.member === name)), color: memberColors[index % memberColors.length], index })).sort((a, b) => b.value - a.value);
  const max = Math.max(...memberTotals.map(x => x.value), 1);
  el.memberBars.innerHTML = memberTotals.map(item => `<div><div class="member-meta"><span class="member-name"><span class="avatar" style="background:${item.color}">${escapeHtml(item.name[0])}</span>${escapeHtml(item.name)}</span><span class="member-value"><strong>${formatMoney(item.value)}</strong><small>${total ? Math.round(item.value / total * 100) : 0}%</small></span></div><div class="bar-track"><div class="bar-fill" style="width:${item.value / max * 100}%;background:${item.color}"></div></div></div>`).join("");
}

function renderRecords() {
  const query = el.searchInput.value.trim().toLowerCase();
  const month = el.monthFilter.value;
  const member = el.memberFilter.value;
  const category = el.categoryFilter.value;
  const filtered = state.data.expenses.filter(item => {
    const haystack = `${item.note} ${item.category} ${item.member}`.toLowerCase();
    return (!query || haystack.includes(query)) && (!month || item.date.startsWith(month)) && (!member || item.member === member) && (!category || item.category === category);
  }).sort(byNewest);
  el.filteredTotal.textContent = formatMoney(sumFen(filtered));
  el.resultsMeta.textContent = `找到 ${filtered.length} 笔账单`;
  renderRecordList(el.allRecords, filtered, true);
}

function renderRecordList(container, expenses, grouped) {
  if (!expenses.length) {
    container.innerHTML = `<div class="empty-state"><span>⌁</span>这里还没有账单，记下第一笔吧。</div>`;
    return;
  }
  let lastMonth = "";
  container.innerHTML = expenses.map(item => {
    let divider = "";
    const month = item.date.slice(0, 7);
    if (grouped && month !== lastMonth) { divider = `<div class="date-divider"><span>${monthText(month)}</span><span>${expenses.filter(x => x.date.startsWith(month)).length} 笔</span></div>`; lastMonth = month; }
    const meta = categoryMeta[item.category] || { icon: item.category[0], color: "#789b8c", pale: "#e4efea" };
    return `${divider}<article class="record-row" data-id="${item.id}" tabindex="0"><div class="record-icon" style="background:${meta.pale};color:${meta.color}">${meta.icon}</div><div class="record-main"><strong>${escapeHtml(item.note || item.category)}</strong><small>${formatDate(item.date)} · ${escapeHtml(item.category)}</small></div><div class="record-member"><span>${escapeHtml(item.member)}</span><small>家庭成员</small></div><div class="record-amount">− ${formatMoney(item.amount_fen)}</div></article>`;
  }).join("");
}

function changeMonth(delta) {
  state.selectedMonth = offsetMonth(state.selectedMonth, delta);
  renderOverview();
}

function openExpenseDialog(id = null) {
  state.editingId = id;
  const item = id ? state.data.expenses.find(x => x.id === id) : null;
  state.selectedCategory = item?.category || state.data.categories[0];
  el.formEyebrow.textContent = item ? "修改账单" : "轻松记账";
  el.formTitle.textContent = item ? "这笔记得对吗？" : "记一笔支出";
  el.amountInput.value = item ? moneyNumber(item.amount_fen) : "";
  el.memberInput.value = item?.member || state.data.members[0];
  el.dateInput.value = item?.date || BUSINESS_DATE;
  el.noteInput.value = item?.note || "";
  el.amountError.textContent = "";
  el.categoryError.textContent = "";
  el.deleteButton.classList.toggle("hidden", !item);
  el.saveButton.textContent = item ? "保存修改" : "保存账单";
  updateCategoryPicker();
  el.expenseDialog.showModal();
  setTimeout(() => el.amountInput.focus(), 80);
}

function closeExpenseDialog() { el.expenseDialog.close(); state.editingId = null; }

function updateCategoryPicker() {
  el.categoryPicker.querySelectorAll("[data-category]").forEach(option => option.classList.toggle("selected", option.dataset.category === state.selectedCategory));
}

function saveExpense(event) {
  event.preventDefault();
  const amountFen = parseAmountToFen(el.amountInput.value);
  let valid = true;
  if (!amountFen || amountFen <= 0) { el.amountError.textContent = "请输入大于 0 的金额"; valid = false; }
  else if (amountFen > 999999999) { el.amountError.textContent = "金额太大了，请检查后再试"; valid = false; }
  if (!state.selectedCategory) { el.categoryError.textContent = "请选择一个分类"; valid = false; }
  if (!el.dateInput.value) { showToast("请选择账单日期"); valid = false; }
  if (!valid) return;
  const payload = { date: el.dateInput.value, member: el.memberInput.value, category: state.selectedCategory, amount_fen: amountFen, note: el.noteInput.value.trim() || state.selectedCategory };
  if (state.editingId) {
    const index = state.data.expenses.findIndex(x => x.id === state.editingId);
    if (index >= 0) state.data.expenses[index] = { ...state.data.expenses[index], ...payload };
  } else {
    state.data.expenses.push({ id: `E${Date.now().toString(36)}`, ...payload });
    state.selectedMonth = payload.date.slice(0, 7);
  }
  saveData();
  updateMonthFilter();
  renderAll();
  const message = state.editingId ? "账单已修改" : "已记下这笔支出";
  closeExpenseDialog();
  showToast(message);
}

function deleteExpense() {
  if (!state.editingId || !confirm("确定删除这笔账单吗？删除后无法恢复。")) return;
  state.data.expenses = state.data.expenses.filter(x => x.id !== state.editingId);
  saveData();
  updateMonthFilter();
  renderAll();
  closeExpenseDialog();
  showToast("账单已删除");
}

function expensesForMonth(month) { return state.data.expenses.filter(x => x.date.startsWith(month)); }
function newestMonth(expenses) { return expenses.map(x => x.date.slice(0, 7)).sort().at(-1); }
function sumFen(expenses) { return expenses.reduce((sum, x) => sum + Number(x.amount_fen || 0), 0); }
function byNewest(a, b) { return b.date.localeCompare(a.date) || b.id.localeCompare(a.id); }
function parseAmountToFen(value) {
  const normalized = String(value).trim();
  if (!/^\d+(\.\d{0,2})?$/.test(normalized)) return 0;
  const [yuan, decimal = ""] = normalized.split(".");
  return Number(yuan) * 100 + Number(decimal.padEnd(2, "0"));
}
function moneyNumber(fen) { return (Number(fen) / 100).toLocaleString("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
function formatMoney(fen) { return `¥${moneyNumber(fen)}`; }
function monthText(month) { const [year, value] = month.split("-"); return `${year}年${Number(value)}月`; }
function offsetMonth(month, delta) { const [year, value] = month.split("-").map(Number); const date = new Date(year, value - 1 + delta, 1); return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`; }
function formatDate(date) { const [, month, day] = date.split("-"); return `${Number(month)}月${Number(day)}日`; }
function escapeHtml(value) { return String(value).replace(/[&<>'"]/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" })[char]); }
let toastTimer;
function showToast(message) { clearTimeout(toastTimer); el.toast.textContent = message; el.toast.classList.add("show"); toastTimer = setTimeout(() => el.toast.classList.remove("show"), 2200); }
