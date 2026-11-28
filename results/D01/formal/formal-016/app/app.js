const STORAGE_KEY = 'xiaoman-ledger-v1';
const meta = {
  businessDate: '2026-11-28',
  members: ['林岚', '陈宇', '小禾'],
  categories: ['餐饮', '日用', '交通', '教育', '健康', '居住']
};
const categoryMeta = {
  '餐饮': { icon: '♨', color: '#4f775e', bg: '#e8efe2' },
  '日用': { icon: '▦', color: '#df8a4c', bg: '#fff0e3' },
  '交通': { icon: '◆', color: '#5f8190', bg: '#e6f0f2' },
  '教育': { icon: '▤', color: '#c59743', bg: '#f8edcf' },
  '健康': { icon: '✚', color: '#c4665d', bg: '#f8e7e4' },
  '居住': { icon: '⌂', color: '#8b755e', bg: '#eee9e0' }
};
const memberColors = ['#547963', '#dd8b54', '#c2a05e'];
let expenses = [];
let selectedMonth = meta.businessDate.slice(0, 7);
let selectedCategory = '';

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const yuan = (fen) => `¥${(fen / 100).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const shortYuan = (fen) => fen >= 100000 ? `¥${(fen / 10000).toFixed(1)}k` : yuan(fen);
const dateText = (date) => { const [,m,d] = date.split('-'); return `${Number(m)}月${Number(d)}日`; };
const monthText = (m) => { const [y, n] = m.split('-'); return `${y}年${Number(n)}月`; };
const sum = (arr) => arr.reduce((n, x) => n + x.amount_fen, 0);

async function loadData() {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved) { try { expenses = JSON.parse(saved); return; } catch (_) {} }
  try {
    const data = await fetch('fixture.json').then(r => r.json());
    expenses = data.expenses;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(expenses));
  } catch (_) {
    expenses = [];
  }
}
function persist() { localStorage.setItem(STORAGE_KEY, JSON.stringify(expenses)); }
function byMonth(month) { return expenses.filter(e => e.date.startsWith(month)); }
function previousMonth(month) { const [y,m] = month.split('-').map(Number); const d = new Date(y,m-2,1); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`; }
function nextMonthValue(month) { const [y,m] = month.split('-').map(Number); const d = new Date(y,m,1); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`; }
function avatar(name, i) { return `<span class="avatar" style="background:${memberColors[i % memberColors.length]}">${name.slice(-1)}</span>`; }

function renderOverview() {
  const current = byMonth(selectedMonth).sort((a,b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
  const total = sum(current);
  const prevTotal = sum(byMonth(previousMonth(selectedMonth)));
  $('#monthLabel').textContent = monthText(selectedMonth);
  $('#monthTotal').textContent = yuan(total);
  $('#recordCount').textContent = `${current.length} 笔`;
  $('#recordHint').textContent = current.length ? `平均每天 ${yuan(total / daysElapsed(selectedMonth))}` : '还没有记账';
  const max = current.reduce((best, e) => !best || e.amount_fen > best.amount_fen ? e : best, null);
  $('#maxExpense').textContent = max ? yuan(max.amount_fen) : '¥0.00';
  $('#maxHint').textContent = max ? `${max.category} · ${max.note || '无备注'}` : '暂无支出';
  let compare = '上月暂无支出可比较';
  if (prevTotal) {
    const pct = Math.round(Math.abs(total - prevTotal) / prevTotal * 100);
    const direction = total >= prevTotal ? '多' : '少';
    compare = `<b>${total >= prevTotal ? '↗' : '↘'} ${pct}%</b> 比上月${direction}花 ${yuan(Math.abs(total-prevTotal))}`;
  }
  $('#monthCompare').innerHTML = compare;
  renderCategories(current, total);
  renderMembers(current, total);
  $('#recentList').innerHTML = current.length ? current.slice(0,5).map(expenseRow).join('') : emptyInline();
  bindEditButtons();
}
function daysElapsed(month) {
  if (month === meta.businessDate.slice(0,7)) return Number(meta.businessDate.slice(-2));
  const [y,m] = month.split('-').map(Number); return new Date(y,m,0).getDate();
}
function renderCategories(rows, total) {
  const data = meta.categories.map((name, i) => ({name, value: sum(rows.filter(e=>e.category===name)), ...categoryMeta[name], i})).filter(x=>x.value).sort((a,b)=>b.value-a.value);
  const colors = data.map(x=>x.color);
  let cursor = 0; const stops = data.map(x => { const start=cursor; cursor += total ? x.value/total*100 : 0; return `${x.color} ${start}% ${cursor}%`; });
  $('#donut').style.background = data.length ? `conic-gradient(${stops.join(',')})` : '#edf0e9';
  $('#donutPercent').textContent = data.length ? `${Math.round(data[0].value/total*100)}%` : '0%';
  $('#categoryList').innerHTML = data.length ? data.slice(0,6).map(x=>`<div class="cat-row"><i class="dot" style="background:${x.color}"></i><span>${x.name}</span><strong>${yuan(x.value)}</strong></div>`).join('') : '<p class="muted">本月暂无分类数据</p>';
}
function renderMembers(rows, total) {
  $('#memberList').innerHTML = meta.members.map((name,i)=>{
    const value = sum(rows.filter(e=>e.member===name)); const count = rows.filter(e=>e.member===name).length;
    return `<div class="member-row">${avatar(name,i)}<div class="member-info"><strong>${name}</strong><span>${count} 笔支出</span><div class="progress"><i style="width:${total ? value/total*100 : 0}%;background:${memberColors[i]}"></i></div></div><div class="member-amount"><strong>${yuan(value)}</strong><span>${total ? Math.round(value/total*100) : 0}%</span></div></div>`;
  }).join('');
}
function expenseRow(e) {
  const c = categoryMeta[e.category] || categoryMeta['日用'];
  return `<div class="expense-item"><div class="category-icon" style="background:${c.bg};color:${c.color}">${c.icon}</div><div class="expense-main"><strong>${escapeHtml(e.note || e.category)}</strong><span>${e.category}</span></div><span class="expense-date">${dateText(e.date)}</span><span class="expense-member">${e.member}</span><strong class="expense-amount">-${yuan(e.amount_fen)}</strong><button class="edit-btn" data-edit="${e.id}" aria-label="编辑账单">⋯</button></div>`;
}
function emptyInline(){ return '<div style="padding:34px;text-align:center;color:#929a95;font-size:12px">这个月还没有账单，记下第一笔吧</div>'; }

function renderLedger() {
  const q = $('#searchInput').value.trim().toLowerCase(); const month = $('#filterMonth').value; const cat = $('#filterCategory').value; const member = $('#filterMember').value;
  let rows = expenses.filter(e => (!month || e.date.startsWith(month)) && (!cat || e.category===cat) && (!member || e.member===member) && (!q || `${e.note} ${e.category} ${e.member} ${e.amount_fen/100}`.toLowerCase().includes(q)));
  rows.sort((a,b)=>b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
  $('#resultCount').textContent = `${rows.length} 笔`; $('#resultTotal').textContent = yuan(sum(rows));
  $('#ledgerList').style.display = rows.length ? 'block' : 'none'; $('#emptyState').style.display = rows.length ? 'none' : 'block';
  let lastMonth = '';
  $('#ledgerList').innerHTML = rows.map(e => { const m=e.date.slice(0,7); const head=m!==lastMonth ? `<div class="group-title">${monthText(m)}</div>` : ''; lastMonth=m; return head+expenseRow(e); }).join('');
  bindEditButtons();
}
function populateMonthFilter(preferred = selectedMonth) {
  const control = $('#filterMonth');
  const months = [...new Set(expenses.map(e=>e.date.slice(0,7)))].sort().reverse();
  if(!months.includes(selectedMonth)) months.unshift(selectedMonth);
  control.innerHTML = '<option value="">全部月份</option>'+months.map(m=>`<option value="${m}">${monthText(m)}</option>`).join('');
  control.value = months.includes(preferred) ? preferred : '';
}
function initControls() {
  $('#sideAvatars').innerHTML = meta.members.map(avatar).join(''); $('#familyCount').textContent = `${meta.members.length} 位家庭成员`;
  $('#memberInput').innerHTML = meta.members.map(x=>`<option>${x}</option>`).join('');
  $('#filterMember').innerHTML += meta.members.map(x=>`<option>${x}</option>`).join('');
  $('#filterCategory').innerHTML += meta.categories.map(x=>`<option>${x}</option>`).join('');
  $('#categoryPicker').innerHTML = meta.categories.map(x=>`<button type="button" class="category-option" data-category="${x}"><i>${categoryMeta[x].icon}</i>${x}</button>`).join('');
  populateMonthFilter();
  const hour = new Date().getHours(); $('#greeting').textContent = hour<11?'早上好':hour<18?'下午好':'晚上好';
}
function switchView(name) {
  $$('.view').forEach(v=>v.classList.toggle('active',v.id===`${name}View`));
  $$('[data-view]').forEach(b=>b.classList.toggle('active',b.dataset.view===name));
  $('#pageTitle').textContent = name==='overview'?'这个月，家里花了多少？':'每一笔，都清清楚楚';
  if(name==='ledger') renderLedger(); window.scrollTo({top:0,behavior:'smooth'});
}
function openModal(id='') {
  const editing = !!id; const modal=$('#expenseModal'); $('#expenseForm').reset(); clearErrors(); selectedCategory='';
  $('#expenseId').value=id; $('.modal').classList.toggle('editing',editing); $('#modalTitle').textContent=editing?'修改账单':'新增支出'; $('#modalKicker').textContent=editing?'修正这笔生活记录':'记下生活的一笔';
  if(editing){ const e=expenses.find(x=>x.id===id); if(!e)return; $('#amountInput').value=(e.amount_fen/100).toFixed(2); $('#dateInput').value=e.date; $('#memberInput').value=e.member; $('#noteInput').value=e.note; selectCategory(e.category); }
  else { $('#dateInput').value=meta.businessDate; $('#memberInput').value=meta.members[0]; }
  modal.classList.add('open'); modal.setAttribute('aria-hidden','false'); setTimeout(()=>$('#amountInput').focus(),180);
}
function closeModal(){ $('#expenseModal').classList.remove('open'); $('#expenseModal').setAttribute('aria-hidden','true'); }
function selectCategory(cat){ selectedCategory=cat; $$('.category-option').forEach(b=>b.classList.toggle('selected',b.dataset.category===cat)); $('#categoryError').textContent=''; }
function clearErrors(){ $$('.field-error').forEach(x=>x.textContent=''); }
function saveExpense(ev){
  ev.preventDefault(); clearErrors(); const amountText=$('#amountInput').value.trim(); const amount=Number(amountText); const date=$('#dateInput').value; let valid=true;
  if(!amountText || !Number.isFinite(amount) || amount<=0){ $('#amountError').textContent='请输入大于 0 的正确金额'; valid=false; }
  else if(!/^\d+(\.\d{1,2})?$/.test(amountText)){ $('#amountError').textContent='金额最多保留两位小数'; valid=false; }
  else if(amount>9999999){ $('#amountError').textContent='单笔金额不能超过 9,999,999 元'; valid=false; }
  if(!date){ $('#dateError').textContent='请选择支出日期'; valid=false; }
  if(!selectedCategory){ $('#categoryError').textContent='请选择一个支出分类'; valid=false; }
  if(!valid)return;
  const id=$('#expenseId').value; const item={id:id||`E${Date.now()}`,date,member:$('#memberInput').value,category:selectedCategory,amount_fen:Math.round(amount*100),note:$('#noteInput').value.trim()};
  if(id) expenses[expenses.findIndex(e=>e.id===id)]=item; else expenses.push(item);
  persist(); closeModal(); refresh(); toast(id?'账单已修改':'记好啦，已加入本月账单');
}
function deleteExpense(){ const id=$('#expenseId').value; if(!id)return; if(!confirm('确定删除这笔账单吗？删除后无法恢复。'))return; expenses=expenses.filter(e=>e.id!==id); persist(); closeModal(); refresh(); toast('账单已删除'); }
function refresh(){ const filterMonth=$('#filterMonth').value; populateMonthFilter(filterMonth); renderOverview(); renderLedger(); }
function bindEditButtons(){ $$('[data-edit]').forEach(b=>b.onclick=()=>openModal(b.dataset.edit)); }
function toast(text){ const t=$('#toast'); t.textContent=text;t.classList.add('show');clearTimeout(toast.timer);toast.timer=setTimeout(()=>t.classList.remove('show'),2200); }
function escapeHtml(s=''){ const d=document.createElement('div');d.textContent=s;return d.innerHTML; }

async function init(){
  await loadData(); initControls(); renderOverview(); renderLedger();
  $$('[data-view]').forEach(b=>b.addEventListener('click',()=>switchView(b.dataset.view))); $$('[data-goto-ledger]').forEach(b=>b.onclick=()=>switchView('ledger'));
  $('#addExpense').onclick=$('#mobileAdd').onclick=()=>openModal(); $('#closeModal').onclick=$('#cancelModal').onclick=closeModal; $('#expenseModal').onclick=e=>{if(e.target===e.currentTarget)closeModal()};
  $('#expenseForm').onsubmit=saveExpense; $('#deleteExpense').onclick=deleteExpense; $$('.category-option').forEach(b=>b.onclick=()=>selectCategory(b.dataset.category));
  $('#prevMonth').onclick=()=>{selectedMonth=previousMonth(selectedMonth);renderOverview()}; $('#nextMonth').onclick=()=>{selectedMonth=nextMonthValue(selectedMonth);renderOverview()};
  ['searchInput','filterMonth','filterCategory','filterMember'].forEach(id=>$('#'+id).addEventListener(id==='searchInput'?'input':'change',renderLedger));
  $('#clearFilters').onclick=()=>{$('#searchInput').value='';$('#filterMonth').value='';$('#filterCategory').value='';$('#filterMember').value='';renderLedger()};
  document.addEventListener('keydown',e=>{if(e.key==='Escape')closeModal();if(e.key==='n'&&!e.metaKey&&!e.ctrlKey&&!['INPUT','TEXTAREA'].includes(document.activeElement.tagName))openModal()});
}
init();
