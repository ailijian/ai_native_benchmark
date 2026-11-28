'use strict';
const icons = {
 sprout:'<path d="M12 21V10M12 14C5 15 3 10 3 5c6 0 10 3 9 9ZM12 10C12 4 17 2 21 3c0 5-3 9-9 9"/>',
 home:'<path d="m3 10 9-7 9 7v10H3Z"/><path d="M9 20v-7h6v7"/>',
 grid:'<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
 receipt:'<path d="M5 3h14v18l-3-2-4 2-4-2-3 2Z"/><path d="M9 8h6M9 12h6"/>',
 plus:'<path d="M12 5v14M5 12h14"/>',left:'<path d="m14 6-6 6 6 6"/>',right:'<path d="m9 6 6 6-6 6"/>',
 calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4M17 3v4M3 10h18M8 14h2M14 14h2M8 17h2"/>',
 wallet:'<path d="M20 8V5H5a2 2 0 0 0 0 4h16v11H5a2 2 0 0 1-2-2V7"/><path d="M21 12h-5v5h5"/><path d="M17 14.5h.1"/>',
 chart:'<path d="M12 3v9h9A9 9 0 1 1 12 3Z"/><path d="M16 3.9A9 9 0 0 1 20.1 8H16Z"/>',
 users:'<circle cx="9" cy="7" r="3"/><path d="M3 21v-3a6 6 0 0 1 12 0v3M16 4a3 3 0 0 1 0 6M18 14a5 5 0 0 1 3 5v2"/>',
 heart:'<path d="M20.5 4.7a5 5 0 0 0-7.1 0L12 6.1l-1.4-1.4a5 5 0 1 0-7.1 7.1L12 21l8.5-9.2a5 5 0 0 0 0-7.1Z"/>',
 sparkles:'<path d="m12 3 2.3 6.7L21 12l-6.7 2.3L12 21l-2.3-6.7L3 12l6.7-2.3ZM20 2v4M18 4h4"/>',
 search:'<circle cx="10" cy="10" r="6"/><path d="m15 15 5 5"/>',close:'<path d="m6 6 12 12M18 6 6 18"/>',check:'<path d="m5 12 4 4L19 6"/>',
 food:'<path d="M5 3v6a3 3 0 0 0 6 0V3M8 3v18M19 21V3c-4 1-5 9 0 10"/>',
 bag:'<path d="M4 7h16l1 14H3ZM8 7V6a4 4 0 0 1 8 0v1"/>',
 car:'<path d="m5 6 2-3h10l2 3 2 5v7H3v-7ZM3 10h18M5 18v3M19 18v3M6 14h2M16 14h2"/>',
 book:'<path d="M12 5C9 3 5 3 2 4v15c3-1 7-1 10 1 3-2 7-2 10-1V4c-3-1-7-1-10 1ZM12 5v15"/>',
 health:'<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M9 5V3h6v2M12 9v8M8 13h8"/>'
};
const $ = id => document.getElementById(id);
const svg = name => `<svg viewBox="0 0 24 24" aria-hidden="true">${icons[name] || icons.receipt}</svg>`;
document.querySelectorAll('[data-icon]').forEach(el => el.innerHTML = svg(el.dataset.icon));
const escapeHTML = value => String(value).replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const KEY = 'xiaoman.family-ledger.v1';
const palette = ['#52734b','#8da36a','#b9c891','#dbdfb5','#c3b797','#a8bcad'];
const categoryIcons = {'餐饮':'food','日用':'bag','交通':'car','教育':'book','健康':'health','居住':'home'};
let fixture, expenses = [], selectedMonth = '2026-11', page = 'overview', editingId = null, toastTimer;
const sum = rows => rows.reduce((total, row) => total + row.amount_fen, 0);
function money(fen) {
 const sign = fen < 0 ? '-' : '';
 const value = Math.abs(fen);
 return sign + Math.floor(value / 100).toLocaleString('zh-CN') + '.' + String(value % 100).padStart(2, '0');
}
function amountToFen(value) {
 if (!/^(?:0|[1-9]\d{0,5})(?:\.\d{1,2})?$/.test(value)) throw new Error('请输入有效金额（0.01～999,999.99 元，最多两位小数）。');
 const [yuan, cents = ''] = value.split('.');
 const fen = Number(yuan) * 100 + Number(cents.padEnd(2, '0'));
 if (fen <= 0) throw new Error('支出金额必须大于 0 元。');
 return fen;
}
function validDate(date) {
 if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < '1900-01-01') return false;
 const d = new Date(date + 'T12:00:00Z');
 return !isNaN(d.getTime()) && d.toISOString().slice(0,10) === date;
}
function validateLedger(rows) {
 if (!Array.isArray(rows)) throw new Error('账单格式异常');
 const ids = new Set();
 for (const row of rows) {
  if (!row || typeof row.id !== 'string' || ids.has(row.id) || !validDate(row.date) || !fixture.members.includes(row.member) || !fixture.categories.includes(row.category) || !Number.isSafeInteger(row.amount_fen) || row.amount_fen <= 0 || row.amount_fen > 99999999 || typeof row.note !== 'string' || row.note.length > 100) throw new Error('账单数据异常');
  ids.add(row.id);
 }
 if (!Number.isSafeInteger(sum(rows))) throw new Error('累计金额超出支持范围');
 return rows;
}
function previousMonth(month) {
 const [year, m] = month.split('-').map(Number);
 return m === 1 ? `${year-1}-12` : `${year}-${String(m-1).padStart(2,'0')}`;
}
function monthRows(month) { return expenses.filter(row => row.date.startsWith(month + '-')); }
function notify(message) {
 $('toast').textContent = message; $('toast').hidden = false;
 clearTimeout(toastTimer); toastTimer = setTimeout(() => $('toast').hidden = true, 3500);
}
function render() {
 const rows = monthRows(selectedMonth), total = sum(rows), prior = sum(monthRows(previousMonth(selectedMonth)));
 $('month-picker').value = selectedMonth;
 $('total').textContent = money(total);
 $('count').textContent = rows.length;
 $('comparison').textContent = prior ? `${total > prior ? '↑' : total < prior ? '↓' : '—'} ${Math.abs((total-prior)/prior*100).toFixed(1)}%` : (total ? '上月无支出' : '暂无变化');
 const [year, month] = selectedMonth.split('-').map(Number);
 const days = selectedMonth === fixture.business_date.slice(0,7) ? Number(fixture.business_date.slice(8)) : new Date(Date.UTC(year,month,0)).getUTCDate();
 $('daily').textContent = money(Math.round(total/days));
 $('daily-note').textContent = selectedMonth === fixture.business_date.slice(0,7) ? `按本月已过 ${days} 天计算` : `按该月 ${days} 天计算`;
 const groups = fixture.categories.map((name,index) => ({name,amount:sum(rows.filter(row => row.category === name)),color:palette[index % palette.length]})).sort((a,b) => b.amount-a.amount);
 const top = groups[0];
 $('top-category').textContent = total ? top.name : '暂无';
 $('top-percent').textContent = total ? (top.amount/total*100).toFixed(1)+'%' : '—';
 $('top-note').textContent = total ? `累计支出 ¥ ${money(top.amount)}` : '记一笔，了解花销分布';
 $('donut-total').textContent = '¥ ' + money(total);
 $('category-count').textContent = `共 ${groups.filter(g => g.amount).length} 个支出类别`;
 let cursor = 0;
 const stops = groups.filter(g => g.amount).map(g => {const start = cursor; cursor += g.amount / total * 100; return `${g.color} ${start}% ${cursor}%`;});
 $('donut').style.background = total ? `conic-gradient(${stops.join(',')})` : '#edf0e8';
 $('donut').setAttribute('role','img');
 $('donut').setAttribute('aria-label',`支出分类图，本月总支出 ${money(total)} 元，详细分类见旁边列表`);
 $('category-legend').innerHTML = groups.map(g => `<div class="legend-row"><i style="background:${g.color}"></i><span class="legend-name">${escapeHTML(g.name)}</span><strong>¥ ${money(g.amount)}</strong><small>${total ? Math.round(g.amount/total*100) : 0}%</small></div>`).join('');
 $('insight-text').innerHTML = total ? `<b>${escapeHTML(top.name)}</b>是这个月的主要开支，占总支出的 <b>${(top.amount/total*100).toFixed(1)}%</b>。` : '从一笔小记录开始，慢慢了解家的花销。';
 $('member-list').innerHTML = fixture.members.map((name,index) => {
  const memberRows = rows.filter(r => r.member === name), amount = sum(memberRows), pct = total ? amount / total * 100 : 0;
  const colors = ['#8da36a','#63886c','#c0b18d'];
  return `<div class="member"><div class="avatar" style="background:${['#eef1e2','#e7efea','#f3ede0'][index % 3]};color:${colors[index % 3]}">${escapeHTML(name.slice(-1))}</div><div class="member-info"><div class="member-line"><span class="member-name">${escapeHTML(name)}<small>${memberRows.length} 笔支出</small></span><span class="member-amount">¥ ${money(amount)}<small>${pct.toFixed(1)}%</small></span></div><div class="progress-track"><div class="progress-fill" style="width:${pct}%;background:${colors[index % 3]}"></div></div></div></div>`;
 }).join('');
 $('period-note').textContent = selectedMonth === fixture.business_date.slice(0,7) ? '一家人的花销，一目了然' : `${year} 年 ${month} 月的生活记录`;
 renderBills();
}
function renderBills() {
 const isAll = page === 'bills';
 let rows = isAll && $('all-months').checked ? [...expenses] : monthRows(selectedMonth);
 if (isAll) {
  const keyword = $('search').value.trim().toLowerCase(), member = $('filter-member').value, category = $('filter-category').value;
  rows = rows.filter(row => (!member || row.member === member) && (!category || row.category === category) && (!keyword || `${row.note} ${row.member} ${row.category} ${row.date} ${money(row.amount_fen)}`.toLowerCase().includes(keyword)));
 }
 rows.sort((a,b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
 const visible = isAll ? rows : rows.slice(0,5);
 $('bill-list').innerHTML = visible.map(row => `<tr><td><div class="bill-description"><span class="category-icon">${svg(categoryIcons[row.category])}</span><div><strong>${escapeHTML(row.note || row.category+'支出')}</strong><small>${escapeHTML(row.category)}</small></div></div></td><td><span class="member-chip">${escapeHTML(row.member)}</span></td><td>${escapeHTML(row.date.replaceAll('-','.'))}</td><td class="amount-cell">− ¥ ${money(row.amount_fen)}</td><td class="action-cell"><button class="edit-button" data-id="${escapeHTML(row.id)}" aria-label="修改${escapeHTML(row.note || row.category)}账单">修改</button></td></tr>`).join('');
 $('empty-state').hidden = rows.length > 0;
 $('empty-state').querySelector('h3').textContent = isAll ? '没有找到符合条件的账单' : '这个月还没有账单';
 $('empty-state').querySelector('p').textContent = isAll ? '试试其他关键词，或重置筛选条件。' : '记下第一笔，让生活慢慢清晰起来。';
 $('table-summary').textContent = isAll ? `共 ${rows.length} 笔支出 · 合计 ¥ ${money(sum(rows))}` : `本月共 ${rows.length} 笔账单 · 展示最近 ${visible.length} 笔`;
}
function setPage(next) {
 page = next === 'bills' ? 'bills' : 'overview';
 document.querySelectorAll('.nav-item').forEach(el => {el.classList.toggle('active',el.dataset.page === page); if(el.dataset.page === page) el.setAttribute('aria-current','page'); else el.removeAttribute('aria-current');});
 const isAll = page === 'bills';
 $('overview-view').hidden = isAll;
 $('filters').hidden = !isAll;
 $('all-bills').hidden = isAll;
 $('breadcrumb-page').textContent = isAll ? '全部账单' : '月度总览';
 $('page-title').innerHTML = isAll ? '每一笔，都有迹可循<span class="heading-dot">。</span>' : '日子有数，心里有底<span class="heading-dot">。</span>';
 $('page-subtitle').textContent = isAll ? '找一笔旧账，或改一处小错，随时都可以。' : '把生活的点滴记下来，看看这个月的小日子。';
 $('transactions-title').textContent = isAll ? '全部账单' : '最近账单';
 $('transactions-subtitle').textContent = isAll ? '按月份、成员、类别，轻松找到一笔支出' : '生活的每一笔，都在这里';
 renderBills();
}
function resetFilters() { $('search').value = ''; $('filter-member').value = ''; $('filter-category').value = ''; $('all-months').checked = false; renderBills(); }
function openExpense(id = null) {
 const row = id ? expenses.find(r => r.id === id) : null;
 if (id && !row) { notify('这笔账单已不存在，请刷新后重试。'); return; }
 editingId = row ? row.id : null;
 $('expense-form').reset();
 $('dialog-title').textContent = row ? '修改这一笔账单' : '记下生活的一笔';
 $('amount').value = row ? (row.amount_fen / 100).toFixed(2) : '';
 $('date').value = row ? row.date : fixture.business_date;
 $('member').value = row ? row.member : fixture.members[0];
 const selectedCategory = row ? row.category : fixture.categories[0];
 document.querySelectorAll('input[name=category]').forEach(input => input.checked = input.value === selectedCategory);
 $('note').value = row ? row.note : '';
 $('form-error').textContent = '';
 $('expense-dialog').showModal();
 $('amount').focus();
}
function saveExpense(event) {
 event.preventDefault();
 try {
  const amount = amountToFen($('amount').value.trim()), date = $('date').value, member = $('member').value, category = document.querySelector('input[name=category]:checked')?.value, note = $('note').value.trim();
  if (!validDate(date)) throw new Error('请选择有效日期（1900 年起）。');
  if (!fixture.members.includes(member)) throw new Error('请选择一位家庭成员。');
  if (!fixture.categories.includes(category)) throw new Error('请选择支出类别。');
  if (note.length > 100) throw new Error('备注请控制在 100 个字以内。');
  const saved = localStorage.getItem(KEY);
  if (saved && JSON.stringify(validateLedger(JSON.parse(saved).expenses)) !== JSON.stringify(expenses)) throw new Error('账单已在其他窗口更新，请关闭表单、刷新页面后再试。');
  const row = {id:editingId || (globalThis.crypto?.randomUUID ? crypto.randomUUID() : `E-${Date.now()}-${Math.random().toString(16).slice(2)}`),date,member,category,amount_fen:amount,note};
  const next = editingId ? expenses.map(r => r.id === editingId ? row : r) : [...expenses,row];
  validateLedger(next);
  try { localStorage.setItem(KEY,JSON.stringify({version:1,expenses:next})); } catch { throw new Error('保存失败：浏览器存储不可用或空间不足。请检查浏览器设置后重试。'); }
  expenses = next;
  selectedMonth = date.slice(0,7);
  resetFilters(); render();
  $('expense-dialog').close();
  notify(editingId ? '账单已修改，相关统计已更新' : '已记下这一笔，保存在此浏览器');
 } catch (error) { $('form-error').textContent = error.message; }
}
function shiftMonth(step) {
 const [year,month] = selectedMonth.split('-').map(Number);
 const d = new Date(Date.UTC(year,month-1+step,1));
 if (d.getUTCFullYear() < 1900 || d.getUTCFullYear() > 9999) return;
 selectedMonth = `${d.getUTCFullYear()}-${String(d.getUTCMonth()+1).padStart(2,'0')}`;
 $('all-months').checked = false; render();
}
async function init() {
 try {
  fixture = JSON.parse($('initial-data').textContent); selectedMonth = fixture.business_date.slice(0,7);
  const businessDay = new Date(fixture.business_date + 'T12:00:00Z');
  document.querySelector('.today').textContent = `${businessDay.getUTCFullYear()} 年 ${businessDay.getUTCMonth()+1} 月 ${businessDay.getUTCDate()} 日 · ${['星期日','星期一','星期二','星期三','星期四','星期五','星期六'][businessDay.getUTCDay()]}`;
  expenses = validateLedger(fixture.expenses);
  let saved;
  try { saved = localStorage.getItem(KEY); } catch { throw new Error('浏览器未允许本地存储，请允许此网站保存数据后重新打开。'); }
  if (saved) {
   try { const data = JSON.parse(saved); if(data.version !== 1) throw new Error(); expenses = validateLedger(data.expenses); } catch { throw new Error('本地账单数据无法读取。为保护已有记录，未覆盖原数据；请先备份浏览器数据后排查。'); }
  } else {
   try { localStorage.setItem(KEY,JSON.stringify({version:1,expenses})); } catch { throw new Error('无法保存账单，请允许浏览器本地存储后重新打开。'); }
  }
  $('member').innerHTML = fixture.members.map(name => `<option>${escapeHTML(name)}</option>`).join('');
  $('filter-member').innerHTML = '<option value="">全部成员</option>' + $('member').innerHTML;
  $('filter-category').innerHTML = '<option value="">全部类别</option>' + fixture.categories.map(name => `<option>${escapeHTML(name)}</option>`).join('');
  $('category-choices').innerHTML = fixture.categories.map((name,i) => `<label class="category-choice"><input type="radio" name="category" value="${escapeHTML(name)}" ${i === 0 ? 'checked' : ''}><span>${svg(categoryIcons[name])}${escapeHTML(name)}</span></label>`).join('');
  $('date').min = '1900-01-01'; $('date').max = '9999-12-31';
  $('month-picker').min = '1900-01'; $('month-picker').max = '9999-12';
  document.querySelectorAll('.add-button').forEach(el => el.addEventListener('click',() => openExpense()));
  document.querySelectorAll('.close-dialog').forEach(el => el.addEventListener('click',() => $('expense-dialog').close()));
  $('expense-form').addEventListener('submit',saveExpense);
  $('bill-list').addEventListener('click',event => { const button = event.target.closest('.edit-button'); if(button) openExpense(button.dataset.id); });
  document.querySelectorAll('.nav-item').forEach(el => el.addEventListener('click',() => { location.hash = el.dataset.page; setPage(el.dataset.page); }));
  window.addEventListener('hashchange',() => setPage(location.hash.slice(1)));
  $('all-bills').addEventListener('click',() => {location.hash = 'bills'; setPage('bills');});
  $('prev-month').addEventListener('click',() => shiftMonth(-1));
  $('next-month').addEventListener('click',() => shiftMonth(1));
  $('month-picker').addEventListener('change',event => { const value = event.target.value; if(!/^\d{4}-\d{2}$/.test(value) || value < '1900-01' || value > '9999-12') { event.target.value = selectedMonth; return; } selectedMonth = value; $('all-months').checked = false; render(); });
  $('search').addEventListener('input',renderBills);
  ['filter-member','filter-category','all-months'].forEach(id => $(id).addEventListener('change',renderBills));
  $('reset-filters').addEventListener('click',resetFilters);
  render(); setPage(location.hash.slice(1));
 } catch (error) {
  $('load-error').textContent = error.message;
  $('load-error').hidden = false;
  document.querySelectorAll('button,input,select').forEach(el => el.disabled = true);
 }
}
init();
