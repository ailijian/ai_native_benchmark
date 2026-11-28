const STORAGE_KEY = 'xiaoman-ledger-v1';
const COLORS = ['#3f7b5d','#e69a58','#6d96a8','#8c7ca7','#cf6e63','#b7a45d'];
const CATEGORY_META = {
  '餐饮': { cls: 'cat-food', icon: 'utensils' }, '日用': { cls: 'cat-daily', icon: 'bag' },
  '交通': { cls: 'cat-transport', icon: 'car' }, '教育': { cls: 'cat-education', icon: 'book' },
  '健康': { cls: 'cat-health', icon: 'heart' }, '居住': { cls: 'cat-home', icon: 'home' }
};
const ICONS = {
  home:'<path d="M3 10.5 12 3l9 7.5"/><path d="M5.5 9v11h13V9M9 20v-6h6v6"/>',
  receipt:'<path d="M6 3h12v18l-3-2-3 2-3-2-3 2V3Z"/><path d="M9 8h6M9 12h6"/>',
  'chevron-left':'<path d="m15 18-6-6 6-6"/>','chevron-right':'<path d="m9 18 6-6-6-6"/>','chevron-down':'<path d="m6 9 6 6 6-6"/>',
  'arrow-right':'<path d="M5 12h14m-6-6 6 6-6 6"/>',search:'<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
  calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/>',tag:'<path d="M20 13 13 20 4 11V4h7l9 9Z"/><circle cx="8.5" cy="8.5" r="1"/>',
  user:'<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',edit:'<path d="m4 20 4.5-1L19 8.5 15.5 5 5 15.5 4 20Z"/><path d="m13.5 7 3.5 3.5"/>',
  utensils:'<path d="M7 3v7M4 3v4a3 3 0 0 0 6 0V3M7 10v11M15 3v18M15 3c4 2 5 7 0 9"/>',
  bag:'<path d="M5 8h14l-1 13H6L5 8Z"/><path d="M9 9V6a3 3 0 0 1 6 0v3"/>',car:'<path d="m5 17-2-2 2-7h14l2 7-2 2H5Z"/><path d="M5 17v3M19 17v3M7 13h.01M17 13h.01"/>',
  book:'<path d="M4 5a4 4 0 0 1 4-2h4v17H8a4 4 0 0 0-4 2V5ZM20 5a4 4 0 0 0-4-2h-4v17h4a4 4 0 0 1 4 2V5Z"/>',
  heart:'<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1.1L12 21l7.8-7.5 1.1-1.1a5.5 5.5 0 0 0-.1-7.8Z"/>'
};
const iconSvg = name => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ICONS.home}</svg>`;
document.querySelectorAll('[data-icon]').forEach(el => el.innerHTML = iconSvg(el.dataset.icon));

let data, selectedMonth, filters = { month: '', category: '', member: '', search: '' }, selectedCategory = '';
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const fen = n => `¥${(n / 100).toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2})}`;
const amountOnly = n => (n / 100).toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2});
const monthKey = d => d.slice(0,7);
const monthText = m => `${m.slice(0,4)}年${Number(m.slice(5))}月`;
const formatDate = d => { const date = new Date(d+'T00:00:00'); return `${date.getMonth()+1}月${date.getDate()}日 · ${['周日','周一','周二','周三','周四','周五','周六'][date.getDay()]}` };
const sum = arr => arr.reduce((a,b)=>a+b.amount_fen,0);
const byDate = (a,b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id);

async function init(){
  const saved = localStorage.getItem(STORAGE_KEY);
  if(saved){ try{ data=JSON.parse(saved); }catch(e){ localStorage.removeItem(STORAGE_KEY); } }
  if(!data){
    try{ data=await fetch('fixture.json').then(r=>r.json()); }
    catch(e){ data={business_date:new Date().toISOString().slice(0,10),currency:'CNY',members:['我'],categories:Object.keys(CATEGORY_META),expenses:[]}; }
    persist();
  }
  selectedMonth=monthKey(data.business_date); filters.month=selectedMonth;
  setupStatic(); renderAll();
}
function persist(){ localStorage.setItem(STORAGE_KEY,JSON.stringify(data)); }
function setupStatic(){
  const hour=new Date().getHours(); $('#greeting').textContent=hour<11?'早上好':hour<18?'下午好':'晚上好';
  $('#familyCount').textContent=`${data.members.length} 位成员`;
  $('#avatarStack').innerHTML=data.members.map((m,i)=>`<span class="avatar a${i%3}">${m[0]}</span>`).join('');
  $('#memberInput').innerHTML=data.members.map(m=>`<option>${m}</option>`).join('');
  $('#categoryPicker').innerHTML=data.categories.map((c,i)=>categoryOption(c,i)).join('');
  $$('.category-option').forEach(b=>b.onclick=()=>selectCategory(b.dataset.category));
  $$('[data-page]').forEach(b=>b.onclick=()=>showPage(b.dataset.page));
  $$('[data-go-ledger]').forEach(b=>b.onclick=()=>showPage('ledger'));
  $$('[data-open-entry]').forEach(b=>b.onclick=()=>openEntry());
  $$('[data-close-modal]').forEach(b=>b.onclick=closeEntry);
  $('#entryModal').addEventListener('click',e=>{if(e.target===$('#entryModal'))closeEntry()});
  $('#entryForm').onsubmit=saveEntry; $('#deleteEntry').onclick=deleteEntry;
  $('#amountInput').oninput=()=>{$('.amount-field').classList.remove('error');$('#amountError').textContent=''};
  $('#prevMonth').onclick=()=>moveMonth(-1); $('#nextMonth').onclick=()=>moveMonth(1);
  $('#monthLabel').onclick=e=>openPopover(e.currentTarget,availableMonths(),selectedMonth,m=>{selectedMonth=m;filters.month=m;renderAll()});
  $('#searchInput').oninput=e=>{filters.search=e.target.value.trim();renderLedger()};
  $('#filterMonth').onclick=e=>openPopover(e.currentTarget,[{value:'',label:'全部月份'},...availableMonths()],filters.month,m=>{filters.month=m;renderLedger()});
  $('#filterCategory').onclick=e=>openPopover(e.currentTarget,[{value:'',label:'全部分类'},...data.categories.map(c=>({value:c,label:c}))],filters.category,c=>{filters.category=c;renderLedger()});
  $('#filterMember').onclick=e=>openPopover(e.currentTarget,[{value:'',label:'全部成员'},...data.members.map(m=>({value:m,label:m}))],filters.member,m=>{filters.member=m;renderLedger()});
  $('#clearFilters').onclick=()=>{filters={month:'',category:'',member:'',search:''};$('#searchInput').value='';renderLedger()};
  document.addEventListener('keydown',e=>{if(e.key==='Escape'){closeEntry();closePopover()} if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='n'){e.preventDefault();openEntry()}});
  document.addEventListener('click',e=>{if(!e.target.closest('.popover')&&!e.target.closest('.filter-button')&&!e.target.closest('.month-label'))closePopover()});
}
function categoryOption(c,i){const meta=CATEGORY_META[c]||CATEGORY_META['日用'];return `<button type="button" class="category-option" data-category="${c}"><span class="category-icon ${meta.cls}">${iconSvg(meta.icon)}</span><span>${c}</span></button>`}
function availableMonths(){return [...new Set(data.expenses.map(x=>monthKey(x.date)).concat(monthKey(data.business_date)))].sort().reverse().map(m=>({value:m,label:monthText(m)}))}
function moveMonth(n){const d=new Date(selectedMonth+'-01T00:00:00');d.setMonth(d.getMonth()+n);const next=d.toISOString().slice(0,7);const max=monthKey(data.business_date);if(next>max)return;selectedMonth=next;filters.month=next;renderAll()}
function renderAll(){renderOverview();renderLedger()}
function renderOverview(){
  $('#monthLabel').innerHTML=`${monthText(selectedMonth)} ${iconSvg('chevron-down')}`;
  const current=data.expenses.filter(x=>monthKey(x.date)===selectedMonth), total=sum(current);
  $('#monthTotal').textContent=amountOnly(total); $('#nextMonth').disabled=selectedMonth>=monthKey(data.business_date);
  const d=new Date(selectedMonth+'-01T00:00:00');d.setMonth(d.getMonth()-1);const prevKey=d.toISOString().slice(0,7),prev=sum(data.expenses.filter(x=>monthKey(x.date)===prevKey));
  const compare=$('#monthCompare');
  if(prev){const pct=Math.round((total-prev)/prev*100),down=pct<=0;compare.className=`compare-pill ${down?'good':'bad'}`;compare.innerHTML=`<span>${down?'↓':'↑'} ${Math.abs(pct)}%</span> 较上月${down?'少':'多'}花 ${fen(Math.abs(total-prev))}`}
  else{compare.className='compare-pill';compare.innerHTML='<span>—</span> 暂无上月数据'}
  renderCategories(current,total);renderMembers(current,total);renderRecent(current);
}
function renderCategories(items,total){
  const stats=data.categories.map((c,i)=>({name:c,value:sum(items.filter(x=>x.category===c)),color:COLORS[i%COLORS.length]})).sort((a,b)=>b.value-a.value);
  let cursor=0;const stops=[];stats.forEach(s=>{const start=cursor;cursor+=total?s.value/total*100:0;stops.push(`${s.color} ${start}% ${cursor}%`)});
  $('#categoryDonut').style.background=total?`conic-gradient(${stops.join(',')})`:'#edf0eb';
  $('#donutPercent').textContent=total?`${Math.round(stats[0].value/total*100)}%`:'0%';
  $('#categoryList').innerHTML=stats.slice(0,5).map(s=>`<div class="category-row"><i class="legend-dot" style="background:${s.color}"></i><span>${s.name}</span><span class="amount">${fen(s.value)} <small class="percent">${total?Math.round(s.value/total*100):0}%</small></span></div>`).join('');
}
function renderMembers(items,total){
  const stats=data.members.map((m,i)=>({name:m,value:sum(items.filter(x=>x.member===m)),count:items.filter(x=>x.member===m).length,i})).sort((a,b)=>b.value-a.value);
  $('#memberList').innerHTML=stats.map(s=>`<div class="member-row"><span class="avatar a${s.i%3}">${s.name[0]}</span><div class="member-info"><strong>${s.name}</strong><span>${s.count} 笔支出</span></div><div class="member-amount"><strong>${fen(s.value)}</strong><span>占 ${total?Math.round(s.value/total*100):0}%</span></div></div>`).join('');
}
function transactionRow(x){const meta=CATEGORY_META[x.category]||CATEGORY_META['日用'];return `<div class="transaction-row"><span class="category-icon ${meta.cls}">${iconSvg(meta.icon)}</span><div class="transaction-main"><strong>${escapeHtml(x.note||x.category)}</strong><span>${x.category} · ${x.member}</span></div><div class="transaction-amount"><strong>−${fen(x.amount_fen)}</strong><span>${formatDate(x.date)}</span></div><button class="edit-button" data-edit="${x.id}" aria-label="编辑 ${escapeHtml(x.note||x.category)}">${iconSvg('edit')}</button></div>`}
function bindEdits(root=document){root.querySelectorAll('[data-edit]').forEach(b=>b.onclick=()=>openEntry(b.dataset.edit))}
function renderRecent(items){const recent=[...items].sort(byDate).slice(0,4);$('#recentList').innerHTML=recent.length?recent.map(transactionRow).join(''):emptyState('这个月还没有账单','记下第一笔，让本月支出清晰可见');bindEdits($('#recentList'))}
function renderLedger(){
  let items=[...data.expenses];
  if(filters.month)items=items.filter(x=>monthKey(x.date)===filters.month);if(filters.category)items=items.filter(x=>x.category===filters.category);if(filters.member)items=items.filter(x=>x.member===filters.member);
  if(filters.search){const q=filters.search.toLowerCase();items=items.filter(x=>`${x.note} ${x.category} ${x.member}`.toLowerCase().includes(q))}items.sort(byDate);
  $('#filterMonthText').textContent=filters.month?monthText(filters.month):'全部月份';$('#filterCategoryText').textContent=filters.category||'全部分类';$('#filterMemberText').textContent=filters.member||'全部成员';
  $('#resultCount').textContent=items.length;$('#resultTotal').textContent=fen(sum(items));$('#clearFilters').classList.toggle('hidden',!filters.month&&!filters.category&&!filters.member&&!filters.search);
  const groups=Object.groupBy?Object.groupBy(items,x=>x.date):items.reduce((a,x)=>((a[x.date]??=[]).push(x),a),{});
  $('#ledgerList').innerHTML=items.length?Object.entries(groups).map(([date,rows])=>`<div class="date-group"><div class="date-group-title"><strong>${formatDate(date)}</strong><span>${rows.length} 笔 · ${fen(sum(rows))}</span></div>${rows.map(transactionRow).join('')}</div>`).join(''):emptyState('没有找到符合条件的账单','试试换一个月份或清除筛选');bindEdits($('#ledgerList'));
}
function emptyState(title,desc){return `<div class="empty-state"><div class="empty-icon">${iconSvg('receipt')}</div><h3>${title}</h3><p>${desc}</p></div>`}
function showPage(page){
  $$('.page').forEach(p=>p.classList.toggle('active',p.id===`${page}Page`));$$('[data-page]').forEach(b=>b.classList.toggle('active',b.dataset.page===page));
  const hour=new Date().getHours(),greeting=hour<11?'早上好':hour<18?'下午好':'晚上好';
  $('#pageTitle').textContent=page==='overview'?'这个月，家里花了多少？':'每一笔，都清清楚楚';$('#greeting').textContent=page==='overview'?greeting:'家庭账单';window.scrollTo({top:0,behavior:'smooth'});
}
function selectCategory(c){selectedCategory=c;$$('.category-option').forEach(b=>b.classList.toggle('selected',b.dataset.category===c))}
function openEntry(id=''){
  const x=id?data.expenses.find(e=>e.id===id):null;$('#entryId').value=x?.id||'';$('#entryTitle').textContent=x?'修改账单':'记一笔';$('#entryEyebrow').textContent=x?'检查并更新记录':'记录家庭支出';
  $('#amountInput').value=x?(x.amount_fen/100).toFixed(2):'';$('#memberInput').value=x?.member||data.members[0];$('#dateInput').value=x?.date||data.business_date;$('#dateInput').max=data.business_date;$('#noteInput').value=x?.note||'';selectCategory(x?.category||data.categories[0]);
  $('#deleteEntry').classList.toggle('hidden',!x);$('.amount-field').classList.remove('error');$('#amountError').textContent='';$('#entryModal').hidden=false;document.body.style.overflow='hidden';setTimeout(()=>$('#amountInput').focus(),80);
}
function closeEntry(){if($('#entryModal').hidden)return;$('#entryModal').hidden=true;document.body.style.overflow=''}
function saveEntry(e){
  e.preventDefault();const raw=$('#amountInput').value.trim();
  if(!/^\d+(\.\d{1,2})?$/.test(raw)||Number(raw)<=0||Number(raw)>9999999){$('.amount-field').classList.add('error');$('#amountError').textContent=!raw?'请输入支出金额':'请输入有效金额，最多保留两位小数';$('#amountInput').focus();return}
  const date=$('#dateInput').value;if(!date||date>data.business_date){showToast('日期不能晚于今天','!');return}
  const id=$('#entryId').value,expense={id:id||`E${Date.now()}`,date,member:$('#memberInput').value,category:selectedCategory,amount_fen:Math.round(Number(raw)*100),note:$('#noteInput').value.trim()};
  if(id){const i=data.expenses.findIndex(x=>x.id===id);data.expenses[i]=expense}else data.expenses.push(expense);persist();selectedMonth=monthKey(date);filters.month=selectedMonth;renderAll();closeEntry();showToast(id?'账单已更新':'账单已保存');
}
function deleteEntry(){const id=$('#entryId').value;if(!id)return;if(!confirm('确定删除这笔账单吗？删除后无法撤销。'))return;data.expenses=data.expenses.filter(x=>x.id!==id);persist();renderAll();closeEntry();showToast('账单已删除','✓')}
function openPopover(anchor,options,current,onSelect){
  const p=$('#filterPopover');p.innerHTML=options.map(o=>`<button class="${o.value===current?'active':''}" data-value="${o.value}">${o.label}</button>`).join('');p.hidden=false;const r=anchor.getBoundingClientRect();p.style.top=`${r.bottom+6}px`;p.style.left=`${Math.min(r.left,innerWidth-p.offsetWidth-12)}px`;p.querySelectorAll('button').forEach(b=>b.onclick=()=>{onSelect(b.dataset.value);closePopover()})
}
function closePopover(){$('#filterPopover').hidden=true}
let toastTimer;function showToast(message,mark='✓'){const t=$('#toast');t.querySelector('span').textContent=mark;t.querySelector('b').textContent=message;t.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>t.classList.remove('show'),2200)}
function escapeHtml(s=''){return s.replace(/[&<>'"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]))}
init();
