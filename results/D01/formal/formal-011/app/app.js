'use strict';
const $ = id => document.getElementById(id);
const paths = {
 home:'M3 10 12 3l9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1Z',
 grid:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
 list:'M7 3h10l3 3v15H4V3z M8 9h8 M8 13h8 M8 17h5',
 people:'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8 M17 4a4 4 0 0 1 0 7 M22 21v-2a4 4 0 0 0-3-4',
 plus:'M12 5v14 M5 12h14',calendar:'M4 5h16v16H4z M8 3v4 M16 3v4 M4 10h16 M8 14h2 M14 14h2',
 wallet:'M4 5h15v4 M3 8h18v12H3z M17 12h4v4h-4z',
 search:'M10 17a7 7 0 1 0 0-14 7 7 0 0 0 0 14 M15 15l6 6',
 spark:'m12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5Z',
 food:'M4 3v6a3 3 0 0 0 6 0V3 M7 3v18 M19 21V3c-5 3-5 9 0 10',
 bag:'M4 7h16l1 14H3z M8 8V6a4 4 0 0 1 8 0v2',
 car:'m5 4-3 9v7h3v-3h14v3h3v-7l-3-9Z M3 12h18 M6 14h2 M16 14h2 M6 4h12',
 book:'M12 5C8 2 4 3 2 4v16c4-2 7-1 10 1 3-2 6-3 10-1V4c-3-1-6-2-10 1v16',
 health:'M9 3h6v6h6v6h-6v6H9v-6H3V9h6z'
};
const icon = name => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[name] || paths.list}"/></svg>`;
document.querySelectorAll('[data-icon]').forEach(el => el.innerHTML = icon(el.dataset.icon));
const fixture = window.INITIAL_DATA;
const KEY = 'xiaoman-family-ledger-v1';
const colors = ['#9280b7','#d8b48d','#91b5ab','#a3b7d0','#d2a6ad','#b5b899'];
const categoryIcons = ['food','bag','car','book','health','home'];
let expenses = fixture.expenses.map(e => ({...e}));
let storageReady = true;
let storageMessage = '';
function validExpense(e) {
 return e && typeof e.id==='string' && validDate(e.date) && fixture.members.includes(e.member) && fixture.categories.includes(e.category) && Number.isSafeInteger(e.amount_fen) && e.amount_fen>0 && e.amount_fen<=999999999 && typeof e.note==='string';
}
try {
 const raw = localStorage.getItem(KEY);
 if (raw !== null) {
  const saved=JSON.parse(raw);
  if (!Array.isArray(saved) || !saved.every(validExpense) || new Set(saved.map(e=>e.id)).size!==saved.length) throw new Error('invalid');
  expenses=saved;
 }
} catch(e) {storageReady=false;storageMessage='无法读取本地数据。为保护原记录，暂时不能保存，请检查浏览器存储设置。';}
let month=fixture.business_date.slice(0,7), page=1, view='overview', editingId=null, selectedCategory=fixture.categories[0];
function money(fen) {return (fen/100).toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2});}
function escapeHTML(value) {return String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function sum(rows) {return rows.reduce((n,e)=>n+e.amount_fen,0);}
function validDate(value) {
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
 const date=new Date(value+'T12:00:00Z');
 return !Number.isNaN(date.getTime()) && date.toISOString().slice(0,10)===value && value>='1900-01-01' && value<='9999-12-31';
}
function shiftedMonth(value,offset) {const [y,m]=value.split('-').map(Number);const d=new Date(Date.UTC(y,m-1+offset,1));return d.toISOString().slice(0,7);}
function toast(message) {$('toast').textContent=message;$('toast').classList.add('show');clearTimeout(toast.timer);toast.timer=setTimeout(()=>$('toast').classList.remove('show'),3800);}
function optionList(items,first) {return (first?`<option value="">${first}</option>`:'')+items.map(v=>`<option value="${escapeHTML(v)}">${escapeHTML(v)}</option>`).join('');}
$('category-filter').innerHTML=optionList(fixture.categories,'全部分类');
$('member-filter').innerHTML=optionList(fixture.members,'全部成员');
$('entry-member').innerHTML=optionList(fixture.members);
$('month').value=month;
$('month').min='1900-01';$('month').max='9999-12';
$('entry-date').min='1900-01-01';$('entry-date').max=fixture.business_date;
$('today').textContent=fixture.business_date.replace(/-/g,'.')+' · '+['星期日','星期一','星期二','星期三','星期四','星期五','星期六'][new Date(fixture.business_date+'T12:00:00').getDay()];
function render() {
 const rows=expenses.filter(e=>e.date.slice(0,7)===month),total=sum(rows);
 const previous=sum(expenses.filter(e=>e.date.slice(0,7)===shiftedMonth(month,-1)));
 $('nav-count').textContent=expenses.length;
 $('total').textContent=money(total);$('donut-total').textContent=money(total);$('count').textContent=rows.length;
 $('comparison').textContent=previous ? `较上月${total>=previous?'增加':'减少'} ${Math.abs((total-previous)/previous*100).toFixed(1)}% · 上月 ¥${money(previous)}` : '上月暂无支出，慢慢记录生活';
 const [year,m]=month.split('-').map(Number);
 const days=month===fixture.business_date.slice(0,7)?Number(fixture.business_date.slice(-2)):new Date(year,m,0).getDate();
 $('average').textContent=money(Math.round(total/days));
 $('average-note').textContent=`按${month===fixture.business_date.slice(0,7)?'本月已过':'当月'} ${days} 天计算`;
 const activeMembers=fixture.members.filter(name=>rows.some(e=>e.member===name)).length;
 $('count-note').textContent=activeMembers ? `${activeMembers} 位家人，一起把生活记下来` : '记下第一笔，开启这个月的记录';
 const grouped=fixture.categories.map((name,i)=>({name,color:colors[i],total:sum(rows.filter(e=>e.category===name))})).sort((a,b)=>b.total-a.total);
 let angle=0;
 const stops=grouped.filter(g=>g.total).map(g=>{const start=angle;angle+=g.total/total*360;return `${g.color} ${start}deg ${angle}deg`;});
 $('donut').style.background=total?`conic-gradient(${stops.join(',')})`:'#eeeaf4';
 $('categories').innerHTML=grouped.map(g=>`<div class="legend-row"><span class="color-dot" style="background:${g.color}"></span><span>${g.name}</span><strong>¥${money(g.total)}</strong><small>${total?Math.round(g.total/total*100):0}%</small></div>`).join('');
 $('insight').textContent=total?`${grouped[0].name}是这个月最大的开支，占总支出的 ${Math.round(grouped[0].total/total*100)}%。`:'还没有支出，记一笔就能看见花销分布。';
 $('members').innerHTML=fixture.members.map((name,i)=>{
 const memberRows=rows.filter(e=>e.member===name),amount=sum(memberRows),percent=total?Math.round(amount/total*100):0;
 const color=['#a18bbd','#8faaa0','#c9aa81'][i];
 return `<div class="member-row"><span class="avatar" style="color:${color};background:${color}22">${name.slice(-1)}</span><div class="member-data"><div class="member-info"><span>${name}</span><small>${memberRows.length} 笔支出</small><strong>¥${money(amount)}</strong><span class="percent">${percent}%</span></div><div class="progress"><i style="background:${color};width:${percent}%"></i></div></div></div>`;
 }).join('');
 renderBills();
}
function renderBills() {
 const query=$('search').value.trim().toLowerCase(),cat=$('category-filter').value,member=$('member-filter').value;
 const result=expenses.filter(e=>($('all-months').checked||e.date.slice(0,7)===month)&&(!cat||e.category===cat)&&(!member||e.member===member)&&(!query||`${e.note} ${e.category} ${e.member} ${e.date}`.toLowerCase().includes(query))).sort((a,b)=>b.date.localeCompare(a.date)||b.id.localeCompare(a.id));
 const pages=Math.max(1,Math.ceil(result.length/6));page=Math.min(page,pages);
 $('result-count').textContent=`${result.length} 笔`;
 $('bills').innerHTML=result.slice((page-1)*6,page*6).map(e=>{
 const i=fixture.categories.indexOf(e.category);
 return `<tr><td><div class="bill-detail"><span class="category-icon" style="color:${colors[i]};background:${colors[i]}22">${icon(categoryIcons[i])}</span><div><div class="bill-note" title="${escapeHTML(e.note||e.category+'支出')}">${escapeHTML(e.note||e.category+'支出')}</div><div class="bill-category">${e.category}</div></div></div></td><td><span class="member-cell"><span class="member-dot">${e.member.slice(-1)}</span>${e.member}</span></td><td>${e.date.replaceAll('-','.')}</td><td class="amount-cell">− ¥${money(e.amount_fen)}</td><td class="action-cell"><button class="edit-button" data-edit="${escapeHTML(e.id)}" aria-label="修改${escapeHTML(e.note||e.category)}账单">修改</button></td></tr>`;
 }).join('');
 $('empty').hidden=result.length>0;
 $('filtered-total').textContent=`共 ${result.length} 笔支出，合计 ¥${money(sum(result))}`;
 $('page-info').textContent=`${page} / ${pages}`;
 $('prev-page').disabled=page===1;$('next-page').disabled=page===pages;
}
function changeView(next) {
 view=next;
 document.querySelectorAll('[data-view]').forEach(el=>el.classList.toggle('active',el.dataset.view===view));
 const titles={overview:['收支概览','每一笔，都是生活','把家里的开支记清楚，让日子更从容。'],bills:['全部账单','生活的每一笔，都在这里','找一找、改一改，让每一笔开支都有迹可循。'],members:['家庭成员','一家人的小日常','看见每位家人的支出，一起打理家的生活。']};
 const title=titles[view];$('page-name').textContent=title[0];$('page-title').textContent=title[1];$('page-subtitle').textContent=title[2];
 $('overview').hidden=view==='bills';$('ledger').hidden=view==='members';
 document.querySelector('.summary-grid').hidden=view==='members';document.querySelector('.category-panel').hidden=view==='members';
 document.querySelector('.charts-grid').style.gridTemplateColumns=view==='members'?'1fr':'';
 $('ledger-heading').textContent=view==='bills'?'全部账单':'最近账单';$('all-bills').hidden=view==='bills';
 page=1;render();
}
function setMonth(value) {if(!/^\d{4}-\d{2}$/.test(value)||value<'1900-01'||value>'9999-12')return;month=value;$('month').value=month;page=1;render();}
$('month').addEventListener('change',()=>{if($('month').value)setMonth($('month').value);else $('month').value=month;});
$('prev-month').onclick=()=>{if(month>'1900-01')setMonth(shiftedMonth(month,-1));};
$('next-month').onclick=()=>{if(month<'9999-12')setMonth(shiftedMonth(month,1));};
$('this-month').onclick=()=>{$('all-months').checked=false;setMonth(fixture.business_date.slice(0,7));};
document.querySelectorAll('[data-view]').forEach(el=>el.onclick=()=>changeView(el.dataset.view));
$('all-bills').onclick=()=>{changeView('bills');$('all-months').checked=true;renderBills();};
for(const id of ['search','category-filter','member-filter','all-months'])$(id).addEventListener(id==='search'?'input':'change',()=>{page=1;renderBills();});
$('reset-filters').onclick=()=>{$('search').value='';$('category-filter').value='';$('member-filter').value='';$('all-months').checked=false;page=1;renderBills();};
$('prev-page').onclick=()=>{page--;renderBills();};$('next-page').onclick=()=>{page++;renderBills();};
function renderChoices() {$('category-choices').innerHTML=fixture.categories.map((name,i)=>`<button type="button" class="choice ${name===selectedCategory?'selected':''}" data-category="${name}" aria-pressed="${name===selectedCategory}">${icon(categoryIcons[i])}<span>${name}</span></button>`).join('');}
function openEntry(id=null) {
 editingId=id;const row=id?expenses.find(e=>e.id===id):null;
 $('entry-form').reset();$('form-error').textContent='';
 $('dialog-title').textContent=row?'修改这笔账单':'记一笔开支';
 $('entry-amount').value=row?(row.amount_fen/100).toFixed(2):'';
 $('entry-date').value=row?row.date:fixture.business_date;
 $('entry-member').value=row?row.member:fixture.members[0];
 $('entry-note').value=row?row.note:'';selectedCategory=row?row.category:fixture.categories[0];
 renderChoices();$('entry-dialog').showModal();setTimeout(()=>$('entry-amount').focus(),50);
}
$('add').onclick=()=>openEntry();
$('bills').addEventListener('click',e=>{const button=e.target.closest('[data-edit]');if(button)openEntry(button.dataset.edit);});
$('category-choices').onclick=e=>{const button=e.target.closest('[data-category]');if(button){selectedCategory=button.dataset.category;renderChoices();}};
$('cancel').onclick=$('close-dialog').onclick=()=>$('entry-dialog').close();
$('entry-form').addEventListener('submit',event=>{
 event.preventDefault();const input=$('entry-amount').value.trim();
 function fail(message,id){$('form-error').textContent=message;if(id)$(id).focus();}
 if(!/^(?:0|[1-9]\d{0,6})(?:\.\d{1,2})?$/.test(input))return fail('请输入正确金额，最多两位小数，最高 9,999,999.99 元。','entry-amount');
 const [whole,fraction='']=input.split('.');const amount=Number(whole)*100+Number(fraction.padEnd(2,'0'));
 if(amount<=0)return fail('支出金额需要大于 0 元。','entry-amount');
 const date=$('entry-date').value;
 if(!validDate(date)||date>fixture.business_date)return fail('请选择有效日期，不能晚于今天。','entry-date');
 if(!fixture.members.includes($('entry-member').value)||!fixture.categories.includes(selectedCategory))return fail('请选择家庭成员和支出分类。');
 if(!storageReady)return fail(storageMessage);
 const entry={id:editingId||('E-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,9)),date,member:$('entry-member').value,category:selectedCategory,amount_fen:amount,note:$('entry-note').value.trim()};
 const candidate=editingId?expenses.map(e=>e.id===editingId?entry:e):[...expenses,entry];
 try{localStorage.setItem(KEY,JSON.stringify(candidate));}catch(e){return fail('保存失败：浏览器存储空间不足或已被禁用。请检查后重试，内容仍保留在这里。');}
 expenses=candidate;const wasEdit=Boolean(editingId);$('entry-dialog').close();
 if(!wasEdit){$('search').value='';$('category-filter').value='';$('member-filter').value='';$('all-months').checked=false;setMonth(date.slice(0,7));}else render();
 toast(wasEdit?'账单已修改，相关统计已更新':'已记下这笔开支，生活又清楚了一点');
});
render();
if(storageMessage){toast(storageMessage);document.querySelector('.local').textContent='本地存储不可用 · 暂不能保存';}
window.addEventListener('storage',event=>{if(event.key===KEY)location.reload();});
