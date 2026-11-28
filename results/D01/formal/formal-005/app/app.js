const STORE_KEY = 'hejia-expenses-v1';
const SETTINGS_KEY = 'hejia-settings-v1';
const CAT_META = {
  '餐饮': { color: '#e68467', bg: '#f9e8e1', icon: '♨' },
  '日用': { color: '#6f9c8c', bg: '#e6f0eb', icon: '▣' },
  '交通': { color: '#e1b34e', bg: '#f8efd8', icon: '➜' },
  '教育': { color: '#7e86aa', bg: '#ebecf4', icon: '▤' },
  '健康': { color: '#d78086', bg: '#f7e7e8', icon: '✚' },
  '居住': { color: '#668b9a', bg: '#e5eef1', icon: '⌂' }
};
const MEMBER_COLORS = ['#547c6d', '#de8c70', '#d8aa45', '#7884aa'];
const state = { data: null, month: '', view: 'overview', filters: { q: '', month: '', member: '', category: '' } };
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];

async function init() {
  let saved;
  try { saved = JSON.parse(localStorage.getItem(STORE_KEY)); } catch (_) {}
  if (saved?.expenses && saved?.members) state.data = saved;
  else {
    try { state.data = await fetch('fixture.json').then(r => { if (!r.ok) throw Error(); return r.json(); }); }
    catch (_) { state.data = { business_date: new Date().toISOString().slice(0,10), members:['我'], categories:Object.keys(CAT_META), expenses:[] }; }
    persist();
  }
  const latestMonth = state.data.business_date?.slice(0,7) || new Date().toISOString().slice(0,7);
  state.month = latestMonth;
  state.filters.month = '';
  const hour = new Date().getHours();
  $('#greetingText').textContent = `${hour < 11 ? '早上好' : hour < 14 ? '中午好' : hour < 18 ? '下午好' : '晚上好'}，${state.data.members[0]}`;
  bindEvents();
  populateControls();
  renderAll();
}
function persist(){ localStorage.setItem(STORE_KEY, JSON.stringify(state.data)); }
function money(fen, withSymbol=true){ return (withSymbol?'¥':'') + (fen/100).toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2}); }
function monthText(m){ const [y,mo]=m.split('-'); return `${y}年${Number(mo)}月`; }
function dateText(d){ const x=new Date(d+'T00:00:00'); return `${x.getMonth()+1}月${x.getDate()}日`; }
function weekday(d){ return '周'+'日一二三四五六'[new Date(d+'T00:00:00').getDay()]; }
function initials(name){ return name.slice(-1); }
function memberColor(name){ return MEMBER_COLORS[Math.max(0,state.data.members.indexOf(name))%MEMBER_COLORS.length]; }
function expensesForMonth(m){ return state.data.expenses.filter(e=>e.date.startsWith(m)); }
function sum(list){ return list.reduce((a,e)=>a+e.amount_fen,0); }
function escapeHTML(s=''){ return String(s).replace(/[&<>'"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c])); }
function previousMonth(m){ const [y,mo]=m.split('-').map(Number); const d=new Date(y,mo-2,1); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`; }
function nextMonth(m){ const [y,mo]=m.split('-').map(Number); const d=new Date(y,mo,1); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`; }

function populateControls(){
  $('#filterMember').innerHTML='<option value="">全部成员</option>'+state.data.members.map(x=>`<option>${escapeHTML(x)}</option>`).join('');
  $('#filterCategory').innerHTML='<option value="">全部类别</option>'+state.data.categories.map(x=>`<option>${escapeHTML(x)}</option>`).join('');
  $('#memberInput').innerHTML=state.data.members.map(x=>`<option>${escapeHTML(x)}</option>`).join('');
  const months=[...new Set(state.data.expenses.map(e=>e.date.slice(0,7)))].sort().reverse();
  $('#filterMonth').innerHTML='<option value="">全部月份</option>'+months.map(x=>`<option value="${x}">${monthText(x)}</option>`).join('');
  $('#filterMonth').value=state.filters.month;
  $('#filterMember').value=state.filters.member;
  $('#filterCategory').value=state.filters.category;
  $('#categoryOptions').innerHTML=state.data.categories.map((x,i)=>`<label class="category-choice"><input type="radio" name="category" value="${escapeHTML(x)}"><span><i class="cat-emoji">${CAT_META[x]?.icon||'•'}</i>${escapeHTML(x)}</span></label>`).join('');
  $('#sideAvatars').innerHTML=state.data.members.map(n=>`<span class="mini-avatar" style="background:${memberColor(n)}">${initials(n)}</span>`).join('');
  $('#sideCount').textContent=`${state.data.members.length} 位成员`;
}
function renderAll(){ renderOverview(); renderBills(); }
function renderOverview(){
  const items=expensesForMonth(state.month).sort((a,b)=>b.date.localeCompare(a.date));
  const total=sum(items), prev=sum(expensesForMonth(previousMonth(state.month)));
  $('#monthLabel').textContent=monthText(state.month); $('#monthPicker').value=state.month;
  $('#totalAmount').textContent=money(total); $('#billCount').textContent=`${items.length} 笔`;
  let compare='暂无上月数据可比较';
  if(prev){ const diff=(total-prev)/prev*100; compare=diff===0?'与上月持平':`比上月 <strong class="${diff<0?'down':''}">${diff>0?'↑':'↓'} ${Math.abs(diff).toFixed(1)}%</strong>`; }
  $('#comparisonText').innerHTML=compare;
  const catStats=state.data.categories.map((name,i)=>({name,color:CAT_META[name]?.color||MEMBER_COLORS[i%4],amount:sum(items.filter(e=>e.category===name))})).filter(x=>x.amount>0).sort((a,b)=>b.amount-a.amount);
  renderCategory(catStats,total); renderMembers(items,total); renderInsight(catStats,items,total);
  $('#recentList').innerHTML=items.length?items.slice(0,5).map(expenseRow).join(''):`<div class="empty-state"><span>☕</span>这个月还没有账单，记下第一笔吧</div>`;
}
function renderCategory(stats,total){
  const colors=stats.map(x=>x.color); let cursor=0;
  const stops=stats.map(x=>{const start=cursor;cursor+=x.amount/total*100;return `${x.color} ${start}% ${cursor}%`;});
  $('#categoryDonut').style.background=stops.length?`conic-gradient(${stops.join(',')})`:'#efede7';
  $('#donutPercent').textContent=stats.length?`${Math.round(stats[0].amount/total*100)}%`:'0%';
  $('#categoryList').innerHTML=stats.length?stats.slice(0,5).map(x=>`<div class="category-row"><i class="color-dot" style="background:${x.color}"></i><div class="cat-info"><span>${x.name}</span><span>${Math.round(x.amount/total*100)}%</span></div><b>${money(x.amount)}</b><div class="bar"><i style="width:${x.amount/stats[0].amount*100}%;background:${x.color}"></i></div></div>`).join(''):'<div class="empty-state">暂无分类数据</div>';
}
function renderMembers(items,total){
  const rows=state.data.members.map(name=>({name,items:items.filter(e=>e.member===name)})).map(x=>({...x,amount:sum(x.items)})).sort((a,b)=>b.amount-a.amount);
  $('#memberList').innerHTML=rows.map(x=>`<div class="member-row"><span class="member-avatar" style="background:${memberColor(x.name)}">${initials(x.name)}</span><div class="member-detail"><b>${x.name}</b><span>${x.items.length} 笔支出</span></div><div class="member-amount"><b>${money(x.amount)}</b><span>占 ${total?Math.round(x.amount/total*100):0}%</span></div></div>`).join('');
}
function renderInsight(stats,items,total){
  if(!items.length){ $('#insightMain').innerHTML='新的一个月，从第一笔开始。'; $('#insightSub').textContent='记账不用很复杂，花几秒记下就好。'; return; }
  const top=stats[0]; const biggest=[...items].sort((a,b)=>b.amount_fen-a.amount_fen)[0];
  $('#insightMain').innerHTML=`本月花得最多的是<strong>${top.name}</strong>，共 ${money(top.amount)}。`;
  $('#insightSub').textContent=`最大一笔是${biggest.member}的“${biggest.note||biggest.category}” ${money(biggest.amount_fen)}，占本月支出的 ${Math.round(biggest.amount_fen/total*100)}%。`;
}
function expenseRow(e){ const m=CAT_META[e.category]||{color:'#668b9a',bg:'#e5eef1',icon:'•'}; return `<div class="expense-row"><span class="expense-icon" style="color:${m.color};background:${m.bg}">${m.icon}</span><div class="expense-main"><b>${escapeHTML(e.note||e.category)}</b><span>${e.category} · ${dateText(e.date)}</span></div><span class="expense-member">${escapeHTML(e.member)}</span><span class="expense-amount">${money(e.amount_fen)}</span></div>`; }

function renderBills(){
  const f=state.filters; let items=[...state.data.expenses];
  if(f.q){const q=f.q.toLowerCase();items=items.filter(e=>[e.note,e.member,e.category].some(x=>(x||'').toLowerCase().includes(q)));}
  if(f.month)items=items.filter(e=>e.date.startsWith(f.month)); if(f.member)items=items.filter(e=>e.member===f.member); if(f.category)items=items.filter(e=>e.category===f.category);
  items.sort((a,b)=>b.date.localeCompare(a.date)||b.id.localeCompare(a.id));
  $('#resultCount').textContent=`共 ${items.length} 笔`; $('#resultTotal').textContent=`合计 ${money(sum(items))}`;
  const groups=Object.groupBy?Object.groupBy(items,e=>e.date):items.reduce((a,e)=>((a[e.date]??=[]).push(e),a),{});
  $('#billGroups').innerHTML=items.length?Object.entries(groups).map(([date,list])=>`<section class="bill-group"><div class="bill-date"><b>${dateText(date)} ${weekday(date)}</b><span>${list.length} 笔 · ${money(sum(list))}</span></div>${list.map(e=>{const m=CAT_META[e.category]||{color:'#668b9a',bg:'#e5eef1',icon:'•'};return `<div class="expense-row bill-item"><span class="expense-icon" style="color:${m.color};background:${m.bg}">${m.icon}</span><div class="expense-main"><b>${escapeHTML(e.note||e.category)}</b><span>${e.category}</span></div><span class="expense-member">${escapeHTML(e.member)}</span><span class="expense-amount">${money(e.amount_fen)}</span><button class="edit-btn" data-edit="${e.id}" aria-label="修改账单">✎</button></div>`}).join('')}</section>`).join(''):`<div class="empty-state"><span>⌕</span>没有找到符合条件的账单</div>`;
}
function setView(view){ state.view=view; $$('.view').forEach(x=>x.classList.toggle('active',x.id===view+'View')); $$('[data-view]').forEach(x=>x.classList.toggle('active',x.dataset.view===view)); window.scrollTo({top:0,behavior:'smooth'}); }
function openModal(id){
  const e=id?state.data.expenses.find(x=>x.id===id):null; $('#editId').value=e?.id||''; $('#modalTitle').textContent=e?'修改这笔支出':'记一笔支出';
  $('#amountInput').value=e?(e.amount_fen/100).toFixed(2):''; $('#dateInput').value=e?.date||state.data.business_date; $('#memberInput').value=e?.member||state.data.members[0]; $('#noteInput').value=e?.note||'';
  $$('[name="category"]').forEach(x=>x.checked=x.value===(e?.category||'')); $('#amountError').textContent=''; $('#categoryError').textContent='';
  $('#expenseModal').classList.add('open'); $('#expenseModal').setAttribute('aria-hidden','false'); setTimeout(()=>$('#amountInput').focus(),100);
}
function closeModal(){ $('#expenseModal').classList.remove('open'); $('#expenseModal').setAttribute('aria-hidden','true'); }
function saveExpense(ev){
  ev.preventDefault(); const raw=$('#amountInput').value.trim(); const amount=Number(raw); const cat=$('[name="category"]:checked')?.value;
  let valid=true; if(!/^\d+(\.\d{1,2})?$/.test(raw)||!Number.isFinite(amount)||amount<=0||amount>9999999.99){$('#amountError').textContent='请输入大于 0 的有效金额（最多两位小数）';valid=false;}else $('#amountError').textContent='';
  if(!cat){$('#categoryError').textContent='请选择一个支出类别';valid=false;}else $('#categoryError').textContent=''; if(!$('#dateInput').value){valid=false;showToast('请选择日期');} if(!valid)return;
  const id=$('#editId').value; const record={id:id||`E${Date.now()}`,date:$('#dateInput').value,member:$('#memberInput').value,category:cat,amount_fen:Math.round(amount*100),note:$('#noteInput').value.trim()};
  if(id){ const i=state.data.expenses.findIndex(e=>e.id===id); state.data.expenses[i]=record; } else state.data.expenses.push(record);
  persist(); populateControls(); renderAll(); closeModal(); showToast(id?'账单已修改':'已记下这笔支出');
}
let toastTimer; function showToast(msg){const t=$('#toast');t.textContent=msg;t.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>t.classList.remove('show'),2200);}
function bindEvents(){
  document.addEventListener('click',e=>{const view=e.target.closest('[data-view]')?.dataset.view;if(view)setView(view);const link=e.target.closest('[data-view-link]')?.dataset.viewLink;if(link)setView(link);if(e.target.closest('[data-action="add"]'))openModal();const edit=e.target.closest('[data-edit]')?.dataset.edit;if(edit)openModal(edit);});
  $('#prevMonth').onclick=()=>{state.month=previousMonth(state.month);renderOverview()}; $('#nextMonth').onclick=()=>{state.month=nextMonth(state.month);renderOverview()};
  $('#monthLabel').onclick=()=>{ const picker=$('#monthPicker'); if(picker.showPicker) picker.showPicker(); else picker.click(); }; $('#monthPicker').onchange=e=>{if(e.target.value){state.month=e.target.value;renderOverview()}};
  $('#closeModal').onclick=closeModal; $('#cancelModal').onclick=closeModal; $('#expenseModal').onclick=e=>{if(e.target===e.currentTarget)closeModal()}; $('#expenseForm').onsubmit=saveExpense;
  document.addEventListener('keydown',e=>{if(e.key==='Escape')closeModal()});
  $('#searchInput').oninput=e=>{state.filters.q=e.target.value.trim();renderBills()};
  [['filterMonth','month'],['filterMember','member'],['filterCategory','category']].forEach(([id,key])=>$('#'+id).onchange=e=>{state.filters[key]=e.target.value;renderBills()});
  $('#clearFilters').onclick=()=>{state.filters={q:'',month:'',member:'',category:''};$('#searchInput').value='';$('#filterMonth').value='';$('#filterMember').value='';$('#filterCategory').value='';renderBills()};
}
init();
