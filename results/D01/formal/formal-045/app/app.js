const FIXTURE = {
  businessDate: '2026-11-28', members: ['林岚','陈宇','小禾'], categories: ['餐饮','日用','交通','教育','健康','居住'],
  expenses: [
    ['E001','2026-10-02','林岚','餐饮',3250,'早餐'],['E002','2026-10-04','陈宇','日用',8620,'家庭日用品'],['E003','2026-10-05','小禾','交通',1200,'公交充值'],['E004','2026-10-08','小禾','教育',18900,'绘画课程'],['E005','2026-10-11','林岚','健康',6850,'门诊'],['E006','2026-10-12','陈宇','居住',21680,'水电费'],['E007','2026-10-15','陈宇','餐饮',14650,'周末聚餐'],['E008','2026-10-18','林岚','日用',4399,'清洁用品'],['E009','2026-10-21','陈宇','交通',5600,'加油'],['E010','2026-10-24','小禾','教育',3580,'练习册'],['E011','2026-10-26','林岚','餐饮',9735,'蔬菜采购'],['E012','2026-10-30','陈宇','居住',12000,'网络费'],
    ['E013','2026-11-01','林岚','日用',5680,'纸巾补货'],['E014','2026-11-03','陈宇','餐饮',4835,'周二晚餐'],['E015','2026-11-04','小禾','交通',1800,'交通卡'],['E016','2026-11-06','林岚','健康',9750,'配药'],['E017','2026-11-07','小禾','教育',26800,'游泳课'],['E018','2026-11-10','陈宇','居住',23860,'水电费'],['E019','2026-11-12','林岚','餐饮',12345,'家庭买菜'],['E020','2026-11-15','陈宇','交通',8800,'加油'],['E021','2026-11-18','小禾','教育',6580,'故事书'],['E022','2026-11-20','林岚','日用',7450,'厨具'],['E023','2026-11-23','陈宇','餐饮',17590,'家庭聚餐'],['E024','2026-11-26','林岚','居住',9900,'物业维修']
  ].map(([id,date,member,category,amount_fen,note])=>({id,date,member,category,amount_fen,note}))
};
const META={餐饮:{icon:'●',color:'#e78953',bg:'#fbeee5'},日用:{icon:'◆',color:'#6b8cae',bg:'#eaf0f6'},交通:{icon:'➜',color:'#a77bb3',bg:'#f2eaf4'},教育:{icon:'▰',color:'#c39b44',bg:'#f7f0dd'},健康:{icon:'✚',color:'#d16d72',bg:'#f8e9e9'},居住:{icon:'⌂',color:'#4e8b72',bg:'#e5f0eb'}};
const AVATARS={林岚:['岚','#dcebe4','#27644d'],陈宇:['宇','#e8e4f0','#685782'],小禾:['禾','#f2e7d9','#9a663b']};
const STORAGE_KEY='yiwuzhang-expenses-v1';
let expenses=loadExpenses(); let selectedMonth=FIXTURE.businessDate.slice(0,7); let selectedCategory='';
const $=s=>document.querySelector(s); const $$=s=>[...document.querySelectorAll(s)];
function freshExpenses(){return FIXTURE.expenses.map(x=>({...x}))}
function loadExpenses(){try{const saved=localStorage.getItem(STORAGE_KEY);const parsed=saved?JSON.parse(saved):null;return Array.isArray(parsed)?parsed:freshExpenses()}catch{return freshExpenses()}}
function saveExpenses(){localStorage.setItem(STORAGE_KEY,JSON.stringify(expenses))}
function money(fen){return new Intl.NumberFormat('zh-CN',{style:'currency',currency:'CNY'}).format(fen/100)}
function monthName(month){const [y,m]=month.split('-');return `${y}年${Number(m)}月`}
function dayText(date){const d=new Date(`${date}T00:00:00`);return `${d.getMonth()+1}月${d.getDate()}日 · ${'日一二三四五六'[d.getDay()]}`}
function avatar(member){const [label,bg,color]=AVATARS[member]||[member[0],'#eee','#555'];return `<span class="avatar" style="background:${bg};color:${color}">${label}</span>`}
function icon(category,cls='bill-icon'){const m=META[category]||{icon:'·',color:'#666',bg:'#eee'};return `<span class="${cls}" style="background:${m.bg};color:${m.color}">${m.icon}</span>`}
function sum(items){return items.reduce((n,x)=>n+x.amount_fen,0)}
function monthExpenses(month=selectedMonth){return expenses.filter(x=>x.date.startsWith(month))}
function renderOverview(){
  const items=monthExpenses().sort((a,b)=>b.date.localeCompare(a.date)); const total=sum(items); const businessMonth=FIXTURE.businessDate.slice(0,7);
  $('#month-label').textContent=monthName(selectedMonth); $('#month-total').textContent=money(total); $('#expense-count').textContent=`共 ${items.length} 笔`;
  const days=selectedMonth===businessMonth?Number(FIXTURE.businessDate.slice(8)):new Date(+selectedMonth.slice(0,4),+selectedMonth.slice(5),0).getDate();
  $('#daily-average').textContent=`日均 ${money(total/days)}`; $('#month-note').textContent=selectedMonth===businessMonth?'统计截至 11月28日':'完整月份数据';
  const catStats=FIXTURE.categories.map(name=>({name,total:sum(items.filter(x=>x.category===name))})).filter(x=>x.total).sort((a,b)=>b.total-a.total);
  $('#category-count').textContent=`${catStats.length} 个类别`; const max=catStats[0]?.total||1;
  $('#category-list').innerHTML=catStats.length?catStats.map(x=>`<div class="category-row">${icon(x.name,'category-icon')}<span class="category-name">${x.name}</span><div class="bar-track"><div class="bar-fill" style="width:${x.total/max*100}%;background:${META[x.name].color}"></div></div><div class="category-value"><strong>${money(x.total)}</strong><small>${total?Math.round(x.total/total*100):0}%</small></div></div>`).join(''):empty('这个月还没有账单','点击“记一笔”开始记录');
  const memberStats=FIXTURE.members.map(name=>({name,items:items.filter(x=>x.member===name)})).sort((a,b)=>sum(b.items)-sum(a.items));
  $('#member-list').innerHTML=memberStats.map(x=>`<div class="member-row">${avatar(x.name)}<div class="member-info"><strong>${x.name}</strong><small>${x.items.length} 笔支出</small></div><div class="member-amount"><strong>${money(sum(x.items))}</strong><small>${total?Math.round(sum(x.items)/total*100):0}%</small></div></div>`).join('');
  renderBillList($('#recent-list'),items.slice(0,5));
  const [y,m]=selectedMonth.split('-').map(Number); const next=`${m===12?y+1:y}-${String(m===12?1:m+1).padStart(2,'0')}`; $('#next-month').disabled=next>businessMonth; $('#next-month').style.opacity=next>businessMonth?.3:1;
}
function empty(title,sub){return `<div class="empty-state"><span>⌁</span><strong>${title}</strong><small>${sub}</small></div>`}
function billRow(x){return `<article class="bill-row" data-id="${x.id}">${icon(x.category)}<div class="bill-main"><strong>${x.note||x.category}</strong><small>${dayText(x.date)}</small></div><div class="bill-cell">${x.category}</div><div class="bill-cell">${x.member}</div><div class="bill-amount">${money(x.amount_fen)}</div><button class="edit-button" data-edit="${x.id}" aria-label="编辑 ${x.note||x.category}">✎</button></article>`}
function renderBillList(el,items){el.innerHTML=items.length?items.map(billRow).join(''):empty('没有找到相关账单','换个条件试试看');el.querySelectorAll('[data-edit]').forEach(b=>b.onclick=()=>openModal(b.dataset.edit))}
function getMonths(){return [...new Set([...expenses.map(x=>x.date.slice(0,7)),FIXTURE.businessDate.slice(0,7)])].sort().reverse()}
function renderBills(){
  const q=$('#search-input').value.trim().toLowerCase(),mo=$('#filter-month').value,member=$('#filter-member').value,cat=$('#filter-category').value;
  const items=expenses.filter(x=>(!mo||x.date.startsWith(mo))&&(!member||x.member===member)&&(!cat||x.category===cat)&&(!q||`${x.note} ${x.member} ${x.category}`.toLowerCase().includes(q))).sort((a,b)=>b.date.localeCompare(a.date)||b.id.localeCompare(a.id));
  $('#result-count').textContent=`${items.length} 笔账单`;$('#result-total').textContent=`合计 ${money(sum(items))}`;renderBillList($('#all-bills-list'),items);
}
function fillSelects(){
  $('#filter-month').innerHTML='<option value="">全部月份</option>'+getMonths().map(m=>`<option value="${m}">${monthName(m)}</option>`).join('');
  $('#filter-member').innerHTML='<option value="">全部成员</option>'+FIXTURE.members.map(x=>`<option>${x}</option>`).join('');
  $('#filter-category').innerHTML='<option value="">全部类别</option>'+FIXTURE.categories.map(x=>`<option>${x}</option>`).join('');
  $('#expense-member').innerHTML=FIXTURE.members.map(x=>`<option>${x}</option>`).join('');
  $('#category-options').innerHTML=FIXTURE.categories.map(x=>`<button type="button" class="category-option" data-category="${x}">${META[x].icon} ${x}</button>`).join('');
  $$('.category-option').forEach(b=>b.onclick=()=>{selectedCategory=b.dataset.category;$$('.category-option').forEach(x=>x.classList.toggle('selected',x===b));$('#category-error').textContent=''});
}
function switchView(view){
  $$('.view').forEach(x=>x.classList.remove('active-view'));$(`#${view}-view`).classList.add('active-view');$$('[data-view]').forEach(x=>x.classList.toggle('active',x.dataset.view===view));
  $('#page-title').textContent=view==='overview'?'本月概览':'全部账单';$('#eyebrow').textContent=view==='overview'?'家庭账本':'查找与管理'; if(view==='bills')renderBills(); window.scrollTo({top:0,behavior:'smooth'});
}
function openModal(id=''){
  const item=expenses.find(x=>x.id===id);$('#expense-form').reset();$('#edit-id').value=id;selectedCategory=item?.category||'';$('#modal-title').textContent=item?'修改账单':'记一笔';$('#delete-expense').hidden=!item;
  $('#amount').value=item?(item.amount_fen/100).toFixed(2):'';$('#expense-date').max=FIXTURE.businessDate;$('#expense-date').value=item?.date||FIXTURE.businessDate;$('#expense-member').value=item?.member||FIXTURE.members[0];$('#expense-note').value=item?.note||'';
  $$('.category-option').forEach(x=>x.classList.toggle('selected',x.dataset.category===selectedCategory));$('#amount-error').textContent='';$('#category-error').textContent='';$('#amount').classList.remove('invalid');
  $('#expense-modal').hidden=false;document.body.style.overflow='hidden';setTimeout(()=>$('#amount').focus(),80);
}
function closeModal(){ $('#expense-modal').hidden=true;document.body.style.overflow=''}
function showToast(msg){const t=$('#toast');t.textContent=msg;t.classList.add('show');clearTimeout(showToast.timer);showToast.timer=setTimeout(()=>t.classList.remove('show'),2200)}
function shiftMonth(delta){const [y,m]=selectedMonth.split('-').map(Number);const d=new Date(y,m-1+delta,1);selectedMonth=`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`;renderOverview()}
function renderMonthPopover(){const p=$('#month-popover'),r=$('#month-picker').getBoundingClientRect();p.innerHTML=getMonths().map(m=>`<button class="${m===selectedMonth?'active':''}" data-month="${m}">${monthName(m)}</button>`).join('');p.style.left=`${Math.min(r.left,innerWidth-180)}px`;p.style.top=`${r.bottom+6}px`;p.hidden=false;p.querySelectorAll('button').forEach(b=>b.onclick=()=>{selectedMonth=b.dataset.month;p.hidden=true;renderOverview()})}
$('#expense-form').addEventListener('submit',e=>{
  e.preventDefault();const raw=$('#amount').value.trim();const amount=Number(raw);let valid=true;
  if(!raw||!Number.isFinite(amount)||amount<=0){$('#amount-error').textContent='请输入大于 0 的金额';$('#amount').classList.add('invalid');valid=false}else if(!/^\d+(\.\d{1,2})?$/.test(raw)||amount>9999999){$('#amount-error').textContent='金额最多保留两位小数，且不能超过 999 万';$('#amount').classList.add('invalid');valid=false}else{$('#amount-error').textContent='';$('#amount').classList.remove('invalid')}
  if(!selectedCategory){$('#category-error').textContent='请选择一个支出类别';valid=false} if(!$('#expense-date').value){valid=false;showToast('请选择支出日期')}else if($('#expense-date').value>FIXTURE.businessDate){valid=false;showToast('不能记录未来的账单')} if(!valid)return;
  const id=$('#edit-id').value;const data={id:id||`E${Date.now()}`,date:$('#expense-date').value,member:$('#expense-member').value,category:selectedCategory,amount_fen:Math.round(amount*100),note:$('#expense-note').value.trim()};
  if(id)expenses=expenses.map(x=>x.id===id?data:x);else expenses.push(data);saveExpenses();closeModal();fillSelects();renderOverview();renderBills();showToast(id?'账单已更新':'记账成功');
});
$('#delete-expense').onclick=()=>{const id=$('#edit-id').value;if(!id)return;if(confirm('确定删除这笔账单吗？删除后无法恢复。')){expenses=expenses.filter(x=>x.id!==id);saveExpenses();closeModal();fillSelects();renderOverview();renderBills();showToast('账单已删除')}};
$('#add-expense').onclick=()=>openModal();$('#mobile-add').onclick=()=>openModal();$('#close-modal').onclick=closeModal;$('#cancel-modal').onclick=closeModal;$('#expense-modal').onclick=e=>{if(e.target===$('#expense-modal'))closeModal()};
$$('[data-view]').forEach(x=>x.onclick=()=>switchView(x.dataset.view));$('#view-all').onclick=()=>{switchView('bills');$('#filter-month').value=selectedMonth;renderBills()};
$('#prev-month').onclick=()=>shiftMonth(-1);$('#next-month').onclick=()=>shiftMonth(1);$('#month-picker').onclick=e=>{e.stopPropagation();renderMonthPopover()};document.addEventListener('click',e=>{if(!$('#month-popover').contains(e.target))$('#month-popover').hidden=true});
['search-input','filter-month','filter-member','filter-category'].forEach(id=>$(`#${id}`).addEventListener(id==='search-input'?'input':'change',renderBills));$('#clear-filters').onclick=()=>{$('#search-input').value='';$('#filter-month').value='';$('#filter-member').value='';$('#filter-category').value='';renderBills()};
document.addEventListener('keydown',e=>{if(e.key==='Escape'){closeModal();$('#month-popover').hidden=true}if(e.key==='n'&&!e.metaKey&&!e.ctrlKey&&!/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName))openModal()});
fillSelects();renderOverview();renderBills();
