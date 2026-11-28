'use strict';
const paths={home:'M3 10 12 3l9 7M5 9v12h14V9M9 21v-8h6v8',grid:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',receipt:'M5 3h14v18l-3-2-4 2-4-2-3 2zM8 8h8M8 12h8',users:'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75',plus:'M12 5v14M5 12h14',left:'m15 6-6 6 6 6',right:'m9 6 6 6-6 6',down:'m6 9 6 6 6-6',wallet:'M20 8V5H4a2 2 0 0 0 0 4h17v11H4a2 2 0 0 1-2-2V7M21 12h-6v5h6M17 14.5h.01',calendar:'M4 5h16v16H4zM8 3v4M16 3v4M4 11h16M8 15h2M14 15h2',category:'m12 3 4 6H8zM3 14h7v7H3zM18 14a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7',search:'M10.5 3a7.5 7.5 0 1 0 0 15 7.5 7.5 0 0 0 0-15M16 16l5 5',close:'m6 6 12 12M6 18 18 6',check:'m5 12 4 4L19 6',edit:'m16 3 5 5L9 20l-6 1 1-6zM13 6l5 5',food:'M4 3v5a3 3 0 0 0 6 0V3M7 3v18M16 21v-8h4V3c-4 0-4 6-4 10',bag:'M5 7h14l2 14H3zM8 8V6a4 4 0 0 1 8 0v2',car:'m5 6-2 7v6h3v-3h12v3h3v-6l-2-7zM3 12h18M7 14h.01M17 14h.01',book:'M12 5C8 2 4 3 2 4v15c4-1 7-1 10 2 3-3 6-3 10-2V4c-2-1-6-2-10 1v16',health:'M9 3h6v6h6v6h-6v6H9v-6H3V9h6z'};
const icon=n=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[n]||paths.receipt}"/></svg>`;
document.querySelectorAll('[data-icon]').forEach(el=>el.innerHTML=icon(el.dataset.icon));
const $=id=>document.getElementById(id), seed=window.INITIAL_DATA, KEY='jiachang-expenses-v1';
const categories=seed.categories,members=seed.members;
const colors={'餐饮':'#b5be9b','日用':'#e3c99d','交通':'#a9b6b0','教育':'#8f9f7f','健康':'#d4b4a5','居住':'#c6ab83'};
const catIcons={'餐饮':'food','日用':'bag','交通':'car','教育':'book','健康':'health','居住':'home'};
const memberColors=['#a7b392','#d2b695','#a5b6b4'];
const escapeHTML=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=fen=>(fen/100).toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2});
const sum=arr=>arr.reduce((s,e)=>s+e.amount_fen,0);
let expenses,storageError=false;
try{const saved=localStorage.getItem(KEY);expenses=saved===null?structuredClone(seed.expenses):JSON.parse(saved);if(!Array.isArray(expenses)||expenses.some(e=>!Number.isSafeInteger(e.amount_fen)||e.amount_fen<=0||!members.includes(e.member)||!categories.includes(e.category)||!/^\d{4}-\d{2}-\d{2}$/.test(e.date)||typeof e.note!=='string'||typeof e.id!=='string'))throw Error('invalid');if(saved===null)localStorage.setItem(KEY,JSON.stringify(expenses));}catch(e){expenses=structuredClone(seed.expenses);storageError=true;}
let month=seed.business_date.slice(0,7),view='overview',limit=5,editingId=null,chosenCategory=categories[0],chosenMember=members[0];
$('month').value=month;
$('filter-category').innerHTML='<option value="">全部类别</option>'+categories.map(c=>`<option>${c}</option>`).join('');
$('filter-member').innerHTML='<option value="">全部成员</option>'+members.map(m=>`<option>${m}</option>`).join('');
function previousMonth(m,step=-1){const[y,n]=m.split('-').map(Number);const d=new Date(y,n-1+step,1);return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`;}
function monthRecords(){return expenses.filter(e=>e.date.startsWith(month));}
function render(){
 const records=monthRecords(),total=sum(records),prior=sum(expenses.filter(e=>e.date.startsWith(previousMonth(month))));
 $('month-total').textContent=money(total);$('donut-total').textContent='¥ '+money(total);$('record-count').textContent=records.length;$('record-days').textContent=new Set(records.map(e=>e.date)).size;
 $('comparison').innerHTML=prior?`<span class="change">${total>=prior?'↗':'↘'} ${Math.abs((total-prior)/prior*100).toFixed(1)}%</span> 较上月整月`:'上月暂无支出，记录从今天开始';
 const[y,m]=month.split('-').map(Number),days=month===seed.business_date.slice(0,7)?Number(seed.business_date.slice(-2)):month>seed.business_date.slice(0,7)?0:new Date(y,m,0).getDate();
 $('daily-average').textContent=money(days?Math.round(total/days):0);$('daily-caption').textContent=days?`按${month===seed.business_date.slice(0,7)?'本月已过':'全月'} ${days} 天计算`:'未来月份暂无日均支出';
 const grouped=categories.map(category=>({category,total:sum(records.filter(e=>e.category===category))})).sort((a,b)=>b.total-a.total);
 const top=grouped[0];$('top-category').textContent=total?top.category:'暂无支出';$('top-category-caption').textContent=total?`¥ ${money(top.total)} · 占本月 ${(top.total/total*100).toFixed(1)}%`:'记下第一笔日常吧';
 let angle=0;const segments=grouped.map(g=>{const start=angle;angle+=total?g.total/total*360:0;return `${colors[g.category]} ${start}deg ${angle}deg`;});
 $('donut').style.background=total?`conic-gradient(${segments.join(',')})`:'#edf0e6';
 $('category-legend').innerHTML=grouped.map(g=>`<div class="legend-row"><span class="legend-dot" style="background:${colors[g.category]}"></span><span>${g.category}</span><span class="value">¥ ${money(g.total)}</span><span class="percent">${total?(g.total/total*100).toFixed(0):0}%</span></div>`).join('');
 $('insight').innerHTML=total?`✧ &nbsp; 本月花在 <strong>${top.category}</strong> 上最多，占家庭总支出的 <strong>${(top.total/total*100).toFixed(1)}%</strong>。`:'✧ &nbsp; 一笔小记录，就是了解家庭开支的开始。';
 $('member-bars').innerHTML=members.map((member,i)=>{const rec=records.filter(e=>e.member===member),n=sum(rec);return `<div class="member-row"><span class="avatar" style="background:${memberColors[i]}30;color:${memberColors[i]}">${member[0]}</span><div class="member-info"><div class="member-line"><span><strong>${member}</strong><small>${rec.length} 笔</small></span><span><b>¥ ${money(n)}</b><small>${total?(n/total*100).toFixed(0):0}%</small></span></div><div class="bar-track"><div class="bar-fill" style="width:${total?n/total*100:0}%;background:${memberColors[i]}"></div></div></div></div>`;}).join('');
 $('member-details').innerHTML=members.map((member,i)=>{const rec=records.filter(e=>e.member===member);return `<article class="detail-card"><span class="avatar" style="background:${memberColors[i]}30">${member[0]}</span><h3>${member}</h3><strong>¥ ${money(sum(rec))}</strong><p>${month.replace('-','年')}月 · ${rec.length} 笔支出</p><button class="text-button" data-member="${member}">查看成员账单 ${icon('right')}</button></article>`;}).join('');
 renderBills();
}
function renderBills(){
 const q=$('search').value.trim().toLowerCase(),category=$('filter-category').value,member=$('filter-member').value;
 const filtered=expenses.filter(e=>($('filter-range').value==='all'||e.date.startsWith(month))&&(!category||e.category===category)&&(!member||e.member===member)&&(!q||`${e.note} ${e.category} ${e.member} ${e.date} ${money(e.amount_fen)}`.toLowerCase().includes(q))).sort((a,b)=>b.date.localeCompare(a.date)||b.id.localeCompare(a.id));
 $('bill-count').textContent=filtered.length+' 笔';$('empty').hidden=filtered.length>0;
 $('bill-rows').innerHTML=filtered.slice(0,limit).map(e=>`<tr><td><div class="bill-detail"><span class="category-icon" style="background:${colors[e.category]}22;color:${colors[e.category]}">${icon(catIcons[e.category])}</span><div><strong>${escapeHTML(e.note||e.category+'支出')}</strong><small>${e.category}</small></div></div></td><td><span class="table-member"><span class="avatar" style="background:${memberColors[members.indexOf(e.member)]}25">${e.member[0]}</span>${e.member}</span></td><td>${e.date.replaceAll('-','.')}</td><td class="amount-cell">− ¥ ${money(e.amount_fen)}</td><td class="edit-cell"><button class="edit-btn" data-edit="${escapeHTML(e.id)}" aria-label="修改${escapeHTML(e.note||e.category)}账单">${icon('edit')}修改</button></td></tr>`).join('');
 $('filtered-total').textContent=`共 ${filtered.length} 笔 · 合计 ¥ ${money(sum(filtered))}`;$('show-more').hidden=filtered.length<=limit;
}
function setView(next){view=next;document.querySelectorAll('.nav-item').forEach(b=>b.classList.toggle('active',b.dataset.view===view));$('overview-view').hidden=view!=='overview';$('members-view').hidden=view!=='members';$('bills-panel').hidden=view==='members';$('all-bills').hidden=view!=='overview';$('crumb').textContent={overview:'收支概览',bills:'全部账单',members:'家庭成员'}[view];$('page-title').innerHTML={overview:'家里的开支，一目了然',bills:'每一笔日常，都在这里',members:'一家人的生活，一起记录'}[view]+'<span class="title-dot">.</span>';$('page-subtitle').textContent={overview:'记下每一笔小日常，让生活更有底。',bills:'找一找、改一改，让每一笔账都清清楚楚。',members:'看见每个人的日常，照顾好共同的家。'}[view];$('bills-title').firstChild.textContent=view==='overview'?'最近账单 ':'全部账单 ';limit=view==='overview'?5:20;renderBills();}
function setMonth(value){if(!/^\d{4}-\d{2}$/.test(value)||value<'1900-01'||value>'2100-12'){showToast('请选择 1900 至 2100 年之间的月份');$('month').value=month;return;}month=value;$('month').value=month;render();}
$('month').min='1900-01';$('month').max='2100-12';$('month').addEventListener('change',e=>setMonth(e.target.value));$('prev-month').onclick=()=>setMonth(previousMonth(month));$('next-month').onclick=()=>setMonth(previousMonth(month,1));
document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>setView(b.dataset.view));document.querySelector('.brand').onclick=()=>setView('overview');
$('all-bills').onclick=()=>{$('filter-range').value='all';setView('bills');};
['search','filter-category','filter-member','filter-range'].forEach(id=>$(id).addEventListener(id==='search'?'input':'change',()=>{limit=view==='overview'?5:20;renderBills();}));
$('show-more').onclick=()=>{limit+=20;renderBills();};
$('member-details').onclick=e=>{const b=e.target.closest('[data-member]');if(b){$('filter-member').value=b.dataset.member;$('filter-category').value='';$('filter-range').value='month';$('search').value='';setView('bills');}};
function renderChoices(){
 $('category-options').innerHTML=categories.map(c=>`<button type="button" class="option ${c===chosenCategory?'selected':''}" data-category="${c}" aria-pressed="${c===chosenCategory}">${icon(catIcons[c])}${c}</button>`).join('');
 $('member-options').innerHTML=members.map(m=>`<button type="button" class="option ${m===chosenMember?'selected':''}" data-person="${m}" aria-pressed="${m===chosenMember}">${m}</button>`).join('');
}
function openForm(id=null){editingId=id;const e=id?expenses.find(x=>x.id===id):null;if(id&&!e)return;$('expense-form').reset();$('form-error').textContent='';$('dialog-title').textContent=e?'修改这笔账单':'记下一笔日常';$('amount').value=e?(e.amount_fen/100).toFixed(2):'';$('expense-date').value=e?e.date:seed.business_date;$('expense-date').max=seed.business_date;$('expense-date').min='1900-01-01';$('note').value=e?e.note:'';if(e){chosenCategory=e.category;chosenMember=e.member;}renderChoices();$('expense-dialog').showModal();setTimeout(()=>$('amount').focus(),30);}
$('category-options').onclick=e=>{const b=e.target.closest('[data-category]');if(b){chosenCategory=b.dataset.category;renderChoices();}};
$('member-options').onclick=e=>{const b=e.target.closest('[data-person]');if(b){chosenMember=b.dataset.person;renderChoices();}};
$('add').onclick=()=>openForm();$('bill-rows').onclick=e=>{const b=e.target.closest('[data-edit]');if(b)openForm(b.dataset.edit);};
$('close-dialog').onclick=$('cancel').onclick=()=>$('expense-dialog').close();
$('expense-form').onsubmit=e=>{e.preventDefault();const raw=$('amount').value.trim(),date=$('expense-date').value;const fail=(message,id)=>{$('form-error').textContent=message;$(id).focus();};if(!/^(?:0|[1-9]\d{0,6})(?:\.\d{1,2})?$/.test(raw))return fail('请输入有效金额，最多两位小数，且不超过 9,999,999.99 元。','amount');const [yuan,fraction='']=raw.split('.'),fen=Number(yuan)*100+Number(fraction.padEnd(2,'0'));if(fen<=0)return fail('支出金额需要大于 0 元。','amount');if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||date<'1900-01-01'||date>seed.business_date||!Number.isFinite(new Date(date+'T00:00:00Z').getTime())||new Date(date+'T00:00:00Z').toISOString().slice(0,10)!==date)return fail('请选择有效日期，且不能晚于今天（2026年11月28日）。','expense-date');
 const entry={id:editingId||'E'+Date.now().toString(36)+Math.random().toString(36).slice(2,7),date,member:chosenMember,category:chosenCategory,amount_fen:fen,note:$('note').value.trim()};
 const next=editingId?expenses.map(x=>x.id===editingId?entry:x):[...expenses,entry];
 try{localStorage.setItem(KEY,JSON.stringify(next));}catch(err){$('form-error').textContent='保存失败：浏览器存储不可用或空间不足。请保留此窗口并检查浏览器设置。';return;}
 const wasEditing=!!editingId;expenses=next;month=date.slice(0,7);$('month').value=month;$('filter-category').value='';$('filter-member').value='';$('search').value='';$('filter-range').value='month';limit=view==='overview'?5:20;render();$('expense-dialog').close();showToast(wasEditing?'账单已修改，家庭支出已同步更新':'记好啦！这笔日常已保存');
};
let toastTimer;function showToast(message){$('toast').textContent=message;$('toast').classList.add('visible');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').classList.remove('visible'),4200);}
window.addEventListener('storage',e=>{if(e.key===KEY&&e.newValue){try{const updated=JSON.parse(e.newValue);if(Array.isArray(updated)){expenses=updated;render();showToast('已同步此浏览器其他页面的账单');}}catch(err){showToast('其他页面的数据未能读取，请刷新重试');}}});
render();if(storageError){document.querySelector('.local-status').innerHTML='⚠ 本地数据读取异常，请检查浏览器';showToast('本地数据无法读取，当前展示示例数据；保存前请检查浏览器存储设置。');}
