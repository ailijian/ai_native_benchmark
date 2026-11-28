const STORAGE_KEY = 'xiaoman-ledger-v1';
const CATEGORY_META = {
  '餐饮': { icon: '🥢', color: '#e68b48', bg: '#fff1e5' },
  '日用': { icon: '🧴', color: '#7c91c9', bg: '#edf0fa' },
  '交通': { icon: '🚗', color: '#58a5a2', bg: '#e7f4f2' },
  '教育': { icon: '📚', color: '#b780b7', bg: '#f5eaf5' },
  '健康': { icon: '✚', color: '#df6f6c', bg: '#faeae8' },
  '居住': { icon: '⌂', color: '#6f9d75', bg: '#eaf3e9' }
};
const MEMBER_META = [
  { color: '#d77b5b', bg: '#fae9e1' }, { color: '#557e9f', bg: '#e4eef4' }, { color: '#8a70a4', bg: '#eee8f4' }
];
const fallbackData = {
  business_date: '2026-11-28', currency: 'CNY', members: ['林岚','陈宇','小禾'],
  categories: ['餐饮','日用','交通','教育','健康','居住'], expenses: []
};

let state = { data: null, selectedMonth: '', view: 'overview', filters: { search: '', member: '', category: '' }, selectedCategory: '' };
const $ = (id) => document.getElementById(id);

async function init() {
  const stored = localStorage.getItem(STORAGE_KEY);
  if (stored) {
    try { state.data = JSON.parse(stored); } catch (_) { localStorage.removeItem(STORAGE_KEY); }
  }
  if (!state.data) {
    try {
      const response = await fetch('fixture.json');
      if (!response.ok) throw new Error('fixture unavailable');
      state.data = await response.json();
    } catch (_) { state.data = fallbackData; }
    persist();
  }
  state.selectedMonth = state.data.business_date.slice(0, 7);
  bindEvents();
  populateControls();
  render();
}

function persist() { localStorage.setItem(STORAGE_KEY, JSON.stringify(state.data)); }
function money(fen, withSymbol = true) {
  const value = (fen / 100).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${withSymbol ? '¥' : ''}${value}`;
}
function parseDate(date) { return new Date(`${date}T12:00:00`); }
function dateText(date, includeYear = false) {
  return new Intl.DateTimeFormat('zh-CN', { ...(includeYear ? {year:'numeric'} : {}), month:'long', day:'numeric', weekday:'short' }).format(parseDate(date));
}
function monthText(month) { const [y,m] = month.split('-'); return `${y}年${Number(m)}月`; }
function monthShift(month, offset) { const [y,m] = month.split('-').map(Number); const d = new Date(y, m - 1 + offset, 1); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`; }
function monthExpenses(month = state.selectedMonth) { return state.data.expenses.filter(e => e.date.startsWith(month)); }
function sum(items) { return items.reduce((n,e) => n + Number(e.amount_fen), 0); }
function groupSum(items, key) { return items.reduce((out,e) => ((out[e[key]] = (out[e[key]] || 0) + Number(e.amount_fen)), out), {}); }

function bindEvents() {
  document.querySelectorAll('[data-view]').forEach(b => b.addEventListener('click', () => setView(b.dataset.view)));
  document.querySelectorAll('.add-expense').forEach(b => b.addEventListener('click', () => openExpense()));
  $('viewAll').addEventListener('click', () => setView('records'));
  $('prevMonth').addEventListener('click', () => changeMonth(-1));
  $('nextMonth').addEventListener('click', () => changeMonth(1));
  $('monthLabel').addEventListener('click', () => { const p=$('monthPicker'); p.value=state.selectedMonth; if (p.showPicker) p.showPicker(); else p.click(); });
  $('monthPicker').addEventListener('change', e => { if(e.target.value){state.selectedMonth=e.target.value;render();} });
  $('searchInput').addEventListener('input', e => { state.filters.search=e.target.value.trim(); renderRecords(); });
  $('memberFilter').addEventListener('change', e => { state.filters.member=e.target.value; renderRecords(); });
  $('categoryFilter').addEventListener('change', e => { state.filters.category=e.target.value; renderRecords(); });
  $('clearFilters').addEventListener('click', clearFilters);
  $('closeDialog').addEventListener('click', closeExpense);
  $('cancelDialog').addEventListener('click', closeExpense);
  $('expenseDialog').addEventListener('click', e => { if(e.target === $('expenseDialog')) closeExpense(); });
  $('expenseForm').addEventListener('submit', saveExpense);
  $('amountInput').addEventListener('input', () => { $('amountError').textContent=''; $('formError').textContent=''; });
  $('deleteExpense').addEventListener('click', () => $('confirmDialog').showModal());
  $('cancelDelete').addEventListener('click', () => $('confirmDialog').close());
  $('confirmDelete').addEventListener('click', deleteExpense);
}

function populateControls() {
  $('memberInput').innerHTML = state.data.members.map(m=>`<option value="${escapeHtml(m)}">${escapeHtml(m)}</option>`).join('');
  $('memberFilter').innerHTML = '<option value="">全部成员</option>' + state.data.members.map(m=>`<option value="${escapeHtml(m)}">${escapeHtml(m)}</option>`).join('');
  $('categoryFilter').innerHTML = '<option value="">全部分类</option>' + state.data.categories.map(c=>`<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('');
  $('categoryOptions').innerHTML = state.data.categories.map(c=>`<button type="button" class="category-choice" data-category="${escapeHtml(c)}"><b>${CATEGORY_META[c]?.icon || '●'}</b>${escapeHtml(c)}</button>`).join('');
  document.querySelectorAll('.category-choice').forEach(b=>b.addEventListener('click',()=>selectCategory(b.dataset.category)));
}

function render() {
  $('monthLabel').textContent = monthText(state.selectedMonth) + '⌄';
  $('monthPicker').value = state.selectedMonth;
  renderOverview(); renderRecords();
}
function setView(view) {
  state.view=view;
  document.querySelectorAll('.view').forEach(v=>v.classList.toggle('active', v.id === `${view}View`));
  document.querySelectorAll('[data-view]').forEach(b=>b.classList.toggle('active', b.dataset.view===view));
  window.scrollTo({top:0,behavior:'smooth'});
}
function changeMonth(offset) { state.selectedMonth=monthShift(state.selectedMonth,offset); render(); }

function renderOverview() {
  const items=monthExpenses(), total=sum(items), prev=sum(monthExpenses(monthShift(state.selectedMonth,-1)));
  $('greeting').textContent = state.selectedMonth === state.data.business_date.slice(0,7) ? '一家人的生活账单' : `${monthText(state.selectedMonth)}回顾`;
  $('totalAmount').innerHTML=`<small>¥</small>${money(total,false)}`;
  $('recordCount').textContent=`共 ${items.length} 笔`;
  if (!prev) $('monthCompare').innerHTML = total ? '上月暂无记录，先从这个月开始了解家庭支出' : '本月还没有账单，记下第一笔吧';
  else { const pct=Math.abs((total-prev)/prev*100); const up=total>=prev; $('monthCompare').innerHTML=`较上月${up?'多':'少'} <b class="${up?'':'down'}">${pct.toFixed(1)}%</b> · ${up?'一起看看增长在哪里':'这个月控制得不错'}`; }
  renderSparkline(items); renderInsight(items,total); renderCategories(items,total); renderMembers(items,total); renderRecent(items);
}

function renderSparkline(items) {
  const [y,m]=state.selectedMonth.split('-').map(Number), days=new Date(y,m,0).getDate(), daily={};
  items.forEach(e=>{const d=Number(e.date.slice(8));daily[d]=(daily[d]||0)+e.amount_fen;});
  const max=Math.max(...Object.values(daily),1);
  $('sparkline').innerHTML=Array.from({length:days},(_,i)=>{const v=daily[i+1]||0;return `<i class="${v===max?'active':''}" style="height:${Math.max(v/max*55,v?6:2)}px" data-tip="${i+1}日 ${money(v)}"></i>`}).join('');
}
function renderInsight(items,total) {
  if(!items.length){ $('insightCard').innerHTML='<div class="insight-icon">✎</div><p>从一笔开始</p><h3>记录今天的生活</h3><div class="insight-detail">账单积累起来后，这里会告诉你本月最值得关注的支出。</div>'; return; }
  const cats=Object.entries(groupSum(items,'category')).sort((a,b)=>b[1]-a[1]), [name,value]=cats[0], pct=total?Math.round(value/total*100):0;
  $('insightCard').innerHTML=`<div class="insight-icon">${CATEGORY_META[name]?.icon||'✦'}</div><p>本月支出小结</p><h3><b>${escapeHtml(name)}</b> 是最大支出</h3><div class="insight-detail">共支出 ${money(value)}，占本月的 ${pct}%。${pct>=40?'这一项占比较高，月底可以重点回看。':'整体分布比较均衡，继续保持随手记账。'}</div>`;
}
function renderCategories(items,total) {
  const entries=Object.entries(groupSum(items,'category')).sort((a,b)=>b[1]-a[1]);
  const colors=entries.map(([c])=>CATEGORY_META[c]?.color||'#999'); let acc=0;
  const gradient=entries.length?entries.map(([,v],i)=>{const s=acc;acc+=v/total*100;return `${colors[i]} ${s}% ${acc}%`}).join(','):'#edf0ec 0 100%';
  $('categoryDonut').style.background=`conic-gradient(${gradient})`;
  $('donutPercent').textContent=entries.length?`${Math.round(entries[0][1]/total*100)}%`:'0%'; $('donutLabel').textContent=entries.length?`${entries[0][0]}占比`:'暂无支出';
  const max=entries[0]?.[1]||1;
  $('categoryList').innerHTML=entries.length?entries.map(([c,v])=>`<div class="category-row"><span class="dot" style="background:${CATEGORY_META[c]?.color}"></span><span>${escapeHtml(c)}</span><span class="bar"><i style="width:${v/max*100}%;background:${CATEGORY_META[c]?.color}"></i></span><strong>${money(v)}</strong></div>`).join(''):'<div class="empty-state"><strong>暂无分类数据</strong><small>记一笔后即可查看</small></div>';
}
function renderMembers(items,total) {
  const grouped=groupSum(items,'member'); $('memberCount').textContent=state.data.members.length;
  $('memberList').innerHTML=state.data.members.map((m,i)=>{const v=grouped[m]||0, meta=MEMBER_META[i%MEMBER_META.length], count=items.filter(e=>e.member===m).length;return `<div class="member-row"><span class="avatar" style="background:${meta.bg};color:${meta.color}">${escapeHtml(m.slice(-1))}</span><div class="member-info"><strong>${escapeHtml(m)}</strong><small>${count} 笔支出</small><div class="member-progress"><i style="width:${total?v/total*100:0}%;background:${meta.color}"></i></div></div><div class="member-amount"><strong>${money(v)}</strong><small>${total?Math.round(v/total*100):0}%</small></div></div>`}).join('');
}
function renderRecent(items) {
  const sorted=[...items].sort((a,b)=>b.date.localeCompare(a.date)||b.id.localeCompare(a.id)).slice(0,5);
  $('recentList').innerHTML=sorted.length?sorted.map(transactionHtml).join(''):'<div class="empty-state"><span>🧾</span><strong>这个月还没有账单</strong><small>点“记一笔”开始记录</small></div>';
  bindTransactionClicks($('recentList'));
}

function filteredExpenses() {
  const q=state.filters.search.toLowerCase();
  return monthExpenses().filter(e=>(!q||e.note.toLowerCase().includes(q)||e.category.includes(q))&&(!state.filters.member||e.member===state.filters.member)&&(!state.filters.category||e.category===state.filters.category)).sort((a,b)=>b.date.localeCompare(a.date)||b.id.localeCompare(a.id));
}
function renderRecords() {
  const items=filteredExpenses(), grouped={}; items.forEach(e=>(grouped[e.date]??=[]).push(e));
  $('filteredSummary').textContent=`${monthText(state.selectedMonth)} · ${items.length} 笔 · ${money(sum(items))}`;
  $('allTransactions').innerHTML=Object.keys(grouped).length?Object.entries(grouped).map(([date,list])=>`<section class="date-group"><div class="date-heading"><span>${dateText(date)}</span><span>${list.length} 笔 · ${money(sum(list))}</span></div>${list.map(transactionHtml).join('')}</section>`).join(''):'<div class="date-group"><div class="empty-state"><span>🔎</span><strong>没有找到符合条件的账单</strong><small>换个关键词或清除筛选试试</small></div></div>';
  bindTransactionClicks($('allTransactions'));
}
function transactionHtml(e) { const meta=CATEGORY_META[e.category]||{icon:'●',color:'#777',bg:'#eee'}; return `<div class="transaction-row" data-id="${e.id}" tabindex="0" role="button" aria-label="编辑${escapeHtml(e.note||e.category)}"><span class="transaction-icon" style="background:${meta.bg};color:${meta.color}">${meta.icon}</span><div class="transaction-main"><strong>${escapeHtml(e.note||e.category)}</strong><span>${escapeHtml(e.category)} · ${escapeHtml(e.member)} · ${dateText(e.date)}</span></div><span class="transaction-amount">− ${money(e.amount_fen)}</span><button class="edit-icon" aria-label="编辑">✎</button></div>`; }
function bindTransactionClicks(root) { root.querySelectorAll('.transaction-row').forEach(row=>{row.addEventListener('click',()=>openExpense(row.dataset.id));row.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();openExpense(row.dataset.id)}})}); }
function clearFilters(){state.filters={search:'',member:'',category:''};$('searchInput').value='';$('memberFilter').value='';$('categoryFilter').value='';renderRecords();}

function openExpense(id='') {
  $('expenseForm').reset(); $('expenseId').value=id; $('formError').textContent=''; $('amountError').textContent=''; $('categoryError').textContent='';
  const item=state.data.expenses.find(e=>e.id===id);
  $('dialogKicker').textContent=item?'修改记录':'快速记账'; $('dialogTitle').textContent=item?'编辑这笔支出':'记一笔支出'; $('deleteExpense').classList.toggle('visible',!!item);
  if(item){$('amountInput').value=(item.amount_fen/100).toFixed(2);$('memberInput').value=item.member;$('dateInput').value=item.date;$('noteInput').value=item.note;selectCategory(item.category);}
  else {$('memberInput').value=state.data.members[0]; $('dateInput').value=state.selectedMonth===state.data.business_date.slice(0,7)?state.data.business_date:`${state.selectedMonth}-01`; selectCategory('餐饮');}
  $('expenseDialog').showModal(); setTimeout(()=>$('amountInput').focus(),80);
}
function selectCategory(category){state.selectedCategory=category;document.querySelectorAll('.category-choice').forEach(b=>b.classList.toggle('selected',b.dataset.category===category));$('categoryError').textContent='';}
function closeExpense(){ $('expenseDialog').close(); }
function saveExpense(e){
  e.preventDefault(); const raw=$('amountInput').value.trim().replace(/,/g,''), amount=Number(raw);
  if(!raw||!Number.isFinite(amount)||amount<=0){$('amountError').textContent='请输入大于 0 的有效金额';$('amountInput').focus();return;}
  if(!/^\d+(\.\d{1,2})?$/.test(raw)||amount>9999999){$('amountError').textContent='金额最多保留两位小数，且不能超过 9999999';$('amountInput').focus();return;}
  if(!state.selectedCategory){$('categoryError').textContent='请选择一个分类';return;}
  if(!$('dateInput').value){$('formError').textContent='请选择账单日期';return;}
  const id=$('expenseId').value, record={id:id||`E${Date.now()}`,date:$('dateInput').value,member:$('memberInput').value,category:state.selectedCategory,amount_fen:Math.round(amount*100),note:$('noteInput').value.trim()};
  if(id){const idx=state.data.expenses.findIndex(x=>x.id===id);state.data.expenses[idx]=record;}else state.data.expenses.push(record);
  state.selectedMonth=record.date.slice(0,7);persist();closeExpense();render();showToast(id?'账单已更新':'已记下这笔支出');
}
function deleteExpense(){const id=$('expenseId').value;state.data.expenses=state.data.expenses.filter(e=>e.id!==id);persist();$('confirmDialog').close();closeExpense();render();showToast('账单已删除');}
function showToast(text){const t=$('toast');t.textContent=`✓  ${text}`;t.classList.add('show');clearTimeout(showToast.timer);showToast.timer=setTimeout(()=>t.classList.remove('show'),2200);}
function escapeHtml(value=''){return String(value).replace(/[&<>'"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]));}

init();
