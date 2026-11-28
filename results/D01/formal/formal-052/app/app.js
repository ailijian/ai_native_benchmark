const STORAGE_KEY = 'hemu-ledger-v1';
const CATEGORY_META = {
  '餐饮': { color: '#e99b5c', bg: '#fbede2', icon: '♨' },
  '日用': { color: '#e8bd58', bg: '#fbf3d9', icon: '▣' },
  '交通': { color: '#7299a7', bg: '#e6eff1', icon: '◆' },
  '教育': { color: '#8b82a8', bg: '#eeebf5', icon: '✎' },
  '健康': { color: '#d77969', bg: '#f8e8e5', icon: '✚' },
  '居住': { color: '#5d8a70', bg: '#e5efe8', icon: '⌂' }
};
const MEMBER_COLORS = [{ bg:'#f5dfd0', fg:'#a65f3e' },{ bg:'#dfe9e2', fg:'#49745f' },{ bg:'#eee5c8', fg:'#8b7337' }];
let state = { data: null, selectedMonth: '', currentView: 'overview' };

const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const money = fen => `¥${(fen / 100).toLocaleString('zh-CN', {minimumFractionDigits:2, maximumFractionDigits:2})}`;
const parseDate = value => new Date(`${value}T12:00:00`);
const monthKey = date => date.slice(0, 7);
const monthLabel = key => { const [y,m]=key.split('-'); return `${y}年${Number(m)}月`; };
const shortDate = date => `${Number(date.slice(5,7))}月${Number(date.slice(8,10))}日`;
const weekday = date => ['周日','周一','周二','周三','周四','周五','周六'][parseDate(date).getDay()];
const sum = (items, fn=x=>x.amount_fen) => items.reduce((n,x)=>n+fn(x),0);

async function init(){
  let data;
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if(saved) {
      try { data = JSON.parse(saved); } catch (_) { localStorage.removeItem(STORAGE_KEY); }
    }
    if(!data) { data = await fetch('fixture.json').then(r => { if(!r.ok) throw Error(); return r.json(); }); localStorage.setItem(STORAGE_KEY, JSON.stringify(data)); }
  } catch(e) {
    $('#overviewView').innerHTML = '<div class="empty-state"><h3>账本暂时没有打开</h3><p>请通过本地服务器访问此页面，以便读取初始账单。</p></div>'; return;
  }
  state.data = data;
  state.selectedMonth = monthKey(data.business_date);
  setupStaticUI();
  renderAll();
}

function setupStaticUI(){
  const { members, categories, business_date } = state.data;
  $('#businessDateLabel').textContent = `${business_date.replaceAll('-','.')} · ${weekday(business_date)}`;
  $('#memberInput').innerHTML = members.map(m=>`<option>${m}</option>`).join('');
  $('#memberFilter').innerHTML += members.map(m=>`<option>${m}</option>`).join('');
  $('#categoryFilter').innerHTML += categories.map(c=>`<option>${c}</option>`).join('');
  $('#categoryPills').innerHTML = categories.map(c=>`<button type="button" class="category-pill" data-category="${c}">${CATEGORY_META[c]?.icon||'•'}&nbsp; ${c}</button>`).join('');
  $('#greeting').textContent = `${getGreeting()}，${members[0]}`;
  $$('.nav-item,.mobile-nav-item').forEach(btn=>btn.addEventListener('click',()=>switchView(btn.dataset.view)));
  $$('[data-go-ledger]').forEach(btn=>btn.addEventListener('click',()=>switchView('ledger')));
  $('#addExpenseBtn').addEventListener('click',()=>openModal());
  $('#mobileAddBtn').addEventListener('click',()=>openModal());
  $('#closeModalBtn').addEventListener('click',closeModal);
  $('#cancelModalBtn').addEventListener('click',closeModal);
  $('#expenseModal').addEventListener('click',e=>{if(e.target===e.currentTarget) closeModal()});
  document.addEventListener('keydown',e=>{if(e.key==='Escape'){closeModal();$('#monthMenu').classList.remove('open')}});
  $('#monthPickerBtn').addEventListener('click',()=>$('#monthMenu').classList.toggle('open'));
  $('#monthMenu').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;state.selectedMonth=b.dataset.month;$('#monthMenu').classList.remove('open');renderAll()});
  $('#categoryPills').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;$('#categoryInput').value=b.dataset.category;$$('.category-pill').forEach(x=>x.classList.toggle('active',x===b));clearError('category')});
  $('#expenseForm').addEventListener('submit',saveExpense);
  $('#deleteExpenseBtn').addEventListener('click',deleteExpense);
  $('#clearAmountBtn').addEventListener('click',()=>{$('#amountInput').value='';$('#amountInput').focus()});
  $('#noteInput').addEventListener('input',e=>$('#noteCount').textContent=`${e.target.value.length}/30`);
  $('#amountInput').addEventListener('input',()=>clearError('amount'));
  $('#dateInput').addEventListener('input',()=>clearError('date'));
  ['searchInput','categoryFilter','memberFilter'].forEach(id=>$('#'+id).addEventListener(id==='searchInput'?'input':'change',renderLedger));
  $('#clearFiltersBtn').addEventListener('click',()=>{$('#searchInput').value='';$('#categoryFilter').value='';$('#memberFilter').value='';renderLedger()});
}

function getGreeting(){ const h=new Date().getHours(); return h<11?'早上好':h<14?'中午好':h<18?'下午好':'晚上好'; }
function saveData(){ localStorage.setItem(STORAGE_KEY, JSON.stringify(state.data)); }
function expensesForMonth(key=state.selectedMonth){ return state.data.expenses.filter(e=>monthKey(e.date)===key); }
function availableMonths(){ return [...new Set(state.data.expenses.map(e=>monthKey(e.date)).concat(monthKey(state.data.business_date)))].sort().reverse(); }

function renderAll(){
  $('#currentMonthLabel').textContent=monthLabel(state.selectedMonth);
  $('#monthMenu').innerHTML=availableMonths().map(m=>`<button data-month="${m}" class="${m===state.selectedMonth?'active':''}">${monthLabel(m)}</button>`).join('');
  renderOverview(); renderLedger();
}

function renderOverview(){
  const items=expensesForMonth(); const total=sum(items);
  $('#monthTotal').textContent=money(total);
  const [y,m]=state.selectedMonth.split('-').map(Number); const prev=`${m===1?y-1:y}-${String(m===1?12:m-1).padStart(2,'0')}`; const prevTotal=sum(expensesForMonth(prev));
  const diff=prevTotal?Math.round(Math.abs(total-prevTotal)/prevTotal*100):0;
  $('#monthTrend').innerHTML=prevTotal?`<strong>${total<=prevTotal?'↓':'↑'} ${diff}%</strong> 较上月${total<=prevTotal?'有所减少':'有所增加'}`:'这是记录的第一个月';
  renderCategories(items,total); renderMembers(items,total); renderRecent(items);
}

function renderCategories(items,total){
  const rows=state.data.categories.map(c=>({name:c,value:sum(items.filter(x=>x.category===c))})).filter(x=>x.value>0).sort((a,b)=>b.value-a.value);
  const top=rows[0]; $('#topCategoryText').textContent=top?`${top.name}最多`:'暂无支出';
  $('#donutPercent').textContent=top&&total?`${Math.round(top.value/total*100)}%`:'0%';
  if(rows.length){let acc=0;const stops=rows.map(r=>{const start=acc;acc+=r.value/total*100;return `${CATEGORY_META[r.name].color} ${start}% ${acc}%`});$('#categoryDonut').style.background=`conic-gradient(${stops.join(',')})`}
  else $('#categoryDonut').style.background='#eceee9';
  $('#categoryList').innerHTML=rows.map(r=>`<div class="category-row"><span class="color-dot" style="background:${CATEGORY_META[r.name].color}"></span><span>${r.name} · ${Math.round(r.value/total*100)}%</span><strong>${money(r.value)}</strong></div>`).join('') || '<div class="empty-inline">本月还没有账单</div>';
}

function renderMembers(items,total){
  const values=state.data.members.map((name,i)=>({name,i,value:sum(items.filter(x=>x.member===name))}));const max=Math.max(...values.map(x=>x.value),1);
  $('#memberList').innerHTML=values.map(x=>`<div class="member-row"><span class="avatar" style="background:${MEMBER_COLORS[x.i%3].bg};color:${MEMBER_COLORS[x.i%3].fg}">${x.name.slice(-1)}</span><div class="member-meta"><p>${x.name}<span>${total?Math.round(x.value/total*100):0}%</span></p><div class="progress"><i style="width:${x.value/max*100}%"></i></div></div><strong class="member-amount">${money(x.value)}</strong></div>`).join('');
}

function expenseHTML(e,ledger=false){
  const meta=CATEGORY_META[e.category]||{bg:'#eee',color:'#777',icon:'•'};
  if(ledger) return `<div class="ledger-item" data-id="${e.id}"><span class="expense-icon" style="background:${meta.bg};color:${meta.color}">${meta.icon}</span><div class="ledger-note"><strong>${escapeHTML(e.note||e.category)}</strong><span>${e.category}</span></div><div class="ledger-cell optional-cell"><span>家庭成员</span><strong>${e.member}</strong></div><div class="ledger-cell optional-cell"><span>日期</span><strong>${shortDate(e.date)}</strong></div><div class="expense-amount"><strong>${money(e.amount_fen)}</strong><span>${e.member}</span></div><button class="edit-btn" aria-label="编辑${escapeHTML(e.note||e.category)}" data-edit="${e.id}">✎</button></div>`;
  return `<div class="expense-item"><span class="expense-icon" style="background:${meta.bg};color:${meta.color}">${meta.icon}</span><div class="expense-main"><strong>${escapeHTML(e.note||e.category)}</strong><p>${e.category} · ${e.member}</p></div><div class="expense-amount"><strong>${money(e.amount_fen)}</strong><span>${shortDate(e.date)}</span></div></div>`;
}
function renderRecent(items){const recent=[...items].sort((a,b)=>b.date.localeCompare(a.date)).slice(0,4);$('#recentList').innerHTML=recent.map(e=>expenseHTML(e)).join('')||'<div class="empty-inline">点击“记一笔”，开始记录这个月。</div>'}

function renderLedger(){
  if(!state.data)return; const q=$('#searchInput').value.trim().toLowerCase(),c=$('#categoryFilter').value,m=$('#memberFilter').value;
  const items=[...expensesForMonth()].filter(e=>(!q||[e.note,e.member,e.category].some(x=>(x||'').toLowerCase().includes(q)))&&(!c||e.category===c)&&(!m||e.member===m)).sort((a,b)=>b.date.localeCompare(a.date)||b.id.localeCompare(a.id));
  $('#filteredTotal').textContent=money(sum(items));
  const groups=Object.groupBy?Object.groupBy(items,e=>e.date):items.reduce((o,e)=>((o[e.date]??=[]).push(e),o),{});
  $('#ledgerList').innerHTML=Object.entries(groups).map(([date,es])=>`<section class="date-group"><div class="date-heading"><span>${shortDate(date)} · ${weekday(date)}</span><span>${es.length} 笔</span></div>${es.map(e=>expenseHTML(e,true)).join('')}</section>`).join('');
  $('#ledgerList').classList.toggle('hidden',!items.length);$('#emptyState').classList.toggle('hidden',!!items.length);
  $$('[data-edit]').forEach(b=>b.addEventListener('click',()=>openModal(b.dataset.edit)));
}

function switchView(view){state.currentView=view;$('#overviewView').classList.toggle('hidden',view!=='overview');$('#ledgerView').classList.toggle('hidden',view!=='ledger');$$('[data-view]').forEach(b=>b.classList.toggle('active',b.dataset.view===view));window.scrollTo({top:0,behavior:'smooth'})}
function openModal(id=''){
  $('#expenseForm').reset();$('#expenseId').value=id;$('#noteCount').textContent='0/30';$$('.category-pill').forEach(x=>x.classList.remove('active'));clearAllErrors();
  const editing=Boolean(id);$('#modalEyebrow').textContent=editing?'修改记录':'新的支出';$('#modalTitle').textContent=editing?'编辑账单':'记一笔';$('#saveExpenseBtn').textContent=editing?'保存修改':'保存账单';$('#deleteExpenseBtn').classList.toggle('hidden',!editing);
  if(editing){const e=state.data.expenses.find(x=>x.id===id);if(!e)return;$('#amountInput').value=(e.amount_fen/100).toFixed(2);$('#dateInput').value=e.date;$('#memberInput').value=e.member;$('#categoryInput').value=e.category;$('#noteInput').value=e.note;$('#noteCount').textContent=`${e.note.length}/30`;$$('.category-pill').forEach(x=>x.classList.toggle('active',x.dataset.category===e.category));}
  else{$('#dateInput').value=state.data.business_date;$('#memberInput').value=state.data.members[0];$('#categoryInput').value='';}
  $('#expenseModal').classList.remove('hidden');document.body.style.overflow='hidden';setTimeout(()=>$('#amountInput').focus(),50);
}
function closeModal(){if($('#expenseModal').classList.contains('hidden'))return;$('#expenseModal').classList.add('hidden');document.body.style.overflow=''}
function setError(field,msg){$(`#${field}Error`).textContent=msg;const el=$(`#${field}Input`);if(el)el.classList.add('invalid')}
function clearError(field){$(`#${field}Error`).textContent='';const el=$(`#${field}Input`);if(el)el.classList.remove('invalid')}
function clearAllErrors(){['amount','date','category','note'].forEach(clearError)}
function saveExpense(ev){
  ev.preventDefault();clearAllErrors();const raw=$('#amountInput').value.trim(),amount=Number(raw),date=$('#dateInput').value,category=$('#categoryInput').value,note=$('#noteInput').value.trim();let valid=true;
  if(!raw||!Number.isFinite(amount)||amount<=0){setError('amount','请输入大于 0 的有效金额');valid=false}else if(!/^\d+(\.\d{1,2})?$/.test(raw)){setError('amount','金额最多保留两位小数');valid=false}else if(amount>9999999.99){setError('amount','单笔金额不能超过 9,999,999.99 元');valid=false}
  if(!date){setError('date','请选择日期');valid=false}else if(date>state.data.business_date){setError('date','不能记录未来的支出');valid=false}
  if(!category){setError('category','请选择一个支出分类');valid=false} if(!valid)return;
  const id=$('#expenseId').value;const entry={id:id||`E${Date.now()}`,date,member:$('#memberInput').value,category,amount_fen:Math.round(amount*100),note};
  if(id){const idx=state.data.expenses.findIndex(x=>x.id===id);state.data.expenses[idx]=entry}else state.data.expenses.push(entry);
  state.selectedMonth=monthKey(date);saveData();renderAll();closeModal();showToast(id?'账单已修改':'记好了，账单已保存');
}
function deleteExpense(){const id=$('#expenseId').value;if(!id)return;if(!confirm('确定删除这笔账单吗？删除后无法恢复。'))return;state.data.expenses=state.data.expenses.filter(x=>x.id!==id);saveData();renderAll();closeModal();showToast('账单已删除')}
let toastTimer;function showToast(msg){clearTimeout(toastTimer);$('#toast p').textContent=msg;$('#toast').classList.add('show');toastTimer=setTimeout(()=>$('#toast').classList.remove('show'),2400)}
function escapeHTML(str=''){return str.replace(/[&<>'"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]))}
init();
