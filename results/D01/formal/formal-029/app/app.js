/* 家庭记账本 —— 核心逻辑与界面渲染 */
const Ledger = (function () {
  'use strict';

  /* ================= 数据 ================= */
  const STORE_KEY = 'family-ledger-v1';
  const BUSINESS_DATE = '2026-11-28';
  const MEMBERS = ['林岚', '陈宇', '小禾'];
  const CATEGORIES = ['餐饮', '日用', '交通', '教育', '健康', '居住'];
  const CAT_META = {
    '餐饮': { icon: '🍜', color: '#FF9A62', soft: '#FFF1E8' },
    '日用': { icon: '🧻', color: '#57A9F5', soft: '#EAF4FF' },
    '交通': { icon: '🚇', color: '#3EC9A0', soft: '#E7F8F1' },
    '教育': { icon: '📚', color: '#9C7CF5', soft: '#F2EDFF' },
    '健康': { icon: '💊', color: '#F76D85', soft: '#FFECF0' },
    '居住': { icon: '🏠', color: '#F0B441', soft: '#FFF6E3' }
  };
  const MEMBER_COLOR = { '林岚': '#57A9F5', '陈宇': '#3EC9A0', '小禾': '#F76D85' };
  const SEED = [
    { id: 'E001', date: '2026-10-02', member: '林岚', category: '餐饮', fen: 3250, note: '早餐' },
    { id: 'E002', date: '2026-10-04', member: '陈宇', category: '日用', fen: 8620, note: '家庭日用品' },
    { id: 'E003', date: '2026-10-05', member: '小禾', category: '交通', fen: 1200, note: '公交充值' },
    { id: 'E004', date: '2026-10-08', member: '小禾', category: '教育', fen: 18900, note: '绘画课程' },
    { id: 'E005', date: '2026-10-11', member: '林岚', category: '健康', fen: 6850, note: '门诊' },
    { id: 'E006', date: '2026-10-12', member: '陈宇', category: '居住', fen: 21680, note: '水电费' },
    { id: 'E007', date: '2026-10-15', member: '陈宇', category: '餐饮', fen: 14650, note: '周末聚餐' },
    { id: 'E008', date: '2026-10-18', member: '林岚', category: '日用', fen: 4399, note: '清洁用品' },
    { id: 'E009', date: '2026-10-21', member: '陈宇', category: '交通', fen: 5600, note: '加油' },
    { id: 'E010', date: '2026-10-24', member: '小禾', category: '教育', fen: 3580, note: '练习册' },
    { id: 'E011', date: '2026-10-26', member: '林岚', category: '餐饮', fen: 9735, note: '蔬菜采购' },
    { id: 'E012', date: '2026-10-30', member: '陈宇', category: '居住', fen: 12000, note: '网络费' },
    { id: 'E013', date: '2026-11-01', member: '林岚', category: '日用', fen: 5680, note: '纸巾补货' },
    { id: 'E014', date: '2026-11-03', member: '陈宇', category: '餐饮', fen: 4835, note: '周二晚餐' },
    { id: 'E015', date: '2026-11-04', member: '小禾', category: '交通', fen: 1800, note: '交通卡' },
    { id: 'E016', date: '2026-11-06', member: '林岚', category: '健康', fen: 9750, note: '配药' },
    { id: 'E017', date: '2026-11-07', member: '小禾', category: '教育', fen: 26800, note: '游泳课' },
    { id: 'E018', date: '2026-11-10', member: '陈宇', category: '居住', fen: 23860, note: '水电费' },
    { id: 'E019', date: '2026-11-12', member: '林岚', category: '餐饮', fen: 12345, note: '家庭买菜' },
    { id: 'E020', date: '2026-11-15', member: '陈宇', category: '交通', fen: 8800, note: '加油' },
    { id: 'E021', date: '2026-11-18', member: '小禾', category: '教育', fen: 6580, note: '故事书' },
    { id: 'E022', date: '2026-11-20', member: '林岚', category: '日用', fen: 7450, note: '厨具' },
    { id: 'E023', date: '2026-11-23', member: '陈宇', category: '餐饮', fen: 17590, note: '家庭聚餐' },
    { id: 'E024', date: '2026-11-26', member: '林岚', category: '居住', fen: 9900, note: '物业维修' }
  ];

  const state = {
    expenses: [],
    view: 'overview',
    overviewMonth: BUSINESS_DATE.slice(0, 7),
    billsMonth: BUSINESS_DATE.slice(0, 7),
    fMember: '全部',
    fCategory: '全部',
    query: ''
  };

  /* ================= 工具 ================= */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function fmtMoney(fen) {
    const neg = fen < 0;
    const y = Math.floor(Math.abs(fen) / 100);
    const c = String(Math.abs(fen) % 100).padStart(2, '0');
    return (neg ? '-' : '') + '¥' + y.toLocaleString('zh-CN') + '.' + c;
  }
  function fmtYuanForInput(fen) {
    return (fen / 100).toFixed(2);
  }
  /* 元字符串 -> 分整数；非法返回 null */
  function parseAmount(str) {
    const s = String(str || '').trim();
    if (!/^\d{1,8}(\.\d{1,2})?$/.test(s)) return null;
    const fen = Math.round(parseFloat(s) * 100);
    if (!Number.isFinite(fen) || fen <= 0) return null;
    return fen;
  }
  const WEEK = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  function weekdayOf(date) {
    const [y, m, d] = date.split('-').map(Number);
    return WEEK[new Date(y, m - 1, d).getDay()];
  }
  function fmtMonthLabel(mk) {
    const [y, m] = mk.split('-');
    return y + '年' + Number(m) + '月';
  }
  function shiftMonth(mk, delta) {
    const [y, m] = mk.split('-').map(Number);
    const t = new Date(y, m - 1 + delta, 1);
    return t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0');
  }
  function sortDesc(list) {
    return list.slice().sort((a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : (a.id < b.id ? 1 : -1));
  }
  function nextId() {
    let max = 0;
    state.expenses.forEach(e => {
      const m = /^E(\d+)$/.exec(e.id);
      if (m) max = Math.max(max, Number(m[1]));
    });
    return 'E' + String(max + 1).padStart(3, '0');
  }

  /* ================= 存取 ================= */
  function load() {
    try {
      if (typeof localStorage !== 'undefined') {
        const raw = localStorage.getItem(STORE_KEY);
        if (raw) {
          const d = JSON.parse(raw);
          if (d && Array.isArray(d.expenses) && d.expenses.length >= 0 && d.expenses.every(valid)) {
            state.expenses = d.expenses;
            return;
          }
        }
      }
    } catch (e) { /* 损坏则重新播种 */ }
    state.expenses = SEED.map(e => ({ ...e }));
    save();
  }
  function valid(e) {
    return e && typeof e.id === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(e.date) &&
      Number.isInteger(e.fen) && e.fen > 0;
  }
  function save() {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(STORE_KEY, JSON.stringify({ v: 1, expenses: state.expenses }));
      }
    } catch (e) { /* 存储满等情况下仍保留内存数据 */ }
  }

  /* ================= 增删改 ================= */
  function addExpense({ date, member, category, fen, note }) {
    const item = { id: nextId(), date, member, category, fen, note: (note || '').trim().slice(0, 30) };
    state.expenses.push(item);
    save();
    return item;
  }
  function updateExpense(id, patch) {
    const e = state.expenses.find(x => x.id === id);
    if (!e) return null;
    Object.assign(e, patch);
    e.note = (e.note || '').trim().slice(0, 30);
    save();
    return e;
  }
  function deleteExpense(id) {
    state.expenses = state.expenses.filter(x => x.id !== id);
    save();
  }

  /* ================= 统计 ================= */
  function monthStats(mk) {
    const list = sortDesc(state.expenses.filter(e => e.date.slice(0, 7) === mk));
    const total = list.reduce((s, e) => s + e.fen, 0);
    const byCat = {}, byMem = {}, memCnt = {};
    list.forEach(e => {
      byCat[e.category] = (byCat[e.category] || 0) + e.fen;
      byMem[e.member] = (byMem[e.member] || 0) + e.fen;
      memCnt[e.member] = (memCnt[e.member] || 0) + 1;
    });
    return {
      month: mk, total, count: list.length, list,
      byCategory: Object.keys(byCat).map(name => ({
        name, fen: byCat[name], color: (CAT_META[name] || { color: '#999' }).color, icon: (CAT_META[name] || {}).icon
      })).sort((a, b) => b.fen - a.fen),
      byMember: Object.keys(byMem).map(name => ({
        name, fen: byMem[name], cnt: memCnt[name]
      })).sort((a, b) => b.fen - a.fen)
    };
  }

  /* ================= 图表 ================= */
  function donutSvg(parts, total) {
    const R = 52, C = 2 * Math.PI * R;
    let segs = '';
    if (total > 0) {
      let off = 0;
      segs = parts.map(p => {
        const len = p.fen / total * C;
        const s = '<circle r="' + R + '" cx="70" cy="70" fill="none" stroke="' + p.color + '" stroke-width="19"' +
          ' stroke-dasharray="' + len.toFixed(2) + ' ' + (C - len).toFixed(2) + '"' +
          ' stroke-dashoffset="' + (-off).toFixed(2) + '" transform="rotate(-90 70 70)"></circle>';
        off += len;
        return s;
      }).join('');
    } else {
      segs = '<circle r="' + R + '" cx="70" cy="70" fill="none" stroke="#EFEAE1" stroke-width="19"></circle>';
    }
    return '<svg viewBox="0 0 140 140" width="100%" height="100%">' + segs + '</svg>';
  }

  /* ================= 总览 ================= */
  function renderOverview() {
    const el = document.getElementById('view-overview');
    const mk = state.overviewMonth;
    const st = monthStats(mk);
    let html = monthSwitchHtml('overview', mk);

    html += '<div class="total-card">' +
      '<div class="total-label">' + esc(fmtMonthLabel(mk)) + '支出</div>' +
      '<div class="total-amount">' + fmtMoney(st.total) + '</div>' +
      '<div class="total-meta">共 ' + st.count + ' 笔 · ' + st.byCategory.length + ' 个类别 · ' + st.byMember.length + ' 位成员参与</div>' +
      '</div>';

    if (st.count === 0) {
      html += '<div class="card empty"><span class="big">🌱</span>这个月还没有账单<br>点击下方“记一笔”开始记录</div>';
    } else {
      /* 类别环形图 */
      const maxCat = st.byCategory[0].fen;
      html += '<div class="card"><div class="sec-title">钱花在哪里</div><div class="donut-wrap">' +
        '<div class="donut">' + donutSvg(st.byCategory, st.total) +
        '<div class="donut-center"><b>' + fmtMoney(st.total) + '</b><span>本月合计</span></div></div>' +
        '<div class="legend">' + st.byCategory.map(c => {
          const pct = Math.round(c.fen / st.total * 100);
          return '<div class="legend-row"><span class="legend-dot" style="background:' + c.color + '"></span>' +
            '<span class="legend-name">' + esc(c.name) + '</span>' +
            '<span class="legend-bar"><i style="width:' + Math.max(4, Math.round(c.fen / maxCat * 100)) + '%;background:' + c.color + '"></i></span>' +
            '<span class="legend-val">' + fmtMoney(c.fen) + '</span><span class="legend-pct">' + pct + '%</span></div>';
        }).join('') + '</div></div></div>';

      /* 成员对比 */
      const maxMem = st.byMember[0].fen;
      html += '<div class="card"><div class="sec-title">谁花得多</div>' +
        st.byMember.map(m => {
          const pct = Math.round(m.fen / st.total * 100);
          const color = MEMBER_COLOR[m.name] || '#8A8178';
          return '<div class="member-row">' +
            '<span class="avatar" style="background:' + color + '">' + esc(m.name[0]) + '</span>' +
            '<div class="member-info"><div class="member-top"><b>' + esc(m.name) + '</b><span>' + fmtMoney(m.fen) + '</span></div>' +
            '<div class="member-bar"><i style="width:' + Math.max(4, Math.round(m.fen / maxMem * 100)) + '%;background:' + color + '"></i></div></div>' +
            '<span class="member-cnt">' + m.cnt + ' 笔 · ' + pct + '%</span></div>';
        }).join('') + '</div>';

      /* 最近五笔 */
      html += '<div class="card"><div class="sec-title">最近记录<span class="link" data-goto="bills">查看全部 ›</span></div><div class="mini-list">' +
        st.list.slice(0, 5).map(billItemHtml).join('') + '</div></div>';
    }
    el.innerHTML = html;
  }

  function monthSwitchHtml(kind, mk) {
    return '<div class="month-switch">' +
      '<button class="ms-arrow" data-ms="' + kind + '" data-d="-1">‹</button>' +
      '<span class="month-label">' + esc(fmtMonthLabel(mk)) + '</span>' +
      '<button class="ms-arrow" data-ms="' + kind + '" data-d="1"' + (mk >= curMonth() ? ' disabled style="opacity:.3"' : '') + '>›</button>' +
      '</div>';
  }
  function curMonth() { return today().slice(0, 7); }
  function today() { return BUSINESS_DATE; }

  /* ================= 账单 ================= */
  function filteredBills() {
    let list = state.expenses;
    if (state.billsMonth) list = list.filter(e => e.date.slice(0, 7) === state.billsMonth);
    if (state.fMember !== '全部') list = list.filter(e => e.member === state.fMember);
    if (state.fCategory !== '全部') list = list.filter(e => e.category === state.fCategory);
    const q = state.query.trim().toLowerCase();
    if (q) {
      list = list.filter(e =>
        (e.note || '').toLowerCase().includes(q) ||
        e.member.toLowerCase().includes(q) ||
        e.category.toLowerCase().includes(q) ||
        e.date.includes(q) ||
        fmtYuanForInput(e.fen).includes(q)
      );
    }
    return sortDesc(list);
  }

  function renderBills() {
    const el = document.getElementById('view-bills');
    const mk = state.billsMonth;
    let html = '';
    html += '<div class="bills-head"><div class="month-switch" style="margin:0">' +
      '<button class="ms-arrow" data-ms="bills" data-d="-1">‹</button>' +
      '<span class="month-label">' + (mk ? esc(fmtMonthLabel(mk)) : '全部月份') + '</span>' +
      '<button class="ms-arrow" data-ms="bills" data-d="1"' + (!mk || mk >= curMonth() ? ' disabled style="opacity:.3"' : '') + '>›</button>' +
      '</div><button class="fchip' + (!mk ? ' sel' : '') + '" id="bills-all-months">全部</button></div>';
    html += '<div class="search-box"><span>🔍</span><input id="bills-search" type="search" placeholder="搜索备注、成员、类别、日期或金额" value="' + esc(state.query) + '"></div>';
    html += '<div class="filter-row" data-fk="member">' + ['全部'].concat(MEMBERS).map(m =>
      '<button class="fchip' + (state.fMember === m ? ' sel' : '') + '" data-fv="' + esc(m) + '">' + esc(m) + '</button>').join('') + '</div>';
    html += '<div class="filter-row" data-fk="category">' + ['全部'].concat(CATEGORIES).map(c =>
      '<button class="fchip' + (state.fCategory === c ? ' sel' : '') + '" data-fv="' + esc(c) + '">' +
      (c === '全部' ? '全部类别' : (CAT_META[c].icon + ' ' + c)) + '</button>').join('') + '</div>';
    html += '<div id="bills-list"></div>';
    el.innerHTML = html;
    renderBillsList();
  }

  function renderBillsList() {
    const box = document.getElementById('bills-list');
    if (!box) return;
    const list = filteredBills();
    const total = list.reduce((s, e) => s + e.fen, 0);
    if (!list.length) {
      box.innerHTML = '<div class="card empty"><span class="big">🔍</span>没有找到符合条件的账单</div>';
      return;
    }
    /* 按日分组 */
    const days = [];
    const map = {};
    list.forEach(e => {
      if (!map[e.date]) { map[e.date] = { date: e.date, items: [], sum: 0 }; days.push(map[e.date]); }
      map[e.date].items.push(e);
      map[e.date].sum += e.fen;
    });
    box.innerHTML = '<p class="bills-summary">' + (state.query || state.fMember !== '全部' || state.fCategory !== '全部' ? '筛选出 ' : '') +
      '共 ' + list.length + ' 笔，合计 <b style="color:var(--accent)">' + fmtMoney(total) + '</b> · 点击账单可修改或删除</p>' +
      days.map(d =>
        '<div class="day-group"><div class="day-head"><b>' + Number(d.date.slice(8, 10)) + '日 · ' + weekdayOf(d.date) + '</b><span>' + fmtMoney(d.sum) + '</span></div>' +
        d.items.map(billItemHtml).join('') + '</div>'
      ).join('');
  }

  function billItemHtml(e) {
    const meta = CAT_META[e.category] || { icon: '💸', color: '#999', soft: '#f2f2f2' };
    return '<div class="bill-item" data-id="' + esc(e.id) + '">' +
      '<span class="bill-ico" style="background:' + meta.soft + '">' + meta.icon + '</span>' +
      '<div class="bill-main"><div class="bill-title">' + esc(e.note || e.category) + '</div>' +
      '<div class="bill-sub">' + esc(e.member) + ' · ' + esc(e.category) + (state.view === 'overview' ? ' · ' + Number(e.date.slice(5, 7)) + '月' + Number(e.date.slice(8, 10)) + '日' : '') + '</div></div>' +
      '<span class="bill-amt">' + fmtMoney(e.fen) + '</span></div>';
  }

  /* ================= 记一笔表单 ================= */
  const addSel = { category: '餐饮', member: MEMBERS[0] };
  function buildAddForm() {
    const cg = document.getElementById('add-category-chips');
    cg.innerHTML = CATEGORIES.map(c =>
      '<button class="chip' + (c === addSel.category ? ' sel' : '') + '" data-c="' + c + '"><span class="cico">' + CAT_META[c].icon + '</span>' + c + '</button>').join('');
    const mg = document.getElementById('add-member-chips');
    mg.innerHTML = MEMBERS.map(m =>
      '<button class="chip' + (m === addSel.member ? ' sel' : '') + '" data-m="' + m + '"><span class="cico" style="width:22px;height:22px;border-radius:50%;background:' + MEMBER_COLOR[m] + ';color:#fff;font-size:12px;display:inline-flex;align-items:center;justify-content:center">' + m[0] + '</span>' + m + '</button>').join('');
    document.getElementById('add-date').value = today();
    cg.addEventListener('click', ev => {
      const b = ev.target.closest('.chip'); if (!b) return;
      addSel.category = b.dataset.c;
      cg.querySelectorAll('.chip').forEach(x => x.classList.toggle('sel', x === b));
    });
    mg.addEventListener('click', ev => {
      const b = ev.target.closest('.chip'); if (!b) return;
      addSel.member = b.dataset.m;
      mg.querySelectorAll('.chip').forEach(x => x.classList.toggle('sel', x === b));
    });
    const amt = document.getElementById('add-amount');
    const err = document.getElementById('add-amount-error');
    amt.addEventListener('input', () => {
      let v = amt.value.replace(/[^\d.]/g, '');
      const i = v.indexOf('.');
      if (i >= 0) v = v.slice(0, i + 1) + v.slice(i + 1).replace(/\./g, '').slice(0, 2);
      if (v !== amt.value) amt.value = v;
      amt.classList.remove('err'); err.textContent = '';
    });
    document.getElementById('add-save').addEventListener('click', () => {
      const fen = parseAmount(amt.value);
      if (fen === null) {
        amt.classList.add('err');
        err.textContent = amt.value.trim() ? '金额格式不对，最多两位小数，且需大于 0' : '请先输入金额';
        amt.focus();
        return;
      }
      const date = document.getElementById('add-date').value || today();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) { toast('请选择日期', true); return; }
      addExpense({ date, member: addSel.member, category: addSel.category, fen, note: document.getElementById('add-note').value });
      amt.value = ''; document.getElementById('add-note').value = '';
      toast('✅ 已记一笔 ' + fmtMoney(fen));
      refreshAll();
    });
  }

  /* ================= 编辑 / 删除弹窗 ================= */
  let pendingDelete = null;
  function openEditModal(id) {
    const e = state.expenses.find(x => x.id === id);
    if (!e) return;
    pendingDelete = null;
    const root = document.getElementById('modal-root');
    root.hidden = false;
    root.innerHTML = '<div class="modal" role="dialog" aria-label="修改账单">' +
      '<h3>修改账单 <button class="x" data-act="close">✕</button></h3>' +
      '<p class="field-label">金额（元）</p>' +
      '<div class="amount-edit-row"><span>¥</span><input id="ed-amount" type="text" inputmode="decimal" value="' + fmtYuanForInput(e.fen) + '"></div>' +
      '<p class="field-error" id="ed-error"></p>' +
      '<p class="field-label">类别</p>' +
      '<select id="ed-category" class="text-input">' + CATEGORIES.map(c => '<option' + (c === e.category ? ' selected' : '') + '>' + c + '</option>').join('') + '</select>' +
      '<p class="field-label">家庭成员</p>' +
      '<select id="ed-member" class="text-input">' + MEMBERS.map(m => '<option' + (m === e.member ? ' selected' : '') + '>' + m + '</option>').join('') + '</select>' +
      '<p class="field-label">日期</p>' +
      '<input id="ed-date" type="date" class="text-input" value="' + e.date + '">' +
      '<p class="field-label">备注</p>' +
      '<input id="ed-note" type="text" class="text-input" maxlength="30" value="' + esc(e.note) + '">' +
      '<button class="btn-primary" style="margin-top:16px" data-act="save">保存修改</button>' +
      '<button class="btn-danger" data-act="del">删除这笔账单</button>' +
      '</div>';

    function close() { root.hidden = true; root.innerHTML = ''; pendingDelete = null; }
    root.addEventListener('click', function onBg(ev) { if (ev.target === root) { close(); root.removeEventListener('click', onBg); } });

    root.querySelector('[data-act="close"]').addEventListener('click', close);
    root.querySelector('[data-act="save"]').addEventListener('click', () => {
      const fen = parseAmount(document.getElementById('ed-amount').value);
      const err = document.getElementById('ed-error');
      if (fen === null) { err.textContent = '金额格式不对，最多两位小数，且需大于 0'; return; }
      const date = document.getElementById('ed-date').value;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) { err.textContent = '请选择日期'; return; }
      updateExpense(id, {
        fen,
        date,
        note: document.getElementById('ed-note').value,
        category: document.getElementById('ed-category').value,
        member: document.getElementById('ed-member').value
      });
      close(); toast('✏️ 已更新'); refreshAll();
    });
    const delBtn = root.querySelector('[data-act="del"]');
    delBtn.addEventListener('click', () => {
      if (pendingDelete !== id) {
        pendingDelete = id;
        delBtn.textContent = '再次点击，确认删除';
        delBtn.style.background = '#F6D7D9';
        return;
      }
      deleteExpense(id);
      close(); toast('🗑️ 已删除'); refreshAll();
    });
    document.getElementById('ed-amount').addEventListener('input', () => { document.getElementById('ed-error').textContent = ''; });
  }

  /* ================= 提示 ================= */
  let toastTimer = null;
  function toast(msg, isErr) {
    const t = document.getElementById('toast');
    t.textContent = msg;
    t.className = 'toast' + (isErr ? ' err' : '');
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, 2000);
  }

  /* ================= 视图切换 ================= */
  function switchView(v) {
    state.view = v;
    document.querySelectorAll('.view').forEach(s => s.classList.toggle('active', s.id === 'view-' + v));
    document.querySelectorAll('.tabbar .tab').forEach(b => b.classList.toggle('on', b.dataset.view === v));
    if (v === 'overview') renderOverview();
    if (v === 'bills') renderBills();
    window.scrollTo(0, 0);
  }
  function refreshAll() {
    if (state.view === 'overview') renderOverview();
    if (state.view === 'bills') renderBills();
    const badge = document.getElementById('topbar-tag');
    if (badge) badge.textContent = '已记录 ' + state.expenses.length + ' 笔账单';
  }

  /* ================= 初始化 ================= */
  function init() {
    load();
    document.getElementById('today-badge').textContent = '今天 ' + Number(today().slice(5, 7)) + '月' + Number(today().slice(8, 10)) + '日';
    buildAddForm();

    document.querySelector('.tabbar').addEventListener('click', ev => {
      const b = ev.target.closest('.tab');
      if (b) switchView(b.dataset.view);
    });

    /* 总览 / 账单内的点击（委托） */
    document.getElementById('view-overview').addEventListener('click', ev => {
      const ms = ev.target.closest('[data-ms]');
      if (ms) { state.overviewMonth = shiftMonth(state.overviewMonth, Number(ms.dataset.d)); renderOverview(); return; }
      if (ev.target.closest('[data-goto]')) { switchView(ev.target.closest('[data-goto]').dataset.goto); return; }
      const item = ev.target.closest('.bill-item');
      if (item) openEditModal(item.dataset.id);
    });

    const billsEl = document.getElementById('view-bills');
    billsEl.addEventListener('click', ev => {
      const ms = ev.target.closest('[data-ms]');
      if (ms) {
        if (ms.dataset.d === '1' && !state.billsMonth) return;
        state.billsMonth = shiftMonth(state.billsMonth || curMonth(), Number(ms.dataset.d));
        renderBills(); return;
      }
      if (ev.target.closest('#bills-all-months')) { state.billsMonth = state.billsMonth ? null : curMonth(); renderBills(); return; }
      const f = ev.target.closest('.fchip[data-fv]');
      if (f) {
        const key = f.parentElement.dataset.fk === 'member' ? 'fMember' : 'fCategory';
        state[key] = f.dataset.fv;
        f.parentElement.querySelectorAll('.fchip').forEach(x => x.classList.toggle('sel', x === f));
        renderBillsList(); return;
      }
      const item = ev.target.closest('.bill-item');
      if (item) openEditModal(item.dataset.id);
    });
    billsEl.addEventListener('input', ev => {
      if (ev.target.id === 'bills-search') { state.query = ev.target.value; renderBillsList(); }
    });

    document.getElementById('add-date').max = today();

    switchView('overview');
    refreshAll();
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
  }

  /* 导出（供测试使用） */
  return {
    state, load, save, addExpense, updateExpense, deleteExpense,
    monthStats, parseAmount, fmtMoney, fmtYuanForInput, nextId,
    filteredBills, shiftMonth, MEMBERS, CATEGORIES, SEED, BUSINESS_DATE,
    renderOverview, renderBills, openEditModal
  };
})();

if (typeof globalThis !== 'undefined') globalThis.Ledger = Ledger;
