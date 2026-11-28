const STORAGE_KEY = 'xiaoman-ledger-v1';
const BUSINESS_DATE = '2026-11-28';
const MEMBERS = ['林岚', '陈宇', '小禾'];
const CATEGORIES = ['餐饮', '日用', '交通', '教育', '健康', '居住'];
const CAT_META = {
  '餐饮': { icon: '🍚', color: '#ec754c', soft: '#fae9df' },
  '日用': { icon: '🧺', color: '#d4a353', soft: '#f8efd9' },
  '交通': { icon: '🚙', color: '#6c8ba7', soft: '#e6edf2' },
  '教育': { icon: '📚', color: '#7d7faf', soft: '#eae9f4' },
  '健康': { icon: '✚', color: '#bf6f79', soft: '#f4e5e7' },
  '居住': { icon: '⌂', color: '#4f7c68', soft: '#e6efe9' }
};
const AVATAR_CLASS = { '林岚': 'avatar-lin', '陈宇': 'avatar-chen', '小禾': 'avatar-he' };
let expenses = [];
let selectedMonth = BUSINESS_DATE.slice(0, 7);
let activeCategory = '';

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const fen = (n) => new Intl.NumberFormat('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n / 100);
const money = (n) => `¥ ${fen(n)}`;
const monthName = (m) => { const [y, mo] = m.split('-'); return `${y}年${Number(mo)}月`; };
const dateText = (d) => `${Number(d.slice(5, 7))}月${Number(d.slice(8))}日`;
const sum = (items) => items.reduce((acc, item) => acc + item.amount_fen, 0);
const escapeHtml = (s='') => s.replace(/[&<>'"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]));

async function init() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) expenses = JSON.parse(saved);
    else {
      const response = await fetch('fixture.json');
      if (!response.ok) throw new Error('fixture');
      expenses = (await response.json()).expenses;
      save();
    }
  } catch (error) {
    expenses = [];
    showToast('样例账单未能载入，你仍可以开始记账');
  }
  setupStaticUI();
  renderAll();
}

function setupStaticUI() {
  const business = new Date(`${BUSINESS_DATE}T12:00:00`);
  const weekdays = ['星期日','星期一','星期二','星期三','星期四','星期五','星期六'];
  $('#todayLabel').textContent = `${business.getFullYear()}年${business.getMonth()+1}月${business.getDate()}日 · ${weekdays[business.getDay()]}`;
  $('#categoryPicker').innerHTML = CATEGORIES.map(c => `<button type="button" class="category-option" data-category="${c}"><span>${CAT_META[c].icon}</span>${c}</button>`).join('');
  $('#member').innerHTML = MEMBERS.map(m => `<option>${m}</option>`).join('');
  $('#recordMember').innerHTML += MEMBERS.map(m => `<option>${m}</option>`).join('');
  $('#recordCategory').innerHTML += CATEGORIES.map(c => `<option>${c}</option>`).join('');

  $$('.nav-item, .mobile-nav button[data-view]').forEach(b => b.addEventListener('click', () => switchView(b.dataset.view)));
  $$('[data-goto]').forEach(b => b.addEventListener('click', () => switchView(b.dataset.goto)));
  $('#openAdd').addEventListener('click', () => openModal());
  $('#mobileAdd').addEventListener('click', () => openModal());
  $('#closeModal').addEventListener('click', closeModal);
  $('#cancelModal').addEventListener('click', closeModal);
  $('#expenseModal').addEventListener('click', e => { if (e.target === $('#expenseModal')) closeModal(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#expenseModal').hidden) closeModal(); });
  $('#categoryPicker').addEventListener('click', e => { const b = e.target.closest('[data-category]'); if (b) selectCategory(b.dataset.category); });
  $('#expenseForm').addEventListener('submit', submitExpense);
  $('#deleteExpense').addEventListener('click', deleteExpense);
  $('#prevMonth').addEventListener('click', () => changeMonth(-1));
  $('#nextMonth').addEventListener('click', () => changeMonth(1));
  ['recordSearch','recordMonth','recordMember','recordCategory'].forEach(id => $(`#${id}`).addEventListener(id === 'recordSearch' ? 'input' : 'change', renderRecords));
  $('#searchShortcut').addEventListener('click', openSearch);
  $('#mobileSearch').addEventListener('click', openSearch);
}

function save() { localStorage.setItem(STORAGE_KEY, JSON.stringify(expenses)); }
function monthExpenses(month = selectedMonth) { return expenses.filter(e => e.date.startsWith(month)); }
function grouped(items, key) { return items.reduce((a, x) => ((a[x[key]] = (a[x[key]] || 0) + x.amount_fen), a), {}); }

function renderAll() {
  renderOverview();
  renderFilterOptions();
  renderRecords();
  renderMembers();
}

function renderOverview() {
  const items = monthExpenses();
  const total = sum(items);
  $('#monthLabel').textContent = monthName(selectedMonth);
  $('#monthTotal').textContent = money(total);
  $('#billCount').textContent = items.length;
  const days = selectedMonth === BUSINESS_DATE.slice(0,7) ? Number(BUSINESS_DATE.slice(8)) : new Date(+selectedMonth.slice(0,4), +selectedMonth.slice(5), 0).getDate();
  $('#dailyAverage').textContent = fen(days ? Math.round(total / days) : 0);
  const prior = shiftMonth(selectedMonth, -1), priorTotal = sum(monthExpenses(prior));
  if (!priorTotal) $('#monthCompare').textContent = '这是这个家的第一份月度记录';
  else {
    const pct = Math.round(Math.abs(total - priorTotal) / priorTotal * 100);
    $('#monthCompare').innerHTML = total <= priorTotal ? `比上月少花 <strong>${pct}%</strong>，保持得不错` : `比上月多花 <strong>${pct}%</strong>，可以留意一下`;
  }
  renderCategories(items, total);
  renderMemberSummary(items, total);
  renderTransactions($('#recentList'), [...items].sort(byNewest).slice(0, 5));
}

function renderCategories(items, total) {
  const data = grouped(items, 'category');
  const sorted = CATEGORIES.map(name => ({ name, value: data[name] || 0 })).sort((a,b) => b.value-a.value);
  const top = sorted[0];
  const segments = []; let cursor = 0;
  sorted.forEach(x => { const deg = total ? x.value / total * 360 : 0; segments.push(`${CAT_META[x.name].color} ${cursor}deg ${cursor+deg}deg`); cursor += deg; });
  $('#categoryDonut').style.background = total ? `conic-gradient(${segments.join(',')})` : '#ece9e1';
  $('#donutPercent').textContent = total ? `${Math.round(top.value / total * 100)}%` : '—';
  $('#donutLabel').textContent = total ? `最大 · ${top.name}` : '暂无支出';
  const max = top.value || 1;
  $('#categoryList').innerHTML = sorted.map(x => `<div class="category-row"><span class="category-name"><i class="category-dot" style="background:${CAT_META[x.name].color}"></i>${x.name}</span><span class="bar-track"><i class="bar-fill" style="width:${x.value/max*100}%;background:${CAT_META[x.name].color}"></i></span><span class="category-value">${fen(x.value)}</span></div>`).join('');
}

function renderMemberSummary(items, total) {
  const data = grouped(items, 'member');
  $('#memberSummary').innerHTML = MEMBERS.map(m => { const value=data[m]||0, count=items.filter(e=>e.member===m).length; return `<div class="member-item"><span class="avatar ${AVATAR_CLASS[m]}">${m.at(-1)}</span><span class="meta"><strong>${m}</strong><small>${count} 笔 · ${total ? Math.round(value/total*100) : 0}%</small></span><span class="member-amount">¥ ${fen(value)}</span><span class="member-share"><i style="width:${total ? value/total*100 : 0}%"></i></span></div>`; }).join('');
}

function renderTransactions(container, items, withDates=false) {
  if (!items.length) { container.innerHTML = `<div class="empty-state">📝<b>还没有账单</b>记下一笔，月底就能看清钱花在哪了。</div>`; return; }
  let lastDate = '';
  container.innerHTML = items.map(e => {
    const divider = withDates && e.date !== lastDate ? `<div class="date-divider">${e.date === BUSINESS_DATE ? '今天 · ' : ''}${dateText(e.date)}</div>` : '';
    lastDate = e.date;
    const meta = CAT_META[e.category] || {icon:'•',soft:'#eee'};
    return `${divider}<article class="transaction" data-id="${e.id}" tabindex="0"><span class="category-icon" style="background:${meta.soft}">${meta.icon}</span><span class="transaction-main"><strong>${escapeHtml(e.note) || e.category}</strong><small>${e.category} · ${e.member}</small></span><span class="transaction-amount">− ¥ ${fen(e.amount_fen)}<small>${dateText(e.date)}</small></span></article>`;
  }).join('');
  container.querySelectorAll('.transaction').forEach(row => {
    row.addEventListener('click', () => openModal(row.dataset.id));
    row.addEventListener('keydown', e => { if(e.key==='Enter') openModal(row.dataset.id); });
  });
}

function renderFilterOptions() {
  const months = [...new Set(expenses.map(e=>e.date.slice(0,7)))].sort().reverse();
  if (!months.includes(selectedMonth)) months.unshift(selectedMonth);
  const current = $('#recordMonth').value;
  $('#recordMonth').innerHTML = `<option value="">全部月份</option>` + months.map(m => `<option value="${m}">${monthName(m)}</option>`).join('');
  if ([...$('#recordMonth').options].some(o=>o.value===current)) $('#recordMonth').value=current;
}

function renderRecords() {
  const q = $('#recordSearch').value.trim().toLowerCase();
  const mo = $('#recordMonth').value, member = $('#recordMember').value, cat = $('#recordCategory').value;
  const items = expenses.filter(e => (!q || `${e.note}${e.category}${e.member}`.toLowerCase().includes(q)) && (!mo || e.date.startsWith(mo)) && (!member || e.member===member) && (!cat || e.category===cat)).sort(byNewest);
  $('#recordsCount').textContent = `${items.length} 笔账单`;
  $('#recordsTotal').textContent = `合计支出 ${money(sum(items))}`;
  renderTransactions($('#fullRecordList'), items, true);
}

function renderMembers() {
  const items = monthExpenses(), data = grouped(items,'member');
  $('#memberCards').innerHTML = MEMBERS.map(m => {
    const mine = items.filter(e=>e.member===m), cats=grouped(mine,'category'), top=Object.entries(cats).sort((a,b)=>b[1]-a[1])[0];
    return `<article class="member-card"><span class="avatar ${AVATAR_CLASS[m]}">${m.at(-1)}</span><h2>${m}</h2><p>${monthName(selectedMonth)} · ${mine.length} 笔账单</p><div class="member-card-total"><small>本月支出</small>¥ ${fen(data[m]||0)}</div><div class="member-top-cat"><span>支出最多</span><strong>${top ? `${top[0]} · ¥ ${fen(top[1])}` : '暂无'}</strong></div></article>`;
  }).join('');
}

function switchView(view) {
  $$('.view').forEach(v=>v.classList.remove('active'));
  $(`#${view}View`).classList.add('active');
  $$('[data-view]').forEach(b=>b.classList.toggle('active', b.dataset.view===view));
  const texts = { overview:['晚上好，林岚','看看这个月，家的每一笔花销。'], records:['每一笔，都找得到','搜索、筛选或修改过去的家庭账单。'], members:['一家人的花销','了解每位家庭成员的支出情况。'] };
  $('#pageTitle').textContent=texts[view][0]; $('#pageSubtitle').textContent=texts[view][1];
  window.scrollTo({top:0,behavior:'smooth'});
}

function openSearch() { switchView('records'); setTimeout(()=>$('#recordSearch').focus(), 50); }
function changeMonth(delta) { selectedMonth=shiftMonth(selectedMonth,delta); renderAll(); }
function shiftMonth(month, delta) { const [y,m]=month.split('-').map(Number), d=new Date(y,m-1+delta,1); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`; }
function byNewest(a,b) { return b.date.localeCompare(a.date) || b.id.localeCompare(a.id); }

function openModal(id='') {
  clearErrors();
  const item = expenses.find(e=>e.id===id);
  $('#modalTitle').textContent = item ? '修改账单' : '记一笔';
  $('#expenseId').value = item?.id || '';
  $('#amount').value = item ? (item.amount_fen/100).toFixed(2) : '';
  $('#member').value = item?.member || MEMBERS[0];
  $('#date').value = item?.date || BUSINESS_DATE;
  $('#note').value = item?.note || '';
  $('#deleteExpense').hidden = !item;
  selectCategory(item?.category || '');
  $('#expenseModal').hidden=false;
  document.body.style.overflow='hidden';
  setTimeout(()=>$('#amount').focus(),100);
}
function closeModal() { $('#expenseModal').hidden=true; document.body.style.overflow=''; }
function selectCategory(category) { activeCategory=category; $$('.category-option').forEach(b=>b.classList.toggle('selected',b.dataset.category===category)); $('#categoryError').textContent=''; }
function clearErrors() { $('#amountError').textContent=''; $('#categoryError').textContent=''; $('#formError').textContent=''; }

function submitExpense(event) {
  event.preventDefault(); clearErrors();
  const amountRaw=$('#amount').value.trim(), amountNum=Number(amountRaw);
  let invalid=false;
  if (!amountRaw || !Number.isFinite(amountNum) || amountNum<=0) { $('#amountError').textContent='请输入大于 0 的有效金额'; invalid=true; }
  else if (!/^\d+(\.\d{1,2})?$/.test(amountRaw) || Math.round(amountNum*100)>999999999) { $('#amountError').textContent='金额最多保留两位小数，且不能过大'; invalid=true; }
  if (!activeCategory) { $('#categoryError').textContent='请选择一个分类'; invalid=true; }
  if (!$('#date').value) { $('#formError').textContent='请选择账单日期'; invalid=true; }
  if (invalid) return;
  const id=$('#expenseId').value;
  const record={ id:id || `E${Date.now()}`, date:$('#date').value, member:$('#member').value, category:activeCategory, amount_fen:Math.round(amountNum*100), note:$('#note').value.trim() };
  if (id) expenses[expenses.findIndex(e=>e.id===id)]=record; else expenses.push(record);
  save(); selectedMonth=record.date.slice(0,7); closeModal(); renderAll(); showToast(id ? '账单已更新' : '记好了，已加入家庭账本');
}
function deleteExpense() {
  const id=$('#expenseId').value; if (!id) return;
  if (!confirm('确定删除这笔账单吗？删除后无法恢复。')) return;
  expenses=expenses.filter(e=>e.id!==id); save(); closeModal(); renderAll(); showToast('账单已删除');
}
let toastTimer;
function showToast(message) { const t=$('#toast'); t.textContent=message; t.classList.add('show'); clearTimeout(toastTimer); toastTimer=setTimeout(()=>t.classList.remove('show'),2200); }

init();
