(() => {
  "use strict";

  const STORAGE_KEY = "family-ledger-data-v1";
  const categoryMeta = {
    "餐饮": { icon: "🍜", color: "#e97b5d", soft: "#fbe9e2" },
    "日用": { icon: "🧺", color: "#e7b74b", soft: "#fbf1d5" },
    "交通": { icon: "🚗", color: "#6799a8", soft: "#e2eef0" },
    "教育": { icon: "📚", color: "#8e80ad", soft: "#ebe7f4" },
    "健康": { icon: "✚", color: "#d98a94", soft: "#f7e7ea" },
    "居住": { icon: "🏠", color: "#65a17f", soft: "#e2f0e8" }
  };
  const memberColors = ["#e97b5d", "#6799a8", "#8e80ad", "#65a17f"];
  let data = null;
  let currentMonth = "";
  let currentView = "overview";
  let lastFocusedElement = null;
  let toastTimer = null;

  const el = id => document.getElementById(id);
  const money = fen => new Intl.NumberFormat("zh-CN", { style: "currency", currency: "CNY", minimumFractionDigits: 2 }).format(fen / 100);
  const shortMoney = fen => fen >= 100000 ? `¥${(fen / 10000).toFixed(1)}千` : money(fen);
  const dateLabel = value => {
    const [, month, day] = value.split("-");
    return `${Number(month)}月${Number(day)}日`;
  };
  const monthLabel = value => {
    const [year, month] = value.split("-");
    return `${year}年${Number(month)}月`;
  };
  const escapeHtml = value => String(value).replace(/[&<>"]/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[char]));
  const monthOf = date => date.slice(0, 7);
  const sum = rows => rows.reduce((total, item) => total + item.amount_fen, 0);

  async function loadData() {
    el("loading-state").hidden = false;
    el("error-state").hidden = true;
    el("app-content").hidden = true;
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        try {
          const parsed = JSON.parse(saved);
          if (!isValidData(parsed)) throw new Error("Invalid saved data");
          data = parsed;
        } catch (storageError) {
          console.warn("Stored ledger data was invalid and has been replaced.", storageError);
          localStorage.removeItem(STORAGE_KEY);
        }
      }
      if (!data) {
        const response = await fetch("fixture.json", { cache: "no-store" });
        if (!response.ok) throw new Error("Fixture could not be loaded");
        data = await response.json();
        if (!isValidData(data)) throw new Error("Invalid fixture data");
        saveData();
      }
      currentMonth = monthOf(data.business_date);
      buildControls();
      renderAll();
      el("loading-state").hidden = true;
      el("app-content").hidden = false;
    } catch (error) {
      console.error(error);
      el("loading-state").hidden = true;
      el("error-state").hidden = false;
    }
  }

  function isValidData(value) {
    return value && Array.isArray(value.expenses) && Array.isArray(value.members) && Array.isArray(value.categories) && /^\d{4}-\d{2}-\d{2}$/.test(value.business_date || "");
  }

  function saveData() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  }

  function getMonths() {
    const values = new Set(data.expenses.map(item => monthOf(item.date)));
    values.add(monthOf(data.business_date));
    return [...values].sort().reverse();
  }

  function buildControls() {
    el("expense-member").innerHTML = data.members.map(name => `<option>${escapeHtml(name)}</option>`).join("");
    el("category-options").innerHTML = data.categories.map((name, index) => {
      const meta = categoryMeta[name] || { icon: "●" };
      return `<label class="choice"><input type="radio" name="category" value="${escapeHtml(name)}" ${index === 0 ? "checked" : ""}><span><i>${meta.icon}</i>${escapeHtml(name)}</span></label>`;
    }).join("");
    updateMonthControls();
    el("filter-member").innerHTML = `<option value="">全部成员</option>${data.members.map(name => `<option>${escapeHtml(name)}</option>`).join("")}`;
    el("filter-category").innerHTML = `<option value="">全部分类</option>${data.categories.map(name => `<option>${escapeHtml(name)}</option>`).join("")}`;
  }

  function updateMonthControls() {
    const months = getMonths();
    if (!months.includes(currentMonth)) months.push(currentMonth);
    months.sort().reverse();
    const options = months.map(value => `<option value="${value}">${monthLabel(value)}</option>`).join("");
    el("overview-month").innerHTML = options;
    el("overview-month").value = currentMonth;
    el("month-label").textContent = monthLabel(currentMonth);
    const existing = el("filter-month").value;
    el("filter-month").innerHTML = `<option value="">全部月份</option>${options}`;
    el("filter-month").value = months.includes(existing) ? existing : "";
  }

  function renderAll() {
    updateMonthControls();
    renderOverview();
    renderBills();
  }

  function renderOverview() {
    const rows = data.expenses.filter(item => monthOf(item.date) === currentMonth);
    const total = sum(rows);
    const previous = shiftMonth(currentMonth, -1);
    const previousTotal = sum(data.expenses.filter(item => monthOf(item.date) === previous));
    el("month-total").textContent = money(total);
    el("month-count").textContent = rows.length ? `${rows.length} 笔支出 · 平均每天 ${money(Math.round(total / daysElapsed(currentMonth)))}` : "这个月还没有记账";
    el("donut-total").textContent = shortMoney(total);
    const change = previousTotal ? Math.round((total - previousTotal) / previousTotal * 100) : null;
    el("month-change").textContent = change === null ? "暂无环比" : `${change >= 0 ? "↑" : "↓"} ${Math.abs(change)}% 较上月`;

    const categoryStats = data.categories.map(name => ({ name, total: sum(rows.filter(item => item.category === name)) })).filter(item => item.total > 0).sort((a, b) => b.total - a.total);
    renderInsight(categoryStats, total);
    renderCategories(categoryStats, total);
    renderMembers(rows, total);
    renderBillList(el("recent-list"), [...rows].sort(sortByDate).slice(0, 5), false);
  }

  function daysElapsed(month) {
    const [year, monthNumber] = month.split("-").map(Number);
    const business = new Date(`${data.business_date}T00:00:00`);
    if (month === monthOf(data.business_date)) return business.getDate();
    return new Date(year, monthNumber, 0).getDate();
  }

  function renderInsight(stats, total) {
    if (!stats.length) {
      el("top-insight").innerHTML = `<p class="empty-copy">记下第一笔后，这里会告诉你支出重点。</p>`;
      return;
    }
    const top = stats[0];
    const meta = categoryMeta[top.name] || { icon: "●", soft: "#eee" };
    const percent = total ? Math.round(top.total / total * 100) : 0;
    el("top-insight").innerHTML = `<span class="insight-symbol" style="background:${meta.soft}">${meta.icon}</span><div><strong>${escapeHtml(top.name)} · ${percent}%</strong><p>本月最高，共 ${money(top.total)}<br>一眼看见家的主要花销</p></div>`;
  }

  function renderCategories(stats, total) {
    if (!stats.length) {
      el("category-donut").style.background = "#e9e7e0";
      el("category-legend").innerHTML = `<p class="empty-copy">暂无分类数据</p>`;
      return;
    }
    let cursor = 0;
    const segments = stats.map(item => {
      const start = cursor;
      cursor += item.total / total * 100;
      const color = (categoryMeta[item.name] || {}).color || "#999";
      return `${color} ${start}% ${cursor}%`;
    });
    el("category-donut").style.background = `conic-gradient(${segments.join(",")})`;
    el("category-legend").innerHTML = stats.map(item => {
      const meta = categoryMeta[item.name] || { color: "#999" };
      return `<div class="legend-row"><span class="legend-dot" style="background:${meta.color}"></span><span>${escapeHtml(item.name)} · ${Math.round(item.total / total * 100)}%</span><strong>${money(item.total)}</strong></div>`;
    }).join("");
  }

  function renderMembers(rows, total) {
    const stats = data.members.map((name, index) => ({ name, index, total: sum(rows.filter(item => item.member === name)) })).sort((a, b) => b.total - a.total);
    const max = Math.max(...stats.map(item => item.total), 1);
    el("member-list").innerHTML = stats.map(item => {
      const color = memberColors[item.index % memberColors.length];
      return `<div class="member-row"><div class="member-row-head"><span class="member-name"><i class="avatar" style="background:${color}22;color:${color}">${escapeHtml(item.name.slice(-1))}</i>${escapeHtml(item.name)}</span><strong>${money(item.total)} · ${total ? Math.round(item.total / total * 100) : 0}%</strong></div><div class="member-bar"><span style="width:${item.total / max * 100}%;background:${color}"></span></div></div>`;
    }).join("");
  }

  function renderBills() {
    const query = el("bill-search").value.trim().toLowerCase();
    const month = el("filter-month").value;
    const member = el("filter-member").value;
    const category = el("filter-category").value;
    const rows = data.expenses.filter(item => {
      const haystack = `${item.note} ${item.member} ${item.category}`.toLowerCase();
      return (!query || haystack.includes(query)) && (!month || monthOf(item.date) === month) && (!member || item.member === member) && (!category || item.category === category);
    }).sort(sortByDate);
    const conditions = [month && monthLabel(month), member, category, query && `“${query}”`].filter(Boolean);
    el("result-description").textContent = `${conditions.length ? conditions.join(" · ") : "全部账单"}，共 ${rows.length} 笔`;
    el("result-total").textContent = money(sum(rows));
    renderBillList(el("all-bills-list"), rows, true);
  }

  function sortByDate(a, b) {
    return b.date.localeCompare(a.date) || b.id.localeCompare(a.id);
  }

  function renderBillList(container, rows, showFull) {
    if (!rows.length) {
      container.innerHTML = `<div class="empty-list"><b>☁</b>这里还没有符合条件的账单</div>`;
      return;
    }
    container.innerHTML = rows.map(item => {
      const meta = categoryMeta[item.category] || { icon: "●", soft: "#eee" };
      const note = item.note || item.category;
      return `<button class="bill-row" type="button" data-expense-id="${escapeHtml(item.id)}" aria-label="编辑 ${escapeHtml(note)} ${money(item.amount_fen)}"><span class="category-icon" style="background:${meta.soft}">${meta.icon}</span><span class="bill-main"><strong>${escapeHtml(note)}</strong><small>${escapeHtml(item.category)}${showFull ? "" : ` · ${dateLabel(item.date)}`}</small></span>${showFull ? `<span class="bill-date">${dateLabel(item.date)}</span>` : ""}<span class="bill-member">${escapeHtml(item.member)}</span><span class="bill-amount">${money(item.amount_fen)}</span></button>`;
    }).join("");
  }

  function switchView(view) {
    currentView = view;
    el("overview-view").hidden = view !== "overview";
    el("bills-view").hidden = view !== "bills";
    el("page-title").textContent = view === "overview" ? "本月总览" : "全部账单";
    el("page-eyebrow").textContent = view === "overview" ? "家庭账本" : "查找与修改";
    document.querySelectorAll("[data-view]").forEach(button => button.classList.toggle("active", button.dataset.view === view));
    if (view === "bills") renderBills();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function shiftMonth(value, delta) {
    const [year, month] = value.split("-").map(Number);
    const date = new Date(year, month - 1 + delta, 1);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
  }

  function openModal(item = null) {
    lastFocusedElement = document.activeElement;
    clearErrors();
    el("entry-form").reset();
    el("expense-id").value = item ? item.id : "";
    el("modal-kicker").textContent = item ? "修改账单" : "快速记账";
    el("modal-title").textContent = item ? "编辑这笔支出" : "记一笔支出";
    el("delete-expense").hidden = !item;
    if (item) {
      el("expense-amount").value = (item.amount_fen / 100).toFixed(2);
      el("expense-member").value = item.member;
      el("expense-date").value = item.date;
      el("expense-note").value = item.note;
      const category = document.querySelector(`input[name="category"][value="${CSS.escape(item.category)}"]`);
      if (category) category.checked = true;
    } else {
      el("expense-member").value = data.members[0];
      el("expense-date").value = data.business_date;
      document.querySelector("input[name='category']").checked = true;
    }
    el("entry-modal").hidden = false;
    document.body.style.overflow = "hidden";
    setTimeout(() => el("expense-amount").focus(), 30);
  }

  function closeModal() {
    el("entry-modal").hidden = true;
    document.body.style.overflow = "";
    if (lastFocusedElement) lastFocusedElement.focus();
  }

  function clearErrors() {
    el("amount-error").textContent = "";
    el("category-error").textContent = "";
    el("form-error").textContent = "";
  }

  function validateForm() {
    clearErrors();
    const raw = el("expense-amount").value.trim();
    let valid = true;
    if (!/^\d+(\.\d{1,2})?$/.test(raw) || Number(raw) <= 0) {
      el("amount-error").textContent = "请输入大于 0 的金额，最多保留两位小数";
      valid = false;
    } else if (Number(raw) > 9999999.99) {
      el("amount-error").textContent = "单笔金额不能超过 9,999,999.99 元";
      valid = false;
    }
    if (!document.querySelector("input[name='category']:checked")) {
      el("category-error").textContent = "请选择一个支出分类";
      valid = false;
    }
    if (!el("expense-date").value) {
      el("form-error").textContent = "请选择支出日期";
      valid = false;
    }
    return valid;
  }

  function submitExpense(event) {
    event.preventDefault();
    if (!validateForm()) return;
    const id = el("expense-id").value;
    const expense = {
      id: id || `E${Date.now()}`,
      date: el("expense-date").value,
      member: el("expense-member").value,
      category: document.querySelector("input[name='category']:checked").value,
      amount_fen: Math.round(Number(el("expense-amount").value) * 100),
      note: el("expense-note").value.trim()
    };
    if (id) {
      const index = data.expenses.findIndex(item => item.id === id);
      if (index < 0) {
        el("form-error").textContent = "没有找到这笔账单，请关闭后重试";
        return;
      }
      data.expenses[index] = expense;
    } else {
      data.expenses.push(expense);
      currentMonth = monthOf(expense.date);
    }
    saveData();
    renderAll();
    closeModal();
    showToast(id ? "账单已修改" : "已记下一笔支出");
  }

  function deleteExpense() {
    const id = el("expense-id").value;
    const item = data.expenses.find(row => row.id === id);
    if (!item) return;
    if (!window.confirm(`确定删除“${item.note || item.category}”这笔账单吗？`)) return;
    data.expenses = data.expenses.filter(row => row.id !== id);
    saveData();
    renderAll();
    closeModal();
    showToast("账单已删除");
  }

  function showToast(message) {
    const toast = el("toast");
    toast.textContent = message;
    toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove("show"), 2200);
  }

  function onBillClick(event) {
    const button = event.target.closest("[data-expense-id]");
    if (!button) return;
    const item = data.expenses.find(row => row.id === button.dataset.expenseId);
    if (item) openModal(item);
  }

  document.querySelectorAll("[data-view]").forEach(button => button.addEventListener("click", () => switchView(button.dataset.view)));
  el("open-add").addEventListener("click", () => openModal());
  el("mobile-add").addEventListener("click", () => openModal());
  el("close-modal").addEventListener("click", closeModal);
  el("cancel-modal").addEventListener("click", closeModal);
  el("entry-form").addEventListener("submit", submitExpense);
  el("delete-expense").addEventListener("click", deleteExpense);
  el("recent-list").addEventListener("click", onBillClick);
  el("all-bills-list").addEventListener("click", onBillClick);
  el("view-all").addEventListener("click", () => switchView("bills"));
  el("retry-load").addEventListener("click", loadData);
  el("previous-month").addEventListener("click", () => { currentMonth = shiftMonth(currentMonth, -1); renderOverview(); updateMonthControls(); });
  el("next-month").addEventListener("click", () => { currentMonth = shiftMonth(currentMonth, 1); renderOverview(); updateMonthControls(); });
  el("month-label").addEventListener("click", () => el("overview-month").showPicker ? el("overview-month").showPicker() : el("overview-month").focus());
  el("overview-month").addEventListener("change", event => { currentMonth = event.target.value; renderOverview(); });
  ["filter-month", "filter-member", "filter-category"].forEach(id => el(id).addEventListener("change", renderBills));
  el("bill-search").addEventListener("input", renderBills);
  el("entry-modal").addEventListener("click", event => { if (event.target === el("entry-modal")) closeModal(); });
  document.addEventListener("keydown", event => { if (event.key === "Escape" && !el("entry-modal").hidden) closeModal(); });

  loadData();
})();
