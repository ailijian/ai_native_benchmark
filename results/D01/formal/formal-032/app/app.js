'use strict';
const $ = id => document.getElementById(id);
const KEY = 'youjia.expenses.v1';
const colors = ['#729a80','#a8bc8f','#d7c6a1','#9eacc4','#c0b1c9','#d6a78c'];
const symbols = ['♨','▧','↗','▤','♡','⌂'];
const seed = window.SEED;
const currentMonth = seed.business_date.slice(0,7);
let expenses, editingId = null, view = 'overview', toastTimer;
let storageBlocked = false;
const money = fen => (fen / 100).toLocaleString('zh-CN', {minimumFractionDigits:2, maximumFractionDigits:2});
const esc = str => String(str).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const sum = items => items.reduce((a,e) => a + e.amount_fen, 0);
function validDate(value) { return /^\d{4}-\d{2}-\d{2}$/.test(value) && Number(value.slice(0,4)) >= 1900 && Number(value.slice(0,4)) <= 9999 && !isNaN(Date.parse(value)) && new Date(value+'T12:00:00Z').toISOString().slice(0,10) === value; }
function validExpense(e) {return e && typeof e.id==='string' && validDate(e.date) && seed.members.includes(e.member) && seed.categories.includes(e.category) && Number.isSafeInteger(e.amount_fen) && e.amount_fen>0 && e.amount_fen<=999999999 && typeof e.note==='string';}
try {
 const saved = localStorage.getItem(KEY);
 if (saved !== null) {
  expenses = JSON.parse(saved);
  if (!Array.isArray(expenses) || !expenses.every(validExpense) || new Set(expenses.map(e=>e.id)).size!==expenses.length || !Number.isSafeInteger(sum(expenses))) throw new Error('invalid');
 } else {expenses = structuredClone(seed.expenses);localStorage.setItem(KEY, JSON.stringify(expenses));}
} catch (error) {expenses=structuredClone(seed.expenses);storageBlocked=true;setTimeout(()=>toast('本地数据无法读取或保存，暂时展示初始账单。请检查浏览器存储设置。'),200);}
function toast(message) {$('toast').textContent=message;$('toast').classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').classList.remove('show'),4500);}
function options(id, values) {$(id).insertAdjacentHTML('beforeend',values.map(v=>`<option value="${esc(v)}">${esc(v)}</option>`).join(''));}
options('category-filter',seed.categories);options('edit-category',seed.categories);options('member-filter',seed.members);options('edit-member',seed.members);
$('month').value=currentMonth;
function monthExpenses(month) {return expenses.filter(e=>e.date.startsWith(month));}
function adjacentMonth(month, delta) {const [y,m]=month.split('-').map(Number);const d=new Date(Date.UTC(y,m-1+delta,1));return d.toISOString().slice(0,7);}
function render() {
 const month=$('month').value || currentMonth;const items=monthExpenses(month);const total=sum(items);
 const previous=sum(monthExpenses(adjacentMonth(month,-1)));
 const categories=seed.categories.map((name,i)=>({name,i,total:sum(items.filter(e=>e.category===name))})).sort((a,b)=>b.total-a.total);
 const highest=categories[0];
 const change=previous ? ((total-previous)/previous*100) : null;
 const comparison=change===null?'上月暂无支出记录':`<em>${change>0?'↑':change<0?'↓':'—'} ${Math.abs(change).toFixed(1)}%</em> 比上月${change>0?'增加':change<0?'减少':'持平'}`;
 $('summary').innerHTML=`<article class="summary-card main-summary"><div class="summary-label">本月总支出 <span>◴</span></div><div class="summary-value"><small>¥</small>${money(total)}</div><div class="summary-foot">${comparison}</div></article><article class="summary-card"><div class="summary-label">记下的生活点滴 <span>▤</span></div><div class="summary-value">${items.length}<small> 笔</small></div><div class="summary-foot">平均每笔 <strong>¥ ${money(items.length?Math.round(total/items.length):0)}</strong></div></article><article class="summary-card"><div class="summary-label">花费最多的分类 <span>♧</span></div><div class="summary-value">${total?esc(highest.name):'暂无支出'}</div><div class="summary-foot">${total?`¥ ${money(highest.total)} <span>· 占总支出 ${(highest.total/total*100).toFixed(1)}%</span>`:'记下第一笔，开启这个月的记录'}</div></article>`;
 $('donut-total').textContent=money(total);
 let position=0;
 const segments=categories.filter(c=>c.total>0).map(c=>{const start=position;position+=c.total/total*100;return `${colors[c.i]} ${start}% ${position}%`;});
 $('donut').style.background=total?`conic-gradient(${segments.join(',')})`:'#edf1e7';
 $('donut').setAttribute('role','img');$('donut').setAttribute('aria-label',`分类支出图，总支出 ${money(total)} 元。各分类金额见旁边列表。`);
 $('category-list').innerHTML=categories.map(c=>`<div class="category-row"><i style="background:${colors[c.i]}"></i><span>${esc(c.name)}</span><b>¥ ${money(c.total)}</b><span>${total?(c.total/total*100).toFixed(1):'0'}%</span></div>`).join('');
 $('insight').innerHTML=total?`✧ &nbsp;这个月，<b>${esc(highest.name)}</b>是家里的主要开支，占总支出的 <b>${(highest.total/total*100).toFixed(1)}%</b>。`:'✧ &nbsp;这个月还没有账单，记下一笔生活的小开支吧。';
 $('member-list').innerHTML=seed.members.map(name=>{const list=items.filter(e=>e.member===name), value=sum(list), pct=total?value/total*100:0;return `<div class="member-row"><span class="member-avatar">${esc(name.slice(-1))}</span><div class="member-detail"><div class="member-label">${esc(name)}<small>${list.length} 笔</small><b>¥ ${money(value)}</b></div><div class="member-bar-line"><div class="member-track"><i style="width:${pct}%"></i></div><span>${pct.toFixed(1)}%</span></div></div></div>`;}).join('');
 $('period-caption').textContent=month===currentMonth?'本月的生活账单':`${Number(month.slice(0,4))} 年 ${Number(month.slice(5))} 月的生活账单`;
 renderBills();
}
function filteredBills() {
 const query=$('search').value.trim().toLowerCase();
 return expenses.filter(e=>($('all-months').checked || e.date.startsWith($('month').value)) && (!$('category-filter').value || e.category===$('category-filter').value) && (!$('member-filter').value || e.member===$('member-filter').value) && (!query || [e.note,e.category,e.member,e.date].some(v=>v.toLowerCase().includes(query)))).sort((a,b)=>b.date.localeCompare(a.date)||b.id.localeCompare(a.id));
}
function renderBills() {
 const items=filteredBills();
 $('bills-title').textContent=$('all-months').checked?'全部月份账单':($('month').value===currentMonth?'本月账单':`${Number($('month').value.slice(5))} 月账单`);
 $('bill-rows').innerHTML=items.length?items.map(e=>{const i=seed.categories.indexOf(e.category);return `<tr><td><div class="bill-category"><span class="cat-icon" style="background:${colors[i]}1a;color:${colors[i]}">${symbols[i]}</span><div><b>${esc(e.category)}</b><small title="${esc(e.note)}">${esc(e.note||'日常的一笔')}</small></div></div></td><td>${esc(e.date.replaceAll('-','.'))}</td><td><span class="member-dot">${esc(e.member.slice(-1))}</span>${esc(e.member)}</td><td class="amount-col">− ¥ ${money(e.amount_fen)}</td><td class="edit-col"><button class="edit-button" data-id="${esc(e.id)}" aria-label="编辑 ${esc(e.date)} ${esc(e.note||e.category)}">编辑</button></td></tr>`;}).join(''):'<tr><td colspan="5" class="empty">暂时没有符合条件的账单<small>试试其他关键词、重置筛选，或记下新的一笔。</small></td></tr>';
 $('bill-count').textContent=`共 ${items.length} 笔支出 · 合计 ¥ ${money(sum(items))}`;
}
function openEditor(id=null) {
 editingId=id;const e=id?expenses.find(x=>x.id===id):null;
 $('editor-title').textContent=e?'修改这笔生活记录':'记下生活的一笔';
 $('amount').value=e?(e.amount_fen/100).toFixed(2):'';
 $('edit-category').value=e?e.category:seed.categories[0];$('edit-member').value=e?e.member:(localStorageGet('youjia.lastMember')||seed.members[0]);
 $('edit-date').value=e?e.date:seed.business_date;$('edit-note').value=e?e.note:'';$('form-error').textContent='';$('amount').removeAttribute('aria-invalid');
 $('editor').showModal();setTimeout(()=>$('amount').focus(),20);
}
function localStorageGet(key){try{return localStorage.getItem(key);}catch{return null;}}
$('add').addEventListener('click',()=>openEditor());
$('bill-rows').addEventListener('click',event=>{const button=event.target.closest('[data-id]');if(button)openEditor(button.dataset.id);});
for (const id of ['close-editor','cancel-editor']) $(id).addEventListener('click',()=>$('editor').close());
$('expense-form').addEventListener('submit', event=>{
 event.preventDefault();const raw=$('amount').value.trim();let error='';
 const parts=raw.split('.');const fen=/^\d+(\.\d{1,2})?$/.test(raw)?Number(parts[0])*100+Number((parts[1]||'').padEnd(2,'0')):NaN;
 if (!Number.isSafeInteger(fen)||fen<=0||fen>999999999) {error='请输入 0.01 至 9,999,999.99 元的金额，最多两位小数。';$('amount').setAttribute('aria-invalid','true');$('amount').focus();}
 else if (!validDate($('edit-date').value)) error='请选择有效日期（1900 至 9999 年）。';
 else if(!seed.members.includes($('edit-member').value)||!seed.categories.includes($('edit-category').value))error='请选择有效的家庭成员和分类。';
 if(error){$('form-error').textContent=error;return;}
 const item={id:editingId || `E${Date.now()}-${Math.random().toString(36).slice(2,8)}`,date:$('edit-date').value,member:$('edit-member').value,category:$('edit-category').value,amount_fen:fen,note:$('edit-note').value.trim()};
 const next=editingId?expenses.map(e=>e.id===editingId?item:e):[...expenses,item];
 if(!Number.isSafeInteger(sum(next))){$('form-error').textContent='账本金额已超出可精确计算范围，无法保存。';return;}
 try {if(storageBlocked)throw new Error('blocked');localStorage.setItem(KEY,JSON.stringify(next));}catch{$('form-error').textContent='未能保存，请检查浏览器是否允许本地存储或存储空间是否已满。当前账单尚未修改。';return;}
 expenses=next;try{localStorage.setItem('youjia.lastMember',item.member);}catch{}
 const wasEditing=!!editingId;
 $('month').value=item.date.slice(0,7);resetFilters();render();$('editor').close();toast(wasEditing?'账单已修改，月度统计已更新':'记好啦，生活又多了一笔记录');
});
function resetFilters() {$('search').value='';$('category-filter').value='';$('member-filter').value='';$('all-months').checked=false;}
$('clear-filters').addEventListener('click',()=>{resetFilters();renderBills();});
for (const id of ['search','category-filter','member-filter','all-months']) $(id).addEventListener(id==='search'?'input':'change',renderBills);
$('month').addEventListener('change',()=>{if(!$('month').value)$('month').value=currentMonth;render();});
for(const [id,delta] of [['prev-month',-1],['next-month',1]]) $(id).addEventListener('click',()=>{const next=adjacentMonth($('month').value,delta);if(/^\d{4}-\d{2}$/.test(next)&&Number(next.slice(0,4))>=1900){$('month').value=next;render();}});
$('this-month').addEventListener('click',()=>{$('month').value=currentMonth;render();});
for(const button of document.querySelectorAll('[data-view]'))button.addEventListener('click',()=>{
 view=button.dataset.view;document.querySelectorAll('[data-view]').forEach(b=>b.classList.toggle('active',b===button));
 $('overview').hidden=view!=='overview';$('breadcrumb-view').textContent=view==='overview'?'月度总览':'账单明细';
 $('page-title').innerHTML=view==='overview'?'家的每一笔，心里都有数<span>.</span>':'生活的点滴，都有迹可循<span>.</span>';
 $('page-subtitle').textContent=view==='overview'?'从一日三餐到生活点滴，看看这个月的小日子。':'找一笔旧账，改一个小错误，让每一份记录都清清楚楚。';
});
$('storage-info').addEventListener('click',()=>toast('账单仅保存在当前浏览器，关闭后仍会保留。清除网站数据会丢失记录；可导出账单备份。'));
$('export').addEventListener('click',()=>{
 const items=filteredBills();if(!items.length){toast('暂无可导出的账单');return;}
 const csvCell=value=>'"'+String(value).replace(/^[=+@\-\t\r]/,"'$&").replaceAll('"','""')+'"';
 const csv='\uFEFF'+[['日期','家庭成员','分类','支出金额（元）','备注'],...items.map(e=>[e.date,e.member,e.category,(e.amount_fen/100).toFixed(2),e.note])].map(row=>row.map(csvCell).join(',')).join('\r\n');
 const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8;'}));const a=document.createElement('a');a.href=url;a.download=`有家账单-${$('all-months').checked?'全部月份':$('month').value}.csv`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);toast(`已导出 ${items.length} 笔账单`);
});
window.addEventListener('storage',event=>{if(event.key===KEY){try{const next=JSON.parse(event.newValue);if(Array.isArray(next)&&next.every(validExpense)&&Number.isSafeInteger(sum(next))){expenses=next;render();toast('账本已与另一个页面同步');}}catch{}}});
render();
