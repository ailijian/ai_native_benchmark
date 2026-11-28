const STORAGE_KEY = 'little-home-ledger-v1';

const CATEGORY_META = {
  '餐饮': { icon: '🥢', color: '#df835b', soft: '#f9eae2' },
  '日用': { icon: '🧺', color: '#9b8664', soft: '#f0ece4' },
  '交通': { icon: '🚙', color: '#5f8caf', soft: '#e7f0f5' },
  '教育': { icon: '📚', color: '#7a70a7', soft: '#ece9f5' },
  '健康': { icon: '✚', color: '#c56f75', soft: '#f6e7e8' },
  '居住': { icon: '⌂', color: '#4d9274', soft: '#e4f1eb' }
};
const MEMBER_COLORS = ['#d87855', '#477c70', '#7c70a2', '#b58c48'];
const state = { data: null, selectedMonth: '', view: 'overview', editingId: null };
const $ = (id) => document.getElementById(id);

async function init() {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved) {
    try { state.data = JSON.parse(saved); } catch (_) { localStorage.removeItem(STORAGE_KEY); }
  }
  if (!state.data) {
    try {
      const response = await fetch('fixture.json');
      if (!response.ok) throw new Error('无法读取初始数据');
      state.data = await response.json();
      persist();
    } catch (error) {
      document.body.innerHTML = '<div style="padding:40px;font-family:sans-serif"><h2>账本暂时打不开</h2><p>请从项目目录启动本地服务器后再访问。</p></div>';
      return;
    }
  }
  state.selectedMonth = state.data.business_date.slice(0, 7);
  buildStaticOptions();
  bindEvents();
  renderAll();
}

function persist() { localStorage.setItem(STORAGE_KEY, JSON.stringify(state.data)); }
function fen(amount) { return `¥${(amount / 100).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`; }
function plainAmount(amount) { return (amount / 100).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
function monthText(month) { const [y,m] = month.split('-'); return `${y} 年 ${Number(m)} 月`; }
function dateText(date) { const d = new Date(`${date}T00:00:00`); return `${d.getMonth()+1}月${d.getDate()}日`; }
function fullDateText(date) { const d = new Date(`${date}T00:00:00`); const days=['日','一','二','三','四','五','六']; return `${d.getMonth()+1}月${d.getDate()}日 · 周${days[d.getDay()]}`; }
function memberColor(name) { return MEMBER_COLORS[Math.max(0, state.data.members.indexOf(name)) % MEMBER_COLORS.length]; }
function sum(items) { return items.reduce((total, item) => total + item.amount_fen, 0); }
function monthExpenses(month) { return state.data.expenses.filter(e => e.date.startsWith(month)); }
function shiftMonth(month, delta) { const [y,m] = month.split('-').map(Number); const d = new Date(y, m - 1 + delta, 1); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`; }
function escapeHtml(text='') { const el = document.createElement('div'); el.textContent = text; return el.innerHTML; }

function buildStaticOptions() {
  $('sidebarAvatars').innerHTML = state.data.members.map((m,i)=>`<span class="avatar" style="background:${MEMBER_COLORS[i%MEMBER_COLORS.length]}">${escapeHtml(m[0])}</span>`).join('');
  $('sidebarCount').textContent = `${state.data.members.length} 位成员`;
  $('categoryOptions').innerHTML = state.data.categories.map(name => `<button type="button" class="choice-btn" data-value="${name}"><span>${(CATEGORY_META[name]||{icon:'•'}).icon}</span><span>${name}</span></button>`).join('');
  $('memberOptions').innerHTML = state.data.members.map((name,i) => `<button type="button" class="choice-btn" data-value="${name}"><span style="background:${MEMBER_COLORS[i%MEMBER_COLORS.length]}">${name[0]}</span><span>${name}</span></button>`).join('');
  $('filterMember').innerHTML += state.data.members.map(m=>`<option>${m}</option>`).join('');
  $('filterCategory').innerHTML += state.data.categories.map(c=>`<option>${c}</option>`).join('');
  refreshMonthFilter();
}

function refreshMonthFilter() {
  const current = $('filterMonth').value;
  const months = [...new Set(state.data.expenses.map(e=>e.date.slice(0,7)).concat(state.data.business_date.slice(0,7)))].sort().reverse();
  $('filterMonth').innerHTML = '<option value="">全部月份</option>' + months.map(m=>`<option value="${m}">${monthText(m)}</option>`).join('');
  if (months.includes(current)) $('filterMonth').value = current;
}

function renderAll() { renderOverview(); renderLedger(); }

function renderOverview() {
  const items = monthExpenses(state.selectedMonth).sort((a,b)=>b.date.localeCompare(a.date));
  const total = sum(items);
  const currentMonth = state.data.business_date.slice(0,7);
  $('monthLabel').textContent = monthText(state.selectedMonth);
  $('monthStatus').textContent = state.selectedMonth === currentMonth ? '本月' : state.selectedMonth < currentMonth ? '历史月份' : '未来月份';
  $('totalAmount').textContent = plainAmount(total);
  const prevTotal = sum(monthExpenses(shiftMonth(state.selectedMonth,-1)));
  let comparison = '这是这个月记录的全部家庭支出';
  if (prevTotal > 0 && total > 0) {
    const diff = total - prevTotal;
    const pct = Math.abs(diff / prevTotal * 100).toFixed(0);
    comparison = diff === 0 ? '与上月支出持平' : `比上月${diff > 0 ? '多' : '少'} <strong>${fen(Math.abs(diff))}</strong> · ${pct}%`;
  } else if (!total) comparison = '这个月还没有记录支出';
  $('comparisonText').innerHTML = comparison;

  const categoryData = state.data.categories.map(name=>({name,total:sum(items.filter(e=>e.category===name))})).filter(x=>x.total).sort((a,b)=>b.total-a.total);
  $('categoryCount').textContent = `${categoryData.length} 个类别`;
  const max = categoryData[0]?.total || 1;
  $('categoryChart').innerHTML = categoryData.length ? categoryData.map(c=>{
    const meta=CATEGORY_META[c.name]||{icon:'•',color:'#668',soft:'#eee'};
    return `<div class="category-row"><span class="category-name"><i class="category-icon" style="color:${meta.color};background:${meta.soft}">${meta.icon}</i>${c.name}</span><div class="bar-track"><div class="bar-fill" style="width:${c.total/max*100}%;background:${meta.color}"></div></div><strong class="category-amount">${fen(c.total)}</strong></div>`;
  }).join('') : emptyHtml();

  $('memberStats').innerHTML = state.data.members.map((name,i)=>{
    const memberItems=items.filter(e=>e.member===name), amount=sum(memberItems), percent=total?Math.round(amount/total*100):0;
    return `<div class="member-stat"><span class="avatar" style="background:${MEMBER_COLORS[i%MEMBER_COLORS.length]}">${name[0]}</span><div><strong>${name}</strong><small>${memberItems.length} 笔 · ${percent}%</small></div><strong>${fen(amount)}</strong></div>`;
  }).join('');
  $('recentSubtitle').textContent = `${monthText(state.selectedMonth)}的最新记录`;
  $('recentList').innerHTML = items.length ? items.slice(0,5).map(expenseItemHtml).join('') : emptyHtml();
  bindExpenseButtons($('recentList'));
}

function expenseItemHtml(e, showFullDate=false) {
  const meta=CATEGORY_META[e.category]||{icon:'•',color:'#668',soft:'#eee'};
  return `<button class="expense-item" data-id="${e.id}"><span class="expense-icon" style="color:${meta.color};background:${meta.soft}">${meta.icon}</span><span class="expense-main"><strong>${escapeHtml(e.note || e.category)}</strong><small>${e.category} · ${e.member}</small></span><strong class="expense-price">-${fen(e.amount_fen)}<small>${showFullDate?fullDateText(e.date):dateText(e.date)}</small></strong></button>`;
}
function emptyHtml() { return $('emptyTemplate').innerHTML; }

function renderLedger() {
  const query=$('searchInput').value.trim().toLowerCase(), month=$('filterMonth').value, member=$('filterMember').value, category=$('filterCategory').value;
  const items=state.data.expenses.filter(e=>(!query||`${e.note} ${e.category} ${e.member} ${e.date}`.toLowerCase().includes(query))&&(!month||e.date.startsWith(month))&&(!member||e.member===member)&&(!category||e.category===category)).sort((a,b)=>b.date.localeCompare(a.date)||b.id.localeCompare(a.id));
  $('resultCount').textContent=items.length; $('resultTotal').textContent=`合计 ${fen(sum(items))}`;
  let lastMonth='';
  $('ledgerList').innerHTML=items.length?items.map(e=>{const m=e.date.slice(0,7); const head=m!==lastMonth?`<div class="date-divider">${monthText(m)}</div>`:''; lastMonth=m; return head+expenseItemHtml(e,true)}).join(''):emptyHtml();
  bindExpenseButtons($('ledgerList'));
}

function bindExpenseButtons(root) { root.querySelectorAll('.expense-item').forEach(btn=>btn.addEventListener('click',()=>openModal(btn.dataset.id))); }

function setView(view) {
  state.view=view;
  document.querySelectorAll('.view').forEach(v=>v.classList.toggle('active',v.id===`${view}View`));
  document.querySelectorAll('[data-view]').forEach(b=>b.classList.toggle('active',b.dataset.view===view));
  $('pageTitle').textContent=view==='overview'?'月度概览':'全部账单'; $('pageEyebrow').textContent=view==='overview'?'家庭账本':'历史查找';
  if(view==='ledger'){renderLedger(); setTimeout(()=>$('searchInput').focus({preventScroll:true}),50)}
  window.scrollTo({top:0,behavior:'smooth'});
}

function openModal(id=null) {
  state.editingId=id; clearErrors();
  const editing=state.data.expenses.find(e=>e.id===id);
  $('modalTitle').textContent=editing?'修改账单':'记一笔'; $('expenseId').value=id||'';
  $('amountInput').value=editing?(editing.amount_fen/100).toFixed(2):'';
  $('dateInput').value=editing?editing.date:state.data.business_date; $('noteInput').value=editing?.note||'';
  setChoice('categoryOptions',editing?.category||''); setChoice('memberOptions',editing?.member||state.data.members[0]);
  $('deleteExpense').classList.toggle('hidden',!editing);
  $('expenseModal').classList.add('open'); $('expenseModal').setAttribute('aria-hidden','false'); document.body.style.overflow='hidden';
  setTimeout(()=>$('amountInput').focus(),180);
}
function closeModal() { $('expenseModal').classList.remove('open'); $('expenseModal').setAttribute('aria-hidden','true'); $('deleteConfirm').classList.remove('open'); document.body.style.overflow=''; }
function setChoice(containerId,value) { $(containerId).querySelectorAll('.choice-btn').forEach(b=>b.classList.toggle('selected',b.dataset.value===value)); }
function selectedChoice(containerId) { return $(containerId).querySelector('.selected')?.dataset.value||''; }
function clearErrors() { ['amountError','categoryError','memberError','dateError'].forEach(id=>$(id).textContent=''); }

function saveExpense(event) {
  event.preventDefault(); clearErrors();
  const raw=$('amountInput').value.trim(), category=selectedChoice('categoryOptions'), member=selectedChoice('memberOptions'), date=$('dateInput').value;
  let valid=true;
  if(!/^\d+(\.\d{1,2})?$/.test(raw)||Number(raw)<=0){$('amountError').textContent='请输入大于 0 的金额，最多保留两位小数';valid=false}
  else if(Number(raw)>9999999){$('amountError').textContent='单笔金额不能超过 9,999,999 元';valid=false}
  if(!category){$('categoryError').textContent='请选择支出类别';valid=false} if(!member){$('memberError').textContent='请选择家庭成员';valid=false}
  if(!date){$('dateError').textContent='请选择日期';valid=false} else if(date>'2099-12-31'||date<'2000-01-01'){$('dateError').textContent='请选择 2000 至 2099 年之间的日期';valid=false}
  if(!valid)return;
  const entry={id:state.editingId||`E${Date.now()}`,date,member,category,amount_fen:Math.round(Number(raw)*100),note:$('noteInput').value.trim()};
  if(state.editingId){const index=state.data.expenses.findIndex(e=>e.id===state.editingId);state.data.expenses[index]=entry}else state.data.expenses.push(entry);
  state.selectedMonth=date.slice(0,7); persist(); refreshMonthFilter(); renderAll(); closeModal(); showToast(state.editingId?'账单已修改':'已记下这笔支出');
}

function deleteExpense() {
  if(!state.editingId)return;
  state.data.expenses=state.data.expenses.filter(e=>e.id!==state.editingId); persist(); refreshMonthFilter(); renderAll(); closeModal(); showToast('账单已删除');
}
let toastTimer;
function showToast(message){clearTimeout(toastTimer);$('toast').textContent=`✓  ${message}`;$('toast').classList.add('show');toastTimer=setTimeout(()=>$('toast').classList.remove('show'),2200)}

function bindEvents() {
  document.querySelectorAll('[data-view]').forEach(b=>b.addEventListener('click',()=>setView(b.dataset.view)));
  $('addExpenseBtn').addEventListener('click',()=>openModal()); $('mobileAddBtn').addEventListener('click',()=>openModal());
  $('mobileSearchBtn').addEventListener('click',()=>setView('ledger')); $('viewAllBtn').addEventListener('click',()=>setView('ledger'));
  $('prevMonth').addEventListener('click',()=>{state.selectedMonth=shiftMonth(state.selectedMonth,-1);renderOverview()});
  $('nextMonth').addEventListener('click',()=>{state.selectedMonth=shiftMonth(state.selectedMonth,1);renderOverview()});
  ['searchInput','filterMonth','filterMember','filterCategory'].forEach(id=>$(id).addEventListener(id==='searchInput'?'input':'change',renderLedger));
  $('clearSearch').addEventListener('click',()=>{$('searchInput').value='';renderLedger();$('searchInput').focus()});
  ['categoryOptions','memberOptions'].forEach(id=>$(id).addEventListener('click',e=>{const b=e.target.closest('.choice-btn');if(b)setChoice(id,b.dataset.value)}));
  $('amountInput').addEventListener('input',e=>{let v=e.target.value.replace(/[^\d.]/g,'');const parts=v.split('.');if(parts.length>2)v=parts.shift()+'.'+parts.join('');if(v.includes('.')){const [a,b]=v.split('.');v=a+'.'+b.slice(0,2)}e.target.value=v});
  $('expenseForm').addEventListener('submit',saveExpense); $('closeModal').addEventListener('click',closeModal); $('cancelModal').addEventListener('click',closeModal);
  $('expenseModal').addEventListener('click',e=>{if(e.target===$('expenseModal'))closeModal()});
  $('deleteExpense').addEventListener('click',()=>{$('deleteConfirm').classList.add('open');$('deleteConfirm').setAttribute('aria-hidden','false')});
  $('cancelDelete').addEventListener('click',()=>{$('deleteConfirm').classList.remove('open');$('deleteConfirm').setAttribute('aria-hidden','true')}); $('confirmDelete').addEventListener('click',deleteExpense);
  document.addEventListener('keydown',e=>{if(e.key==='Escape'){if($('deleteConfirm').classList.contains('open'))$('cancelDelete').click();else if($('expenseModal').classList.contains('open'))closeModal()}});
}

init();
