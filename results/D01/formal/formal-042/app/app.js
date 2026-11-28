'use strict';
(() => {
const $ = id => document.getElementById(id);
const paths = {
 home:'M3 10 12 3l9 7M5 9v12h14V9M9 21v-8h6v8',
 leaf:'M19 4C8 2 3 8 6 14s14 3 13-10ZM6 19 15 10',
 grid:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
 list:'M6 3h12a2 2 0 0 1 2 2v16H4V5a2 2 0 0 1 2-2ZM8 8h8M8 12h8M8 16h5',
 users:'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM17 4a4 4 0 0 1 0 7M22 21v-2a4 4 0 0 0-3-3.9',
 shield:'m12 3 8 3v6c0 5-8 9-8 9s-8-4-8-9V6l8-3ZM8 12l3 3 5-6',
 plus:'M12 5v14M5 12h14', calendar:'M4 5h16v16H4zM8 3v4M16 3v4M4 10h16M8 14h2M14 14h2M8 17h2',
 'chevron-left':'m14 6-6 6 6 6','chevron-right':'m10 6 6 6-6 6',
 wallet:'M21 8H5a2 2 0 0 1 0-4h14v4M3 6v13a2 2 0 0 0 2 2h16V8M21 12h-6v5h6M17 14.5h.1',
 chart:'M4 20V10M10 20V4M16 20v-8M22 20H2',
 spark:'m12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5L12 3Z',
 search:'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13ZM16 16l5 5',
 edit:'m14 5 5 5M4 20l5-1L21 7l-4-4L5 15l-1 5Z', x:'m6 6 12 12M6 18 18 6',
 food:'M4 3v6a3 3 0 0 0 6 0V3M7 3v18M18 3c-4 3-4 9 0 9h2M20 3v18',
 bag:'M5 7h14l2 14H3L5 7ZM8 8V6a4 4 0 0 1 8 0v2',
 car:'m5 6-2 8v5h18v-5l-2-8H5ZM3 13h18M7 16h.01M17 16h.01M6 19v2M18 19v2',
 book:'M12 5C8 2 3 4 3 4v15s5-2 9 1c4-3 9-1 9-1V4s-5-2-9 1Zm0 0v15',
 health:'M9 3h6v6h6v6h-6v6H9v-6H3V9h6V3Z',
 download:'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5'
};
const icon = name => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[name] || paths.list}"/></svg>`;
document.querySelectorAll('[data-icon]').forEach(el => el.innerHTML = icon(el.dataset.icon));
const escape = v => String(v).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const seed = window.LEDGER_SEED;
const KEY = 'jiachang-ledger-v1';
const categoryStyle = {餐饮:{color:'#5c8068',bg:'#edf2e6',icon:'food'},日用:{color:'#baaa77',bg:'#f5f0e4',icon:'bag'},交通:{color:'#8ba5ad',bg:'#edf3f5',icon:'car'},教育:{color:'#aac18c',bg:'#f0f4e7',icon:'book'},健康:{color:'#c6a18f',bg:'#f7eeea',icon:'health'},居住:{color:'#85a183',bg:'#edf2e9',icon:'home'}};
const memberColors = ['#76977d','#bdad88','#90a9b4'];
let expenses = seed.expenses.map(x => ({...x}));
let storageBlocked = false;
const validDate = s => {
 if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || s < '1900-01-01' || s > '9999-12-31') return false;
 const d = new Date(s + 'T12:00:00Z');
 return !isNaN(d) && d.toISOString().slice(0,10) === s;
};
const validRows = rows => Array.isArray(rows) && rows.every(e => e && typeof e.id === 'string' && validDate(e.date) && seed.members.includes(e.member) && seed.categories.includes(e.category) && Number.isSafeInteger(e.amount_fen) && e.amount_fen > 0 && e.amount_fen <= 999999999 && typeof e.note === 'string' && e.note.length <= 100) && new Set(rows.map(e=>e.id)).size === rows.length && Number.isSafeInteger(rows.reduce((s,e)=>s+e.amount_fen,0));
try {
 const stored = localStorage.getItem(KEY);
 if (stored !== null) {
   const data = JSON.parse(stored);
   if (data.version !== 1 || !validRows(data.expenses)) throw new Error('invalid storage');
   expenses = data.expenses;
 } else localStorage.setItem(KEY, JSON.stringify({version:1,expenses}));
} catch (error) {
 storageBlocked = true;
 $('storage-warning').hidden = false;
 $('storage-warning').textContent = '无法读取或保存本地账本。为保护已有记录，暂时展示示例数据并停用写入；请检查浏览器存储权限，勿清理已有网站数据。';
}
let month = seed.business_date.slice(0,7), view = 'overview', editingId = null, selectedCategory = seed.categories[0], toastTimer;
const money = fen => (fen / 100).toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2});
const sum = rows => rows.reduce((s,e) => s+e.amount_fen,0);
const percent = (part,total) => total ? (part / total * 100).toFixed(1) : '0.0';
const offsetMonth = (m,offset) => {
 const [y,n] = m.split('-').map(Number), date = new Date(y,n-1+offset,1);
 return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}`;
};
function toast(message) { clearTimeout(toastTimer); $('toast').textContent=message; $('toast').hidden=false; toastTimer=setTimeout(()=>$('toast').hidden=true,3500); }
function save(next) {
 if (storageBlocked) { $('form-error').textContent='本地存储不可用，暂时无法保存。'; return false; }
 if (!validRows(next)) { $('form-error').textContent='账单数据不合法，请检查后再试。'; return false; }
 try {localStorage.setItem(KEY,JSON.stringify({version:1,expenses:next})); expenses=next;return true;}
 catch(e) { $('form-error').textContent='保存失败：浏览器存储空间不足或已被禁用。原账单未改变，请稍后重试。';return false; }
}
function categoryIcon(c) { const s=categoryStyle[c]; return `<span class="category-icon" style="color:${s.color};background:${s.bg}">${icon(s.icon)}</span>`; }
function avatar(m,small=false) {const i=seed.members.indexOf(m);return `<span class="avatar ${small?'table-avatar':''}" style="color:${memberColors[i]};background:${memberColors[i]}20">${escape(m.slice(-1))}</span>`;}
function renderStats(rows) {
 const total=sum(rows), prev=sum(expenses.filter(e=>e.date.startsWith(offsetMonth(month,-1))));
 $('total').textContent=money(total); $('bill-count').textContent=`共 ${rows.length} 笔支出`;
 $('comparison').textContent=prev?`${total>prev?'↗':total<prev?'↘':'—'} 较上月${total>prev?'增加':total<prev?'减少':'持平'}${total===prev?'':` ${percent(Math.abs(total-prev),prev)}%`}`:'上月暂无支出记录';
 const days=new Date(Number(month.slice(0,4)),Number(month.slice(5)),0).getDate();
 const elapsed=month===seed.business_date.slice(0,7)?Number(seed.business_date.slice(8)):days;
 $('average').textContent=money(Math.round(total/elapsed));
 $('average-note').textContent=`按${month===seed.business_date.slice(0,7)?'本月已过':'整月'} ${elapsed} 天计算 · 日常有度，心中有数`;
 const categories=seed.categories.map(name=>({name,total:sum(rows.filter(e=>e.category===name))})).sort((a,b)=>b.total-a.total);
 const top=categories[0];
 $('top-category').textContent=total?top.name:'暂无支出';$('top-percent').textContent=total?`${percent(top.total,total)}%`:'—';
 $('top-icon').innerHTML=icon(categoryStyle[top.name].icon);$('top-icon').style.color=categoryStyle[top.name].color;$('top-icon').style.background=categoryStyle[top.name].bg;
 $('top-note').textContent=total?`共花费 ¥ ${money(top.total)} · 占本月支出最多`:'记下一笔，看看钱都花在哪里';
 let at=0;const segments=categories.filter(c=>c.total).map(c=>{const start=at;at+=c.total/total*100;return `${categoryStyle[c.name].color} ${start}% ${at}%`;});
 $('donut').style.background=segments.length?`conic-gradient(${segments.join(',')})`:'#edf0e9';
 $('donut').setAttribute('role','img');$('donut').setAttribute('aria-label',categories.map(c=>`${c.name} ${money(c.total)} 元，占 ${percent(c.total,total)}%`).join('；'));
 $('donut-total').textContent=money(total);
 $('category-legend').innerHTML=categories.map(c=>`<button class="legend-row" data-category="${c.name}" aria-label="查看${c.name}账单"><i style="background:${categoryStyle[c.name].color}"></i><span>${c.name}</span><strong>${money(c.total)}</strong><small>${percent(c.total,total)}%</small></button>`).join('');
 $('insight').textContent=total?`${top.name}是这个月的主要开销，占总支出的 ${percent(top.total,total)}%。`:'这个月的新故事，从第一笔记录开始。';
 const members=seed.members.map((name,i)=>({name,color:memberColors[i],total:sum(rows.filter(e=>e.member===name)),rows:rows.filter(e=>e.member===name)}));
 $('member-summary').innerHTML=members.map(m=>`<button class="member-row" data-member="${m.name}" aria-label="查看${m.name}的账单">${avatar(m.name)}<div class="member-details"><div class="member-top"><strong>${m.name}</strong><span class="money">¥ ${money(m.total)}</span></div><div class="member-bottom"><div class="progress"><i style="width:${percent(m.total,total)}%;background:${m.color}"></i></div><span>${m.rows.length} 笔 · ${percent(m.total,total)}%</span></div></div></button>`).join('');
 $('member-cards').innerHTML=members.map(m=>{const top=seed.categories.map(name=>({name,total:sum(m.rows.filter(e=>e.category===name))})).sort((a,b)=>b.total-a.total)[0];return `<button class="member-card" data-member="${m.name}">${avatar(m.name)}<h3>${m.name}</h3><p>${month.replace('-',' 年 ')} 月 · ${m.rows.length} 笔支出</p><strong>¥ ${money(m.total)}</strong><p>占家庭支出 ${percent(m.total,total)}%</p><p>主要开销：${m.total?top.name:'暂无'} <span aria-hidden="true">↗</span></p></button>`;}).join('');
}
function filteredRows() {
 const q=$('search').value.trim().toLowerCase(), c=$('category-filter').value,m=$('member-filter').value;
 return expenses.filter(e=>($('all-months').checked||e.date.startsWith(month))&&(!c||e.category===c)&&(!m||e.member===m)&&(!q||`${e.note} ${e.member} ${e.category} ${e.date}`.toLowerCase().includes(q))).sort((a,b)=>b.date.localeCompare(a.date)||b.id.localeCompare(a.id));
}
function renderBills() {
 const rows=filteredRows(), shown=view==='overview'?rows.slice(0,5):rows;
 $('result-count').textContent=`${rows.length} 笔`;
 $('bill-rows').innerHTML=shown.map(e=>`<tr><td><div class="bill-item">${categoryIcon(e.category)}<div><strong title="${escape(e.note||e.category)}">${escape(e.note||e.category)}</strong><small>${escape(e.category)} · ${e.date.replaceAll('-',' / ')}</small></div></div></td><td>${avatar(e.member,true)}${escape(e.member)}</td><td>${e.date.replaceAll('-',' / ')}</td><td class="money-cell">− ${money(e.amount_fen)}</td><td class="edit-cell"><button class="edit-button" data-edit="${escape(e.id)}" aria-label="修改${escape(e.note||e.category)}">${icon('edit')}</button></td></tr>`).join('');
 $('empty').hidden=rows.length>0;
 $('list-summary').textContent=`${view==='overview'&&rows.length>5?`显示最近 ${shown.length} 笔 / `:''}共 ${rows.length} 笔 · 合计 ¥ ${money(sum(rows))}`;
 $('reset-filters').hidden=!($('search').value||$('category-filter').value||$('member-filter').value||$('all-months').checked);
}
function render() {
 $('month').value=month;renderStats(expenses.filter(e=>e.date.startsWith(month)));renderBills();
 $('prev-month').disabled=month==='1900-01';$('next-month').disabled=month==='9999-12';
}
function resetFilters() { $('search').value='';$('category-filter').value='';$('member-filter').value='';$('all-months').checked=false; }
function setView(next) {
 view=next;
 const titles={overview:['生活有数，心里有底','一家的日常开销，在这里一目了然。','收支概览'],bills:['每一笔，都是生活','找到过去的开销，也记下今天的日常。','全部账单'],members:['一家人，一本账','让每位家人的支出，都清楚明白。','家庭成员']};
 $('page-title').textContent=titles[view][0]+'。';$('page-description').textContent=titles[view][1];$('crumb').textContent=titles[view][2];
 document.querySelectorAll('[data-view]').forEach(b=>{b.classList.toggle('active',b.dataset.view===view);b.setAttribute('aria-current',b.dataset.view===view?'page':'false');});
 $('overview-view').hidden=view!=='overview';$('members-view').hidden=view!=='members';$('bills-panel').hidden=view==='members';
 $('bills-title').firstChild.textContent=view==='overview'?'最近账单 ':'全部账单 ';
 $('all-bills').hidden=view!=='overview';$('export').hidden=view!=='bills';
 render();
}
function renderChoices() { $('category-options').innerHTML=seed.categories.map(c=>`<button type="button" class="category-choice" data-choice="${c}" aria-pressed="${selectedCategory===c}">${icon(categoryStyle[c].icon)}${c}</button>`).join(''); }
function openExpense(id=null) {
 const e=expenses.find(e=>e.id===id);editingId=e?e.id:null;
 $('expense-form').reset();$('form-error').textContent='';
 $('dialog-title').textContent=e?'修改这笔账单':'记下这一笔';
 $('amount').value=e?(e.amount_fen/100).toFixed(2):'';
 $('member-input').value=e?e.member:seed.members[0];$('date-input').value=e?e.date:seed.business_date;
 $('note-input').value=e?e.note:'';selectedCategory=e?e.category:seed.categories[0];renderChoices();
 $('delete-expense').hidden=!e;$('delete-expense').textContent='删除账单';deleteArmed=false;
 $('expense-dialog').showModal();$('amount').focus();
}
let deleteArmed=false;
$('expense-form').addEventListener('submit',event=>{
 event.preventDefault();$('form-error').textContent='';
 const raw=$('amount').value.trim();
 if (!/^\d+(\.\d{1,2})?$/.test(raw)) { $('form-error').textContent='请输入有效金额，最多保留两位小数。';$('amount').focus();return; }
 const parts=raw.split('.');const fen=Number(parts[0])*100+Number((parts[1]||'').padEnd(2,'0'));
 if(!Number.isSafeInteger(fen)||fen<=0||fen>999999999){$('form-error').textContent='金额须大于 0，且不超过 9,999,999.99 元。';$('amount').focus();return;}
 if(!validDate($('date-input').value)){$('form-error').textContent='请选择有效的账单日期（1900—9999 年）。';$('date-input').focus();return;}
 const row={id:editingId||`E-${Date.now()}-${Math.random().toString(36).slice(2)}`,date:$('date-input').value,member:$('member-input').value,category:selectedCategory,amount_fen:fen,note:$('note-input').value.trim()};
 const edited=Boolean(editingId), next=edited?expenses.map(e=>e.id===editingId?row:e):[...expenses,row];
 if(save(next)) {month=row.date.slice(0,7);resetFilters();$('expense-dialog').close();render();toast(edited?'账单已修改，统计已更新':'已记下这一笔，账单已保存');}
});
$('delete-expense').addEventListener('click',()=>{
 if(!deleteArmed){deleteArmed=true;$('delete-expense').textContent='确认删除？';$('form-error').textContent='删除后无法撤销。再次点击确认删除，或取消退出。';return;}
 if(save(expenses.filter(e=>e.id!==editingId))){$('expense-dialog').close();render();toast('账单已删除，统计已更新');}
});
for (const id of ['add','empty-add']) $(id).addEventListener('click',()=>openExpense());
for (const id of ['close-dialog','cancel-dialog']) $(id).addEventListener('click',()=>$('expense-dialog').close());
for(const id of ['expense-dialog','info-dialog']) $(id).addEventListener('click',e=>{if(e.target===$(id)){const r=$(id).getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)$(id).close();}});
$('category-options').addEventListener('click',event=>{const b=event.target.closest('[data-choice]');if(b){selectedCategory=b.dataset.choice;renderChoices();}});
document.addEventListener('click',event=>{
 const edit=event.target.closest('[data-edit]');if(edit)openExpense(edit.dataset.edit);
 const category=event.target.closest('[data-category]');if(category){resetFilters();$('category-filter').value=category.dataset.category;setView('bills');window.scrollTo({top:0});}
 const member=event.target.closest('[data-member]');if(member){resetFilters();$('member-filter').value=member.dataset.member;setView('bills');window.scrollTo({top:0});}
 const nav=event.target.closest('[data-view]');if(nav){resetFilters();setView(nav.dataset.view);window.scrollTo({top:0});}
});
document.querySelector('.brand').addEventListener('click',e=>{e.preventDefault();resetFilters();setView('overview');window.scrollTo({top:0});});
$('all-bills').addEventListener('click',()=>setView('bills'));
$('see-members').addEventListener('click',()=>setView('members'));
$('prev-month').addEventListener('click',()=>{month=offsetMonth(month,-1);$('all-months').checked=false;render();});
$('next-month').addEventListener('click',()=>{month=offsetMonth(month,1);$('all-months').checked=false;render();});
$('month').addEventListener('change',()=>{if(/^\d{4}-\d{2}$/.test($('month').value)&&$('month').value>='1900-01'&&$('month').value<='9999-12'){month=$('month').value;$('all-months').checked=false;render();}else{$('month').value=month;toast('请选择 1900—9999 年之间的月份');}});
$('search').addEventListener('input',renderBills);
for(const id of ['category-filter','member-filter','all-months'])$(id).addEventListener('change',renderBills);
$('reset-filters').addEventListener('click',()=>{resetFilters();renderBills();});
$('about').addEventListener('click',()=>$('info-dialog').showModal());
for(const id of ['close-info','ack-info'])$(id).addEventListener('click',()=>$('info-dialog').close());
for (const c of seed.categories) {$('category-filter').add(new Option(c,c));}
for (const m of seed.members) {$('member-filter').add(new Option(m,m));$('member-input').add(new Option(m,m));}
$('export').addEventListener('click',()=>{
 const rows=filteredRows();if(!rows.length){toast('当前筛选没有可导出的账单');return;}
 const quote = v => '"'+String(v).replace(/^[=+\-@\t\r]/,"'$&").replaceAll('"','""')+'"';
 const csv='\uFEFF'+[['日期','家庭成员','分类','支出（元）','备注'],...rows.map(e=>[e.date,e.member,e.category,(e.amount_fen/100).toFixed(2),e.note])].map(row=>row.map(quote).join(',')).join('\r\n');
 const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8;'})), a=document.createElement('a');a.href=url;a.download=`家常账单-${$('all-months').checked?'所有月份':month}.csv`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);toast(`已导出当前筛选的 ${rows.length} 笔账单`);
});
window.addEventListener('storage',event=>{
 if(event.key!==KEY)return;
 try{const data=JSON.parse(event.newValue);if(!data||data.version!==1||!validRows(data.expenses))throw Error('invalid');expenses=data.expenses;if($('expense-dialog').open){$('expense-dialog').close();toast('另一页面更新了账单，请重新打开后编辑');}render();}catch(e){storageBlocked=true;$('storage-warning').hidden=false;$('storage-warning').textContent='另一页面修改或清除了本地数据。已暂停写入，请刷新页面后检查账本。';}
});
render();
})();
