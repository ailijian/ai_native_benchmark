const STORAGE_KEY = 'hejiajizhang_v1';
const categoryMeta = {
  '餐饮': { icon: '碗', color: '#E69764', bg: '#FAECE3' },
  '日用': { icon: '袋', color: '#7A9B84', bg: '#E8F0E9' },
  '交通': { icon: '车', color: '#7297A6', bg: '#E5EFF2' },
  '教育': { icon: '书', color: '#B78B62', bg: '#F4EBDD' },
  '健康': { icon: '＋', color: '#B87578', bg: '#F5E5E5' },
  '居住': { icon: '屋', color: '#847CA0', bg: '#EBE8F2' }
};
const memberColors = ['#527761', '#D38D62', '#7E8EAA', '#A67C94'];
let state = { businessDate: '2026-11-28', members: [], categories: [], expenses: [] };
let selectedMonth = '2026-11';
let selectedCategory = '';

const fen = (n, digits = 2) => new Intl.NumberFormat('zh-CN', { style:'currency', currency:'CNY', minimumFractionDigits:digits, maximumFractionDigits:digits }).format(n / 100);
const monthName = m => `${m.slice(0,4)}年${Number(m.slice(5))}月`;
const escapeHtml = s => String(s ?? '').replace(/[&<>'"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]));

async function init() {
  const saved = localStorage.getItem(STORAGE_KEY);
  let hasSavedState = false;
  if (saved) {
    try {
      const parsed = JSON.parse(saved);
      if (parsed && Array.isArray(parsed.expenses) && Array.isArray(parsed.members) && Array.isArray(parsed.categories)) {
        state = parsed;
        hasSavedState = true;
      }
    } catch { localStorage.removeItem(STORAGE_KEY); }
  }
  if (!hasSavedState) {
    try {
      const raw = await fetch('fixture.json').then(r => r.json());
      state = { businessDate: raw.business_date, members: raw.members, categories: raw.categories, expenses: raw.expenses };
      persist();
    } catch {
      showToast('初始数据载入失败，请通过本地服务器打开');
    }
  }
  selectedMonth = state.businessDate.slice(0,7);
  setupStaticUI();
  bindEvents();
  renderAll();
}

function persist() { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }
function setupStaticUI() {
  $('dateNote').textContent = new Intl.DateTimeFormat('zh-CN', { month:'long', day:'numeric', weekday:'long' }).format(new Date(state.businessDate + 'T12:00:00'));
  const hour = new Date().getHours();
  $('greeting').textContent = hour < 11 ? '早上好' : hour < 18 ? '下午好' : '晚上好';
  $('memberInput').innerHTML = state.members.map(m => `<option>${escapeHtml(m)}</option>`).join('');
  $('memberFilter').innerHTML += state.members.map(m => `<option>${escapeHtml(m)}</option>`).join('');
  $('categoryFilter').innerHTML += state.categories.map(c => `<option>${escapeHtml(c)}</option>`).join('');
  $('categoryOptions').innerHTML = state.categories.map(c => `<button type="button" class="category-option" data-category="${escapeHtml(c)}">${categoryMeta[c]?.icon || '•'}　${escapeHtml(c)}</button>`).join('');
  $('.family-chips').innerHTML = state.members.map((m,i) => `<span class="avatar" style="background:${memberColors[i%memberColors.length]}">${escapeHtml(m[0])}</span>`).join('');
  renderMonthOptions();
}
function $(selector) { return selector.startsWith('.') ? document.querySelector(selector) : document.getElementById(selector); }

function renderMonthOptions() {
  const months = [...new Set(state.expenses.map(e => e.date.slice(0,7)).concat(state.businessDate.slice(0,7)))].sort().reverse();
  $('monthPopover').innerHTML = months.map(m => `<button class="${m===selectedMonth?'active':''}" data-month="${m}">${monthName(m)}</button>`).join('');
}

function bindEvents() {
  document.querySelectorAll('[data-view]').forEach(b => b.addEventListener('click', () => switchView(b.dataset.view)));
  document.querySelectorAll('[data-go-bills]').forEach(b => b.addEventListener('click', () => switchView('bills')));
  [$('quickAddBtn'), $('mobileAddBtn'), $('billsAddBtn')].forEach(b => b?.addEventListener('click', () => openModal()));
  $('monthPickerBtn').addEventListener('click', () => $('monthPopover').hidden = !$('monthPopover').hidden);
  $('monthPopover').addEventListener('click', e => { const b=e.target.closest('[data-month]'); if(!b)return; selectedMonth=b.dataset.month; $('monthPopover').hidden=true; renderAll(); });
  document.addEventListener('click', e => { if(!e.target.closest('.top-actions')) $('monthPopover').hidden=true; });
  $('closeModal').addEventListener('click', closeModal); $('cancelBtn').addEventListener('click', closeModal);
  $('entryModal').addEventListener('click', e => { if(e.target === $('entryModal')) closeModal(); });
  document.addEventListener('keydown', e => { if(e.key==='Escape' && !$('entryModal').hidden) closeModal(); });
  $('categoryOptions').addEventListener('click', e => { const b=e.target.closest('[data-category]'); if(!b)return; selectedCategory=b.dataset.category; updateCategorySelection(); $('categoryError').textContent=''; });
  $('expenseForm').addEventListener('submit', saveExpense);
  $('deleteBtn').addEventListener('click', deleteExpense);
  [$('searchInput'), $('memberFilter'), $('categoryFilter')].forEach(el => el.addEventListener(el.tagName==='INPUT'?'input':'change', renderBills));
  $('clearFilters').addEventListener('click', () => { $('searchInput').value=''; $('memberFilter').value=''; $('categoryFilter').value=''; renderBills(); });
  document.addEventListener('click', e => { const item=e.target.closest('[data-expense-id]'); if(item) openModal(item.dataset.expenseId); });
}

function switchView(view) {
  document.querySelectorAll('.view').forEach(v => v.classList.toggle('active-view', v.id === `${view}View`));
  document.querySelectorAll('[data-view]').forEach(b => b.classList.toggle('active', b.dataset.view === view));
  if(view==='bills') renderBills();
  window.scrollTo({top:0,behavior:'smooth'});
}

function renderAll() {
  $('currentMonthLabel').textContent = monthName(selectedMonth);
  renderMonthOptions(); renderOverview(); renderBills();
}
function currentExpenses() { return state.expenses.filter(e => e.date.startsWith(selectedMonth)); }
function sum(items) { return items.reduce((a,e) => a + e.amount_fen, 0); }
function parseFen(raw) {
  const [yuan, cents = ''] = raw.split('.');
  return Number(yuan) * 100 + Number(cents.padEnd(2, '0'));
}

function renderOverview() {
  const items = currentExpenses(); const total = sum(items);
  $('monthTotal').textContent = fen(total);
  $('recordCount').textContent = `${items.length} 笔`;
  const [year,month] = selectedMonth.split('-').map(Number);
  const isCurrent = selectedMonth === state.businessDate.slice(0,7);
  const days = isCurrent ? Number(state.businessDate.slice(8)) : new Date(year, month, 0).getDate();
  $('dailyAverage').textContent = fen(days ? Math.round(total/days) : 0, 0);
  const prev = new Date(year, month-2, 1); const prevKey=`${prev.getFullYear()}-${String(prev.getMonth()+1).padStart(2,'0')}`; const prevTotal=sum(state.expenses.filter(e=>e.date.startsWith(prevKey)));
  if(prevTotal) { const pct=Math.round(Math.abs(total-prevTotal)/prevTotal*100); $('monthComparison').innerHTML=`<strong>${total>=prevTotal?'↑':'↓'} ${pct}%</strong> 比上月${total>=prevTotal?'多':'少'} ${fen(Math.abs(total-prevTotal))}`; }
  else $('monthComparison').innerHTML='<strong>本月</strong> 每一笔都已为你整理好';

  const categoryData = state.categories.map(c => ({name:c, value:sum(items.filter(e=>e.category===c))})).sort((a,b)=>b.value-a.value);
  const maxCat=Math.max(...categoryData.map(x=>x.value),1); const top=categoryData[0];
  $('topCategoryLabel').textContent = top?.value ? `最多：${top.name}` : '';
  $('categoryChart').innerHTML = categoryData.map(x => { const m=categoryMeta[x.name]||{icon:'•',color:'#789',bg:'#eee'}; return `<div class="category-row"><div class="category-name"><span class="category-icon" style="background:${m.bg};color:${m.color}">${m.icon}</span>${escapeHtml(x.name)}</div><div class="bar-track"><div class="bar" style="width:${x.value/maxCat*100}%;background:${m.color}"></div></div><div class="category-amount">${fen(x.value)}</div></div>`; }).join('');
  const memberData=state.members.map((m,i)=>({name:m,value:sum(items.filter(e=>e.member===m)),color:memberColors[i%memberColors.length]})).sort((a,b)=>b.value-a.value); const maxMember=Math.max(...memberData.map(x=>x.value),1);
  $('memberChart').innerHTML=memberData.map(x=>`<div class="member-row"><span class="member-avatar" style="background:${x.color}">${escapeHtml(x.name[0])}</span><div class="member-info"><strong>${escapeHtml(x.name)}</strong><div class="member-bar-wrap"><div class="member-bar" style="width:${x.value/maxMember*100}%;background:${x.color}"></div></div></div><div class="member-money"><strong>${fen(x.value)}</strong><small>${total?Math.round(x.value/total*100):0}%</small></div></div>`).join('');
  const recent=[...items].sort((a,b)=>b.date.localeCompare(a.date)||b.id.localeCompare(a.id)).slice(0,4);
  $('recentBills').innerHTML=recent.length?recent.map(billHTML).join(''):'<div class="empty-state"><span>☘</span>这个月还没有账单，记下第一笔吧</div>';
}

function billHTML(e) { const m=categoryMeta[e.category]||{icon:'•',color:'#789',bg:'#eee'}; return `<div class="bill-item clickable-bill" data-expense-id="${escapeHtml(e.id)}"><span class="bill-icon" style="background:${m.bg};color:${m.color}">${m.icon}</span><div class="bill-main"><strong>${escapeHtml(e.note||e.category)}</strong><p>${escapeHtml(e.category)} · ${escapeHtml(e.member)}</p></div><div class="bill-money"><strong>− ${fen(e.amount_fen)}</strong><small>${Number(e.date.slice(5,7))}月${Number(e.date.slice(8))}日</small></div></div>`; }

function renderBills() {
  const q=$('searchInput')?.value.trim().toLowerCase()||'', member=$('memberFilter')?.value||'', category=$('categoryFilter')?.value||'';
  let items=[...state.expenses].filter(e=>(!q||[e.note,e.member,e.category,e.date].some(v=>String(v).toLowerCase().includes(q)))&&(!member||e.member===member)&&(!category||e.category===category)).sort((a,b)=>b.date.localeCompare(a.date)||b.id.localeCompare(a.id));
  $('filterResultText').textContent=`找到 ${items.length} 笔支出`; $('filterTotal').textContent=`合计 ${fen(sum(items))}`;
  const groups={}; items.forEach(e=>(groups[e.date]??=[]).push(e));
  $('allBills').innerHTML=Object.entries(groups).map(([date,rows])=>`<section class="bill-group"><div class="bill-group-head"><strong>${formatGroupDate(date)}</strong><span>${rows.length} 笔 · ${fen(sum(rows))}</span></div>${rows.map(billHTML).join('')}</section>`).join('')||'<div class="empty-state"><span>⌕</span>没有找到符合条件的账单</div>';
}
function formatGroupDate(date){const d=new Date(date+'T12:00:00');return new Intl.DateTimeFormat('zh-CN',{month:'long',day:'numeric',weekday:'short'}).format(d)}

function openModal(id='') {
  $('expenseForm').reset(); $('expenseId').value=id; selectedCategory=''; clearErrors();
  const exp=state.expenses.find(e=>e.id===id);
  if(exp){ $('modalEyebrow').textContent='修改账单'; $('modalTitle').textContent=exp.note||exp.category; $('amountInput').value=(exp.amount_fen/100).toFixed(2); $('dateInput').value=exp.date; $('memberInput').value=exp.member; $('noteInput').value=exp.note; selectedCategory=exp.category; $('deleteBtn').hidden=false; $('submitBtn').textContent='保存修改'; }
  else { $('modalEyebrow').textContent='新增支出'; $('modalTitle').textContent='记一笔'; $('dateInput').value=state.businessDate; $('deleteBtn').hidden=true; $('submitBtn').textContent='记好了'; }
  updateCategorySelection(); $('entryModal').hidden=false; document.body.style.overflow='hidden'; setTimeout(()=>$('amountInput').focus(),50);
}
function closeModal(){ $('entryModal').hidden=true; document.body.style.overflow=''; }
function updateCategorySelection(){document.querySelectorAll('.category-option').forEach(b=>b.classList.toggle('selected',b.dataset.category===selectedCategory))}
function clearErrors(){ $('amountError').textContent=''; $('dateError').textContent=''; $('categoryError').textContent=''; }

function saveExpense(e){
  e.preventDefault(); clearErrors();
  const raw=$('amountInput').value.trim(); let valid=true;
  if(!/^\d+(\.\d{1,2})?$/.test(raw)||Number(raw)<=0){$('amountError').textContent='请输入大于 0 的金额，最多保留两位小数';valid=false}
  if(!$('dateInput').value){$('dateError').textContent='请选择日期';valid=false}
  if(!selectedCategory){$('categoryError').textContent='请选择一个支出分类';valid=false}
  if(!valid)return;
  const amountFen=parseFen(raw); if(!Number.isSafeInteger(amountFen)){ $('amountError').textContent='金额太大了，请检查后重试'; return; }
  const id=$('expenseId').value; const item={ id:id||`E${Date.now()}`, date:$('dateInput').value, member:$('memberInput').value, category:selectedCategory, amount_fen:amountFen, note:$('noteInput').value.trim() };
  if(id){const idx=state.expenses.findIndex(x=>x.id===id);state.expenses[idx]=item}else state.expenses.push(item);
  persist(); selectedMonth=item.date.slice(0,7); renderAll(); closeModal(); showToast(id?'账单已更新':'记好了，账单已保存');
}
function deleteExpense(){
  const id=$('expenseId').value; if(!id)return;
  if(!confirm('确定删除这笔账单吗？删除后无法恢复。'))return;
  state.expenses=state.expenses.filter(e=>e.id!==id); persist(); renderAll(); closeModal(); showToast('账单已删除');
}
let toastTimer; function showToast(msg){$('toast').textContent=msg;$('toast').classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').classList.remove('show'),2200)}

init();
