/* All monetary calculations use integer fen. */
const $ = id => document.getElementById(id);
const KEY = 'xiaoman-expenses-v1';
const colors = ['#7fa58c','#b6c7a4','#e4c98e','#77a9a0','#c0b3ce','#ced8c6'];
const symbols = ['♧','▧','⇄','▱','♡','⌂'];
let fixture, expenses, month, editing = null, page = 'overview', toastTimer;
const money = fen => (fen / 100).toLocaleString('zh-CN', {minimumFractionDigits:2, maximumFractionDigits:2});
const escapeHtml = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const sum = rows => rows.reduce((total, row) => total + row.amount_fen, 0);
const percent = (n,total) => total ? (n / total * 100).toFixed(1) : '0.0';
const options = (values, placeholder) => (placeholder ? `<option value="">${placeholder}</option>` : '') + values.map(v => `<option value="${escapeHtml(v)}">${escapeHtml(v)}</option>`).join('');
const shiftMonth = (value, delta) => { const [y,m] = value.split('-').map(Number); const d = new Date(y,m-1+delta,1); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`; };
function toast(message){ $('toast').textContent=message; $('toast').classList.add('visible'); clearTimeout(toastTimer); toastTimer=setTimeout(()=>$('toast').classList.remove('visible'),3500); }
function persist(next){ try { localStorage.setItem(KEY, JSON.stringify(next)); expenses=next; return true; } catch(e){ $('form-error').textContent='保存失败：浏览器存储不可用或已满，请检查设置后重试。'; toast('保存失败，账单尚未更改'); return false; } }
function groups(rows, key, values){ return values.map((name,i)=>({name, total:sum(rows.filter(r=>r[key]===name)),count:rows.filter(r=>r[key]===name).length,color:colors[i]})); }
function render(){
  const rows=expenses.filter(r=>r.date.startsWith(month)), total=sum(rows), previous=sum(expenses.filter(r=>r.date.startsWith(shiftMonth(month,-1))));
  const cats=groups(rows,'category',fixture.categories).sort((a,b)=>b.total-a.total), top=cats[0];
  const days = month===fixture.business_date.slice(0,7) ? Number(fixture.business_date.slice(-2)) : new Date(Number(month.slice(0,4)),Number(month.slice(5)),0).getDate();
  $('month').value=month;
  $('period-note').textContent = month===fixture.business_date.slice(0,7) ? `截至 ${fixture.business_date.replaceAll('-',' / ')}` : '整月支出概览';
  const change = previous ? `较上月 <strong>${total>=previous?'↑':'↓'} ${percent(Math.abs(total-previous),previous)}%</strong>` : '上月暂无支出记录';
  $('stats').innerHTML=`<article class="stat"><div class="stat-label">本月总支出 <span class="stat-icon">◷</span></div><div class="stat-value"><small>¥</small>${money(total)}</div><div class="stat-sub">${change}</div></article><article class="stat"><div class="stat-label">本月记账 <span class="stat-icon">▤</span></div><div class="stat-value">${rows.length}<small> 笔</small></div><div class="stat-sub">生活中的每一笔，都算数</div></article><article class="stat"><div class="stat-label">日均支出 <span class="stat-icon">☷</span></div><div class="stat-value"><small>¥</small>${money(Math.round(total/days))}</div><div class="stat-sub">按${month===fixture.business_date.slice(0,7)?'本月已过':'全月'} ${days} 天计算</div></article><article class="stat"><div class="stat-label">支出最多的类别 <span class="stat-icon">♧</span></div><div class="stat-value category-value">${total ? escapeHtml(top.name) : '暂无支出'}</div><div class="stat-sub">${total ? `¥ ${money(top.total)} <span> · 占比 ${percent(top.total,total)}%</span>` : '记下第一笔，开启新的一月'}</div></article>`;
  let start=0; const stops=cats.map(c=>{const end=start+(total?c.total/total*100:0);const s=`${c.color} ${start}% ${end}%`;start=end;return s;});
  $('donut').style.background=total?`conic-gradient(${stops.join(',')})`:'#edf2e8';
  $('donut-total').textContent=money(total);
  $('legend').innerHTML=cats.map(c=>`<div class="legend-row"><i style="background:${c.color}"></i><span>${escapeHtml(c.name)}</span><b>${money(c.total)}</b><small>${Math.round(total?c.total/total*100:0)}%</small></div>`).join('');
  $('insight').innerHTML=total?`✧ &nbsp;这个月，<b>${escapeHtml(top.name)}</b>是家里最大的开支，占总支出的 <b>${percent(top.total,total)}%</b>。`:'✧ &nbsp;这个月还没有支出，点击「记一笔」开始记录。';
  $('members').innerHTML=groups(rows,'member',fixture.members).map(m=>`<div class="member-row"><div class="member-avatar">${escapeHtml(m.name.slice(-1))}</div><div class="member-data"><div class="member-top"><span>${escapeHtml(m.name)}<small>${m.count} 笔</small></span><b>¥ ${money(m.total)}<small>${percent(m.total,total)}%</small></b></div><div class="bar"><div style="width:${percent(m.total,total)}%"></div></div></div></div>`).join('');
  renderTrend(rows);renderBills();
}
function renderTrend(rows){
  const days=new Date(Number(month.slice(0,4)),Number(month.slice(5)),0).getDate();
  const daily=Array.from({length:days},(_,i)=>sum(rows.filter(r=>Number(r.date.slice(-2))===i+1)));
  const max=Math.max(10000,Math.ceil(Math.max(...daily)/10000)*10000), W=920,H=118, x=i=>42+i*(W-60)/(days-1), y=v=>100-v/max*80;
  const points=daily.map((v,i)=>`${x(i)},${y(v)}`).join(' ');
  const grid=[0,.5,1].map(p=>`<line x1="42" x2="910" y1="${y(max*p)}" y2="${y(max*p)}" stroke="#edf0e8" stroke-dasharray="3 4"/><text x="0" y="${y(max*p)+3}" fill="#a0aa97" font-size="9">${max*p/100}</text>`).join('');
  const ticks=[1,5,10,15,20,25,days].map(d=>`<text x="${x(d-1)}" y="120" text-anchor="middle" fill="#a0aa97" font-size="9">${d}日</text>`).join('');
  $('trend').innerHTML=`<svg viewBox="0 0 ${W} ${H+10}" preserveAspectRatio="none" role="img" aria-label="${month}每日支出趋势，最高单日${money(Math.max(...daily))}元"><defs><linearGradient id="area" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#87b19a" stop-opacity=".22"/><stop offset="100%" stop-color="#87b19a" stop-opacity=".01"/></linearGradient></defs>${grid}<polygon points="42,100 ${points} ${x(days-1)},100" fill="url(#area)"/><polyline points="${points}" fill="none" stroke="#7da68c" stroke-width="2" stroke-linejoin="round"/>${daily.map((v,i)=>`<circle cx="${x(i)}" cy="${y(v)}" r="${v?3:1.5}" fill="#7da68c"><title>${month}-${String(i+1).padStart(2,'0')}：¥ ${money(v)}</title></circle>`).join('')}${ticks}</svg>`;
}
function filteredRows(){const query=$('search').value.trim().toLowerCase();return expenses.filter(r=>($('all-months').checked||r.date.startsWith(month))&&(!$('category-filter').value||r.category===$('category-filter').value)&&(!$('member-filter').value||r.member===$('member-filter').value)&&(!query||[r.note,r.member,r.category,r.date].join(' ').toLowerCase().includes(query))).sort((a,b)=>b.date.localeCompare(a.date)||b.id.localeCompare(a.id));}
function renderBills(){
  const rows=filteredRows();$('bills-heading').firstChild.textContent=$('all-months').checked?'全部账单 ':'本月账单 ';$('bill-count').textContent=`${rows.length} 笔`;
  $('bill-list').innerHTML=rows.length?rows.map(r=>{const i=fixture.categories.indexOf(r.category);return `<tr><td><div class="expense-name"><span class="category-icon" style="background:${colors[i]}22;color:${colors[i]}">${symbols[i]}</span><div><strong>${escapeHtml(r.note||r.category+'支出')}</strong><small>${escapeHtml(r.category)}</small></div></div></td><td>${r.date.replaceAll('-',' / ')}</td><td><span class="member-pill"><i></i>${escapeHtml(r.member)}</span></td><td class="amount-cell">− ${money(r.amount_fen)}</td><td class="action-cell"><button class="edit" data-id="${escapeHtml(r.id)}" aria-label="编辑${escapeHtml(r.note||r.category)}">编辑</button></td></tr>`;}).join(''):'<tr><td colspan="5" class="empty"><b>这里还没有账单</b>试试调整筛选条件，或记下新的一笔。</td></tr>';
  $('results').textContent=`共 ${rows.length} 笔 · 支出合计 ¥ ${money(sum(rows))}`;
}
function openEditor(id){
  editing=id||null;const row=id?expenses.find(r=>r.id===id):null;
  $('editor-title').textContent=row?'编辑这笔支出':'记一笔支出';$('amount').value=row?(row.amount_fen/100).toFixed(2):'';$('date').value=row?row.date:fixture.business_date;$('category').value=row?row.category:fixture.categories[0];$('member').value=row?row.member:fixture.members[0];$('note').value=row?row.note:'';$('form-error').textContent='';$('delete').hidden=!row;$('editor').showModal();setTimeout(()=>$('amount').focus(),30);
}
function setPage(next){page=next;$('overview').hidden=page==='bills';document.querySelectorAll('[data-page]').forEach(b=>b.classList.toggle('active',b.dataset.page===page));$('breadcrumb-page').textContent=page==='bills'?'账单明细':'月度总览';$('page-title').innerHTML=page==='bills'?'每一笔生活，都有迹可循<span>。</span>':'家的每一笔，都心中有数<span>。</span>';$('page-description').textContent=page==='bills'?'查找、回顾、修改，家的账单都在这里。':'把日子记下来，让美好生活有迹可循。';}
async function init(){
  try{const response=await fetch('fixture.json');if(!response.ok)throw Error('load');fixture=await response.json();let saved=localStorage.getItem(KEY);expenses=saved?JSON.parse(saved):fixture.expenses.map(r=>({...r}));if(!Array.isArray(expenses)||!expenses.every(r=>typeof r.id==='string'&&Number.isSafeInteger(r.amount_fen)&&r.amount_fen>0&&typeof r.date==='string'&&fixture.members.includes(r.member)&&fixture.categories.includes(r.category)))throw Error('data');if(!saved)localStorage.setItem(KEY,JSON.stringify(expenses));}
  catch(e){$('stats').innerHTML='<div class="empty"><b>暂时无法读取账本</b>请通过本地 Web 服务打开页面，并确认浏览器允许本地存储。若曾保存过账本，请勿清除浏览器数据。</div>';return;}
  month=fixture.business_date.slice(0,7);$('category').innerHTML=options(fixture.categories);$('member').innerHTML=options(fixture.members);$('category-filter').innerHTML=options(fixture.categories,'全部类别');$('member-filter').innerHTML=options(fixture.members,'全部成员');$('date').max=fixture.business_date;
  $('add').onclick=()=>openEditor();$('close').onclick=$('cancel').onclick=()=>$('editor').close();$('editor').addEventListener('click',e=>{if(e.target===$('editor')){const r=$('editor').getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)$('editor').close();}});
  document.querySelectorAll('[data-page]').forEach(b=>b.onclick=()=>setPage(b.dataset.page));
  $('month').onchange=()=>{if(/^\d{4}-(0[1-9]|1[0-2])$/.test($('month').value)){month=$('month').value;render();}};
  $('previous').onclick=()=>{month=shiftMonth(month,-1);render();};$('next').onclick=()=>{month=shiftMonth(month,1);render();};
  $('search').oninput=renderBills;['category-filter','member-filter','all-months'].forEach(id=>$(id).onchange=renderBills);
  $('reset').onclick=()=>{$('search').value='';$('category-filter').value='';$('member-filter').value='';$('all-months').checked=false;renderBills();};
  $('bill-list').onclick=e=>{const b=e.target.closest('[data-id]');if(b)openEditor(b.dataset.id);};
  $('expense-form').onsubmit=e=>{
    e.preventDefault();const raw=$('amount').value.trim(), date=$('date').value;
    if(!/^\d{1,8}(\.\d{1,2})?$/.test(raw)){ $('form-error').textContent='请输入有效金额，最多 8 位整数和 2 位小数。';$('amount').focus();return; }
    const [whole,fraction='']=raw.split('.');const fen=Number(whole)*100+Number(fraction.padEnd(2,'0'));
    if(fen<=0){$('form-error').textContent='支出金额必须大于 0 元。';$('amount').focus();return;}
    const parsed=new Date(date+'T12:00:00');if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(parsed.getTime())||date< '1900-01-01'||date>fixture.business_date){$('form-error').textContent=`请选择 1900-01-01 至 ${fixture.business_date} 之间的有效日期。`;$('date').focus();return;}
    const row={id:editing||'E'+Date.now().toString(36)+Math.random().toString(36).slice(2,6),date,member:$('member').value,category:$('category').value,amount_fen:fen,note:$('note').value.trim()};
    if(!fixture.members.includes(row.member)||!fixture.categories.includes(row.category)){$('form-error').textContent='请选择家庭成员和支出类别。';return;}
    const next=editing?expenses.map(r=>r.id===editing?row:r):[...expenses,row];if(!persist(next))return;
    $('editor').close();month=date.slice(0,7);$('search').value='';$('category-filter').value='';$('member-filter').value='';render();toast(editing?'账单已更新，统计也同步更新了':'已记好这一笔');
  };
  $('delete').onclick=()=>{if(!editing||!confirm('确定删除这笔账单吗？删除后无法恢复。'))return;if(persist(expenses.filter(r=>r.id!==editing))){$('editor').close();render();toast('账单已删除');}};
  $('export').onclick=()=>{const rows=filteredRows();if(!rows.length){toast('没有可导出的账单');return;}const quote=v=>'"'+String(v).replace(/^[=+@-]/,"'$&").replaceAll('"','""')+'"';const csv='\ufeff'+[['日期','成员','类别','支出（元）','备注'],...rows.map(r=>[r.date,r.member,r.category,(r.amount_fen/100).toFixed(2),r.note])].map(row=>row.map(quote).join(',')).join('\r\n');const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8;'}));const a=document.createElement('a');a.href=url;a.download=`小满账本-${$('all-months').checked?'全部月份':month}.csv`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);toast('账单已导出为 CSV 文件');};
  render();
}
init();
