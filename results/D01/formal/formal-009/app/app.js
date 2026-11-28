'use strict';
(() => {
  const seed = window.LEDGER_SEED;
  const KEY = 'jiachang-ledger-v1';
  const colors = ['#78956a', '#b5c791', '#d3b881', '#466950', '#c4a38e', '#9cae86'];
  const icons = ['♨', '▧', '↗', '▤', '♡', '⌂'];
  const $ = id => document.getElementById(id);
  const escape = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const money = fen => (fen / 100).toLocaleString('zh-CN', {minimumFractionDigits:2,maximumFractionDigits:2});
  const sum = rows => rows.reduce((n, e) => n + e.amount_fen, 0);
  const percentage = (part, total) => total ? Math.round(part / total * 100) : 0;
  const validDate = date => /^\d{4}-\d{2}-\d{2}$/.test(date) && date >= '1900-01-01' && date <= '9999-12-31' && !Number.isNaN(Date.parse(date)) && new Date(date + 'T12:00:00Z').toISOString().slice(0,10) === date;
  function validateRows(rows) {
    if (!Array.isArray(rows)) throw Error('账本数据格式异常');
    const ids = new Set();
    for (const e of rows) {
      if (!e || typeof e.id !== 'string' || ids.has(e.id) || !validDate(e.date) || !seed.members.includes(e.member) || !seed.categories.includes(e.category) || !Number.isSafeInteger(e.amount_fen) || e.amount_fen <= 0 || typeof e.note !== 'string') throw Error('账本数据格式异常');
      ids.add(e.id);
    }
    if (!Number.isSafeInteger(sum(rows))) throw Error('账本累计金额超出支持范围');
    return rows;
  }
  let expenses = [], storageBlocked = false;
  function readSaved() {
    const raw = localStorage.getItem(KEY);
    if (raw === null) return null;
    const saved = JSON.parse(raw);
    if (saved.version !== 1) throw Error('账本版本无法识别');
    return validateRows(saved.expenses);
  }
  try {
    expenses = readSaved();
    if (expenses === null) {
      expenses = structuredClone(seed.expenses);
      localStorage.setItem(KEY, JSON.stringify({version:1,expenses}));
    }
  } catch (error) {
    storageBlocked = true;
    expenses = structuredClone(seed.expenses);
  }
  let view = 'overview', month = seed.business_date.slice(0,7), editingId = null, editingSnapshot = null, chosenCategory = seed.categories[0], toastTimer;
  const monthRows = () => expenses.filter(e => e.date.startsWith(month));
  const categoryTotal = (rows, category) => sum(rows.filter(e => e.category === category));
  function toast(message) {
    $('toast').textContent = message; $('toast').hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(() => { $('toast').hidden = true; }, 4500);
  }
  function monthShift(value, step) {
    const [y,m] = value.split('-').map(Number);
    const date = new Date(0); date.setUTCFullYear(y, m - 1 + step, 1);
    return date.toISOString().slice(0,7);
  }
  function setMonth(value) {
    if (!/^\d{4}-\d{2}$/.test(value) || value < '1900-01' || value > '9999-12') { $('month').value = month; return; }
    month = value; $('month').value = month; render();
  }
  function switchView(next) {
    view = next;
    document.querySelectorAll('[data-view]').forEach(b => { b.classList.toggle('active', b.dataset.view === next); b.setAttribute('aria-current', b.dataset.view === next ? 'page' : 'false'); });
    const titles = {overview:['生活有数，心里有底','把每一笔日常记下来，看见一家人的生活。','账本概览'], bills:['每一笔日常，都在这里','找一笔旧账，或给生活添一笔新的记录。','全部账单'],members:['一家人的生活，一起记','看见每个人的日常，也看见我们共同的家。','家庭成员']};
    $('page-title').textContent = titles[next][0]; $('page-subtitle').textContent = titles[next][1]; $('crumb').textContent = titles[next][2];
    $('overview-view').hidden = next !== 'overview'; $('members-view').hidden = next !== 'members'; $('bills-panel').hidden = next === 'members';
    $('filters').hidden = next !== 'bills'; $('all-bills').hidden = next === 'bills'; $('bill-heading').textContent = next === 'bills' ? '全部账单' : '最近账单';
    render();
  }
  function render() {
    const rows = monthRows(), total = sum(rows), previous = sum(expenses.filter(e => e.date.startsWith(monthShift(month,-1))));
    $('total').textContent = '¥ ' + money(total); $('donut-total').textContent = money(total); $('count').textContent = rows.length;
    let days;
    if (month === seed.business_date.slice(0,7)) days = Number(seed.business_date.slice(8));
    else if (month > seed.business_date.slice(0,7)) days = 0;
    else days = new Date(Number(month.slice(0,4)), Number(month.slice(5)), 0).getDate();
    $('daily').textContent = days ? '¥ ' + money(Math.round(total / days)) : '—';
    $('daily-caption').textContent = days ? `按${month === seed.business_date.slice(0,7) ? '本月已过' : '该月'} ${days} 天计算` : '未来月份暂不计算日均';
    $('comparison').textContent = previous ? `${total >= previous ? '↑' : '↓'} 比上月${total >= previous ? '增加' : '减少'} ${Math.abs((total-previous)/previous*100).toFixed(1)}%` : '上月暂无支出记录';
    $('period-hint').textContent = month === seed.business_date.slice(0,7) ? '每一笔，都算数' : `${month.replace('-', ' 年 ')} 月的家庭日常`;
    const groups = seed.categories.map((name,i) => ({name,color:colors[i],amount:categoryTotal(rows,name)})).sort((a,b) => b.amount-a.amount);
    let offset = 0;
    const stops = groups.filter(g=>g.amount).map(g => {const start=offset; offset += g.amount/total*100; return `${g.color} ${start}% ${offset}%`;});
    $('donut').style.background = total ? `conic-gradient(${stops.join(',')})` : '#edf0e7';
    $('donut').setAttribute('role','img'); $('donut').setAttribute('aria-label',`分类支出图，总计 ${money(total)} 元`);
    $('category-list').innerHTML = groups.map(g => `<div class="category-row"><i style="background:${g.color}"></i><span>${g.name}</span><strong>¥ ${money(g.amount)}</strong><small>${percentage(g.amount,total)}%</small></div>`).join('');
    $('insight').innerHTML = total ? `↗ &nbsp; 本月 <b>${groups[0].name}</b> 支出最多，占总支出的 <b>${percentage(groups[0].amount,total)}%</b>。小小记录，让花钱更有数。` : '♡ &nbsp; 这个月还没有记录，给日常留下一笔吧。';
    $('member-list').innerHTML = seed.members.map((name,i) => {
      const own = rows.filter(e=>e.member===name), amount = sum(own);
      return `<button class="member-row" data-member="${name}" aria-label="查看${name}的本月账单"><span class="avatar avatar-${i}">${name.slice(-1)}</span><div class="member-info"><div class="member-top"><span>${name}</span><strong>¥ ${money(amount)}</strong></div><div class="bar"><span style="width:${percentage(amount,total)}%;background:${['#8fa681','#b5a581','#c8aa93'][i]}"></span></div><div class="member-meta"><span>${own.length} 笔支出</span><span>${percentage(amount,total)}%</span></div></div></button>`;
    }).join('');
    $('member-cards').innerHTML = seed.members.map((name,i) => { const own=rows.filter(e=>e.member===name); return `<button class="member-card" data-member="${name}"><span class="avatar avatar-${i}">${name.slice(-1)}</span><h3>${name}</h3><strong>¥ ${money(sum(own))}</strong><p>${own.length} 笔记录 · 占本月 ${percentage(sum(own),total)}%</p><small>查看本月账单 ↗</small></button>`; }).join('');
    renderBills();
  }
  function renderBills() {
    let rows = view === 'bills' && $('all-time').checked ? [...expenses] : monthRows();
    if (view === 'bills') {
      const query = $('search').value.trim().toLowerCase();
      rows = rows.filter(e => (!$('filter-category').value || e.category === $('filter-category').value) && (!$('filter-member').value || e.member === $('filter-member').value) && (!query || `${e.note} ${e.member} ${e.category} ${e.date}`.toLowerCase().includes(query)));
    }
    rows.sort((a,b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
    const shown = view === 'overview' ? rows.slice(0,5) : rows;
    $('bill-count').textContent = `${rows.length} 笔`;
    $('bills-body').innerHTML = shown.map(e=> {
      const i=seed.categories.indexOf(e.category), mi=seed.members.indexOf(e.member);
      return `<tr><td><div class="bill-name"><span class="category-icon">${icons[i]}</span><div><strong title="${escape(e.note || e.category)}">${escape(e.note || e.category)}</strong><small>${e.category} · ${e.date.slice(5).replace('-', '月')}日</small></div></div></td><td><span class="mini-member"><span class="avatar avatar-${mi}">${e.member.slice(-1)}</span>${e.member}</span></td><td>${e.date.replaceAll('-','.')}</td><td class="amount-column">− ${money(e.amount_fen)}</td><td class="action-column"><button class="edit-button" data-edit="${escape(e.id)}" aria-label="修改${escape(e.note || e.category)}">修改</button></td></tr>`;
    }).join('');
    $('empty').hidden = shown.length > 0;
    $('table-footer').innerHTML = `<span>${view === 'overview' ? `最近 ${shown.length} 笔 / 本月共 ${rows.length} 笔` : `找到 ${rows.length} 笔账单 · 合计 ¥ ${money(sum(rows))}`}</span><span>点击「修改」，随时调整记录</span>`;
  }
  function resetFilters() { $('search').value=''; $('filter-category').value=''; $('filter-member').value=''; $('all-time').checked=false; }
  function openExpense(id = null) {
    editingId = id;
    const e = expenses.find(e=>e.id===id);
    editingSnapshot = e ? JSON.stringify(e) : null;
    $('dialog-title').textContent = e ? '修改这笔账单' : '记一笔日常';
    $('amount').value = e ? (e.amount_fen/100).toFixed(2) : '';
    $('member').value = e ? e.member : seed.members[0];
    $('date').value = e ? e.date : seed.business_date;
    $('date').max = seed.business_date;
    $('date').min = '1900-01-01';
    $('note').value = e ? e.note : '';
    chosenCategory = e ? e.category : seed.categories[0];
    $('form-error').textContent=''; renderCategoryOptions(); $('expense-dialog').showModal(); $('amount').focus();
  }
  function renderCategoryOptions() {
    $('category-options').innerHTML = seed.categories.map((name,i) => `<button class="category-option ${chosenCategory===name?'selected':''}" type="button" data-category="${name}" aria-pressed="${chosenCategory===name}"><span>${icons[i]}</span>${name}</button>`).join('');
  }
  function closeDialog() { $('expense-dialog').close(); }
  $('expense-form').addEventListener('submit', event => {
    event.preventDefault();
    const fail = (message, field) => { $('form-error').textContent=message; if(field) $(field).focus(); };
    const value = $('amount').value.trim();
    if (!/^\d{1,8}(\.\d{1,2})?$/.test(value)) return fail('请输入有效金额，最多两位小数，且小于 1 亿元。','amount');
    const [yuan, fraction=''] = value.split('.');
    const fen = Number(yuan)*100 + Number(fraction.padEnd(2,'0'));
    if (fen <= 0) return fail('支出金额必须大于 0 元。','amount');
    const date = $('date').value;
    if (!validDate(date) || date > seed.business_date) return fail('请选择 1900 年起、不晚于今天的有效日期。','date');
    if (storageBlocked) return fail('浏览器存储不可用或已有数据异常，未保存。请保留现有浏览器数据，检查存储权限后重试。');
    const entry = {id:editingId || 'E-' + crypto.randomUUID(),date,member:$('member').value,category:chosenCategory,amount_fen:fen,note:$('note').value.trim()};
    try {
      const latest = readSaved();
      if (latest === null) throw Error('存储已在其他页面清除，请刷新后重试。');
      if (editingId && JSON.stringify(latest.find(e=>e.id===editingId)) !== editingSnapshot) throw Error('这笔账单已在其他页面更新。请关闭窗口，重新打开后修改。');
      const next = editingId ? latest.map(e=>e.id===editingId?entry:e) : [...latest,entry];
      validateRows(next);
      localStorage.setItem(KEY,JSON.stringify({version:1,expenses:next}));
      expenses=next;
    } catch (error) { return fail('保存失败：'+error.message); }
    month=date.slice(0,7); $('month').value=month;
    resetFilters(); closeDialog(); render(); toast(editingId ? '账单已修改，统计已同步更新' : '记好啦！又一笔日常被好好收下');
  });
  $('filter-category').innerHTML = '<option value="">全部分类</option>'+seed.categories.map(n=>`<option>${n}</option>`).join('');
  $('filter-member').innerHTML = '<option value="">全部成员</option>'+seed.members.map(n=>`<option>${n}</option>`).join('');
  $('member').innerHTML = seed.members.map(n=>`<option>${n}</option>`).join('');
  document.querySelectorAll('[data-view]').forEach(b=>b.addEventListener('click',()=>switchView(b.dataset.view)));
  $('month').min='1900-01'; $('month').max='9999-12';
  $('month').addEventListener('change',()=>setMonth($('month').value));
  $('prev-month').addEventListener('click',()=>{if(month>'1900-01')setMonth(monthShift(month,-1));});
  $('next-month').addEventListener('click',()=>{if(month<'9999-12')setMonth(monthShift(month,1));});
  $('this-month').addEventListener('click',()=>setMonth(seed.business_date.slice(0,7)));
  $('add-button').addEventListener('click',()=>openExpense()); $('empty-add').addEventListener('click',()=>openExpense());
  $('close-dialog').addEventListener('click',closeDialog); $('cancel-dialog').addEventListener('click',closeDialog);
  $('category-options').addEventListener('click',e=>{const b=e.target.closest('[data-category]');if(b){chosenCategory=b.dataset.category;renderCategoryOptions();}});
  $('bills-body').addEventListener('click',e=>{const b=e.target.closest('[data-edit]');if(b)openExpense(b.dataset.edit);});
  function memberClick(event) {const b=event.target.closest('[data-member]');if(b){resetFilters();$('filter-member').value=b.dataset.member;switchView('bills');}}
  $('member-list').addEventListener('click',memberClick); $('member-cards').addEventListener('click',memberClick);
  $('member-detail').addEventListener('click',()=>switchView('members'));
  $('all-bills').addEventListener('click',()=>{resetFilters();switchView('bills');});
  ['search','filter-category','filter-member','all-time'].forEach(id=>$(id).addEventListener(id==='search'?'input':'change',renderBills));
  $('reset-filters').addEventListener('click',()=>{resetFilters();renderBills();});
  window.addEventListener('storage', event=>{if(event.key===KEY){try{const fresh=readSaved();if(fresh!==null){expenses=fresh;render();toast('账本已与此浏览器的其他页面同步');}}catch{toast('其他页面的账本数据异常，请检查后重试');}}});
  render();
  if(storageBlocked){const status=document.querySelector('.local-status');status.textContent='存储异常 · 当前仅可查看';status.style.color='#b9523e';$('page-subtitle').textContent='本地存储异常，当前显示示例数据；原数据未被覆盖。';toast('本地保存不可用，原数据未被覆盖。请检查浏览器存储。');}
})();
