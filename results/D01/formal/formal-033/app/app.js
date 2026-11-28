const STORAGE_KEY = "little-home-ledger-v1";

const CATEGORY_META = {
  "餐饮": { icon: "🍜", color: "#d77b4a", soft: "#f8e8de" },
  "日用": { icon: "🧻", color: "#c3a052", soft: "#f4edda" },
  "交通": { icon: "🚗", color: "#6283a0", soft: "#e4edf3" },
  "教育": { icon: "📚", color: "#6d8b73", soft: "#e4ede5" },
  "健康": { icon: "💊", color: "#b56770", soft: "#f4e5e7" },
  "居住": { icon: "🏠", color: "#7e6d9a", soft: "#eae6f1" }
};
const AVATAR_COLORS = ["#dfeadd", "#e8dfcf", "#dce8ed", "#eee0e3"];
const icons = {
  home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1Z"/></svg>',
  list: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/></svg>',
  calendar: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/></svg>',
  chevron: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="m7 10 5 5 5-5"/></svg>',
  search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg>',
  sparkle: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M12 3c.5 5 2 6.5 7 7-5 .5-6.5 2-7 7-.5-5-2-6.5-7-7 5-.5 6.5-2 7-7Z"/><path d="M19 16c.2 2 1 2.8 3 3-2 .2-2.8 1-3 3-.2-2-1-2.8-3-3 2-.2 2.8-1 3-3Z"/></svg>'
};

let state = { members: [], categories: [], expenses: [], businessDate: "" };
let selectedMonth = "";
let activeView = "overview";

const $ = (id) => document.getElementById(id);
const yuan = (fen, decimals = true) => new Intl.NumberFormat("zh-CN", { style: "currency", currency: "CNY", minimumFractionDigits: decimals ? 2 : 0, maximumFractionDigits: decimals ? 2 : 0 }).format(fen / 100).replace("CN¥", "¥");
const monthKey = (date) => date.slice(0, 7);
const escapeHtml = (str = "") => String(str).replace(/[&<>'"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" })[c]);

async function init() {
  document.querySelectorAll("[data-icon]").forEach(el => el.innerHTML = icons[el.dataset.icon] || "");
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved) {
    try { state = JSON.parse(saved); } catch { localStorage.removeItem(STORAGE_KEY); }
  }
  if (!state.expenses.length) {
    try {
      const response = await fetch("fixture.json");
      const data = await response.json();
      state = { members: data.members, categories: data.categories, expenses: data.expenses, businessDate: data.business_date };
      persist();
    } catch {
      showToast("初始账单加载失败，请通过本地服务器打开");
      return;
    }
  }
  selectedMonth = monthKey(state.businessDate || new Date().toISOString());
  setupStaticUI();
  bindEvents();
  render();
}

function persist() { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }

function setupStaticUI() {
  const hour = new Date().getHours();
  $("greeting").textContent = hour < 11 ? "早上好，今天也要好好生活" : hour < 18 ? "下午好，看看家里的开支" : "晚上好，来看看家里的账";
  $("memberInput").innerHTML = state.members.map(m => `<option value="${escapeHtml(m)}">${escapeHtml(m)}</option>`).join("");
  $("memberFilter").innerHTML += state.members.map(m => `<option value="${escapeHtml(m)}">${escapeHtml(m)}</option>`).join("");
  $("categoryFilter").innerHTML += state.categories.map(c => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join("");
  $("categoryChoices").innerHTML = state.categories.map(c => `<label class="category-choice"><input type="radio" name="category" value="${escapeHtml(c)}"><span><i>${CATEGORY_META[c]?.icon || "•"}</i>${escapeHtml(c)}</span></label>`).join("");
  $("sidebarAvatars").innerHTML = state.members.map((m, i) => `<span class="avatar" style="background:${AVATAR_COLORS[i % AVATAR_COLORS.length]}">${escapeHtml(m[0])}</span>`).join("");
  $("sidebarCount").textContent = `${state.members.length} 位成员`;
  $("dateInput").max = state.businessDate;
  updateMonthOptions();
}

function updateMonthOptions() {
  const months = [...new Set([...state.expenses.map(e => monthKey(e.date)), selectedMonth])].sort().reverse();
  $("monthPicker").innerHTML = months.map(m => `<option value="${m}" ${m === selectedMonth ? "selected" : ""}>${Number(m.slice(5))}月 · ${m.slice(0,4)}</option>`).join("");
}

function bindEvents() {
  document.querySelectorAll("[data-view]").forEach(btn => btn.addEventListener("click", () => switchView(btn.dataset.view)));
  $("viewAllBtn").addEventListener("click", () => switchView("records"));
  $("addExpenseBtn").addEventListener("click", () => openModal());
  $("mobileAddBtn").addEventListener("click", () => openModal());
  $("closeModalBtn").addEventListener("click", closeModal);
  $("expenseModal").addEventListener("click", e => { if (e.target === $("expenseModal")) closeModal(); });
  document.addEventListener("keydown", e => { if (e.key === "Escape" && !$("expenseModal").hidden) closeModal(); });
  $("monthPicker").addEventListener("change", e => { selectedMonth = e.target.value; render(); });
  [$("searchInput"), $("memberFilter"), $("categoryFilter")].forEach(el => el.addEventListener("input", renderRecords));
  $("expenseForm").addEventListener("submit", saveExpense);
  $("deleteBtn").addEventListener("click", deleteExpense);
  $("amountInput").addEventListener("input", e => {
    e.target.value = e.target.value.replace(/[^\d.]/g, "").replace(/(\..*)\./g, "$1");
    clearError("amount");
  });
  $("dateInput").addEventListener("input", () => clearError("date"));
  document.querySelectorAll('input[name="category"]').forEach(el => el.addEventListener("change", () => clearError("category")));
}

function switchView(view) {
  activeView = view;
  document.querySelectorAll(".view").forEach(el => el.classList.toggle("active", el.id === `${view}View`));
  document.querySelectorAll("[data-view]").forEach(el => el.classList.toggle("active", el.dataset.view === view));
  $("pageTitle").textContent = view === "overview" ? "这个月，家里花了多少？" : "每一笔，都清清楚楚";
  if (view === "records") renderRecords();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function render() {
  updateMonthOptions();
  renderOverview();
  renderRecords();
}

function monthExpenses() { return state.expenses.filter(e => monthKey(e.date) === selectedMonth); }
function sum(list) { return list.reduce((n, e) => n + e.amount_fen, 0); }

function renderOverview() {
  const expenses = monthExpenses();
  const total = sum(expenses);
  const previous = previousMonth(selectedMonth);
  const previousTotal = sum(state.expenses.filter(e => monthKey(e.date) === previous));
  $("monthTotal").textContent = yuan(total);
  const isCurrentBusinessMonth = selectedMonth === monthKey(state.businessDate);
  const businessDay = isCurrentBusinessMonth ? Number(state.businessDate.slice(8)) : new Date(Number(selectedMonth.slice(0,4)), Number(selectedMonth.slice(5)), 0).getDate();
  $("monthProgress").textContent = isCurrentBusinessMonth ? `已过 ${businessDay} 天` : "整月账单";
  if (previousTotal) {
    const diff = Math.round((total - previousTotal) / previousTotal * 100);
    $("totalMeta").innerHTML = `共 <strong>${expenses.length}</strong> 笔 · 较上月${diff === 0 ? "持平" : `${diff > 0 ? "多" : "少"} <strong>${Math.abs(diff)}%</strong>`}`;
  } else $("totalMeta").innerHTML = `共 <strong>${expenses.length}</strong> 笔支出`;
  renderSpark(expenses);
  renderInsight(expenses, total);
  renderCategories(expenses, total);
  renderMembers(expenses, total);
  renderRecordList($("recentList"), [...expenses].sort((a,b) => b.date.localeCompare(a.date)).slice(0, 5));
}

function previousMonth(m) {
  const d = new Date(Number(m.slice(0,4)), Number(m.slice(5)) - 2, 1);
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}`;
}

function renderSpark(expenses) {
  const days = new Date(Number(selectedMonth.slice(0,4)), Number(selectedMonth.slice(5)), 0).getDate();
  const daily = Array.from({length: days}, (_, i) => sum(expenses.filter(e => Number(e.date.slice(8)) === i + 1)));
  const max = Math.max(...daily, 1);
  $("sparkBars").innerHTML = daily.map(v => `<i style="height:${Math.max(5, v/max*46)}px"></i>`).join("");
}

function renderInsight(expenses, total) {
  if (!expenses.length) {
    $("insightTitle").textContent = "这个月还没有支出";
    $("insightText").textContent = "记下第一笔，月底就能轻松看懂钱花在哪里。";
    return;
  }
  const stats = state.categories.map(c => ({ name: c, value: sum(expenses.filter(e => e.category === c)) })).sort((a,b) => b.value-a.value);
  const top = stats[0];
  const largest = [...expenses].sort((a,b) => b.amount_fen-a.amount_fen)[0];
  $("insightTitle").textContent = `${top.name}是本月最大支出`;
  $("insightText").innerHTML = `占本月支出的 <strong>${Math.round(top.value / total * 100)}%</strong>。单笔最高是“${escapeHtml(largest.note || largest.category)}”${yuan(largest.amount_fen)}。`;
}

function renderCategories(expenses, total) {
  const stats = state.categories.map(c => ({ name: c, value: sum(expenses.filter(e => e.category === c)) })).filter(x => x.value > 0).sort((a,b) => b.value-a.value);
  $("categoryCount").textContent = `${stats.length} 个分类`;
  $("donutTotal").textContent = yuan(total, false);
  let cursor = 0;
  const gradients = stats.map(s => { const start = cursor; cursor += total ? s.value/total*100 : 0; return `${CATEGORY_META[s.name]?.color || "#999"} ${start}% ${cursor}%`; });
  $("categoryDonut").style.background = stats.length ? `conic-gradient(${gradients.join(",")})` : "#e8e7e1";
  $("categoryList").innerHTML = stats.length ? stats.map(s => `<div class="category-item"><i class="color-dot" style="background:${CATEGORY_META[s.name]?.color}"></i><span class="category-name">${s.name}</span><span class="category-value"><strong>${yuan(s.value)}</strong><small>${Math.round(s.value/total*100)}%</small></span></div>`).join("") : '<span class="muted">暂无分类数据</span>';
}

function renderMembers(expenses, total) {
  const stats = state.members.map((m,i) => ({ name:m, value:sum(expenses.filter(e => e.member === m)), count:expenses.filter(e=>e.member===m).length, color:AVATAR_COLORS[i%AVATAR_COLORS.length] })).sort((a,b)=>b.value-a.value);
  $("memberList").innerHTML = stats.map(s => `<div class="member-row"><span class="avatar" style="background:${s.color}">${escapeHtml(s.name[0])}</span><div><span class="member-name">${escapeHtml(s.name)}</span><div class="progress"><i style="width:${total ? s.value/total*100 : 0}%"></i></div></div><span class="member-sum">${yuan(s.value)}<small>${s.count} 笔</small></span></div>`).join("");
}

function renderRecords() {
  if (!state.expenses.length) return;
  const query = $("searchInput").value.trim().toLowerCase();
  const member = $("memberFilter").value;
  const category = $("categoryFilter").value;
  // 输入关键词时搜索所有历史月份，避免必须先猜中账单所在月份。
  const source = query ? state.expenses : state.expenses.filter(e => monthKey(e.date) === selectedMonth);
  const list = source
    .filter(e => !member || e.member === member)
    .filter(e => !category || e.category === category)
    .filter(e => !query || [e.note,e.member,e.category,e.date].some(v => String(v).toLowerCase().includes(query)))
    .sort((a,b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
  $("recordsSummary").innerHTML = `${query ? "所有月份搜索结果" : "当前月份"} <strong>${list.length}</strong> 笔，合计 <strong>${yuan(sum(list))}</strong>`;
  renderRecordList($("allRecordsList"), list);
  $("emptyState").hidden = list.length !== 0;
}

function renderRecordList(container, list) {
  if (!list.length) { container.innerHTML = '<div class="empty-state"><h3>这个月还没有账单</h3><p>点“记一笔”开始记录吧</p></div>'; return; }
  container.innerHTML = list.map(e => {
    const meta = CATEGORY_META[e.category] || {icon:"•",soft:"#eee"};
    return `<div class="record-row"><span class="category-icon" style="background:${meta.soft}">${meta.icon}</span><div class="record-main"><strong>${escapeHtml(e.note || e.category)}</strong><small>${escapeHtml(e.category)} · ${escapeHtml(e.member)}</small></div><span class="record-date">${formatDate(e.date)}</span><span class="record-amount">${yuan(e.amount_fen)}</span><button class="edit-record" data-id="${escapeHtml(e.id)}" aria-label="编辑${escapeHtml(e.note || e.category)}"></button></div>`;
  }).join("");
  container.querySelectorAll(".edit-record").forEach(btn => btn.addEventListener("click", () => openModal(btn.dataset.id)));
}

function formatDate(date) {
  const d = new Date(`${date}T00:00:00`);
  const weekdays = ["周日","周一","周二","周三","周四","周五","周六"];
  return `${Number(date.slice(5,7))}月${Number(date.slice(8))}日 · ${weekdays[d.getDay()]}`;
}

function openModal(id = "") {
  resetErrors();
  $("expenseForm").reset();
  $("expenseId").value = id;
  const expense = state.expenses.find(e => e.id === id);
  if (expense) {
    $("modalKicker").textContent = "账单有误，随时可以改";
    $("modalTitle").textContent = "修改这笔支出";
    $("amountInput").value = (expense.amount_fen / 100).toFixed(2);
    $("memberInput").value = expense.member;
    $("dateInput").value = expense.date;
    $("noteInput").value = expense.note;
    const radio = document.querySelector(`input[name="category"][value="${CSS.escape(expense.category)}"]`);
    if (radio) radio.checked = true;
    $("submitBtn").textContent = "保存修改";
    $("deleteBtn").hidden = false;
  } else {
    $("modalKicker").textContent = "随手记下每一笔";
    $("modalTitle").textContent = "记一笔支出";
    $("memberInput").value = state.members[0];
    $("dateInput").value = selectedMonth === monthKey(state.businessDate) ? state.businessDate : `${selectedMonth}-01`;
    $("submitBtn").textContent = "保存这笔支出";
    $("deleteBtn").hidden = true;
  }
  $("expenseModal").hidden = false;
  document.body.style.overflow = "hidden";
  setTimeout(() => $("amountInput").focus(), 100);
}

function closeModal() { $("expenseModal").hidden = true; document.body.style.overflow = ""; }

function saveExpense(event) {
  event.preventDefault();
  resetErrors();
  const amountText = $("amountInput").value.trim();
  const amount = Number(amountText);
  const category = document.querySelector('input[name="category"]:checked')?.value || "";
  const member = $("memberInput").value;
  const date = $("dateInput").value;
  let valid = true;
  if (!amountText || !Number.isFinite(amount) || amount <= 0 || !/^\d+(\.\d{1,2})?$/.test(amountText)) { setError("amount", "请输入大于 0、最多两位小数的金额"); valid = false; }
  if (amount > 9999999.99) { setError("amount", "单笔金额不能超过 9,999,999.99 元"); valid = false; }
  if (!category) { setError("category", "请选择一个支出分类"); valid = false; }
  if (!member || !state.members.includes(member)) { setError("member", "请选择家庭成员"); valid = false; }
  const parsedDate = /^\d{4}-\d{2}-\d{2}$/.test(date) ? new Date(`${date}T00:00:00`) : null;
  const normalizedDate = parsedDate && !Number.isNaN(parsedDate.getTime())
    ? `${parsedDate.getFullYear()}-${String(parsedDate.getMonth()+1).padStart(2,"0")}-${String(parsedDate.getDate()).padStart(2,"0")}` : "";
  if (!parsedDate || normalizedDate !== date) { setError("date", "请选择有效日期"); valid = false; }
  else if (state.businessDate && date > state.businessDate) { setError("date", "不能记录未来日期的支出"); valid = false; }
  if (!valid) return;
  const id = $("expenseId").value;
  const entry = { id: id || `E${Date.now()}`, date, member, category, amount_fen: Math.round(amount * 100), note: $("noteInput").value.trim() };
  if (id) state.expenses = state.expenses.map(e => e.id === id ? entry : e);
  else state.expenses.push(entry);
  selectedMonth = monthKey(date);
  persist();
  closeModal();
  render();
  showToast(id ? "账单已修改" : "记好啦，已加入本月账单");
}

function deleteExpense() {
  const id = $("expenseId").value;
  if (!id) return;
  if (!window.confirm("确定删除这笔账单吗？删除后无法恢复。")) return;
  state.expenses = state.expenses.filter(e => e.id !== id);
  persist();
  closeModal();
  render();
  showToast("账单已删除");
}

function setError(field, message) { $(`${field}Error`).textContent = message; }
function clearError(field) { $(`${field}Error`).textContent = ""; }
function resetErrors() { ["amount","category","member","date"].forEach(clearError); }
let toastTimer;
function showToast(message) {
  clearTimeout(toastTimer);
  $("toast").textContent = message;
  $("toast").classList.add("show");
  toastTimer = setTimeout(() => $("toast").classList.remove("show"), 2300);
}

init();
