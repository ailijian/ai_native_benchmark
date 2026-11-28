'use strict';
/* ================= 常量与工具 ================= */
const STORE_KEY = 'anb.family-ledger.v1';
const WEEK_CN = ['周日','周一','周二','周三','周四','周五','周六'];
const CAT_META = {
  '餐饮': {color:'#e8930c', icon:'M4 18h16M6 18a6 6 0 0 1-2-4.5C4 10 7 7 12 7s8 3 8 6.5A6 6 0 0 1 18 18M12 4v2'},
  '日用': {color:'#3b82f6', icon:'M6 8h12l-1 12H7zm3 0a3 3 0 1 1 6 0'},
  '交通': {color:'#8b5cf6', icon:'M5 16V9l2-4h10l2 4v7M4 16h16M7 19h2v1H7zm8 0h2v1h-2zM7 12h10'},
  '教育': {color:'#ec4899', icon:'M12 5 3 9l9 4 9-4zM6 11.5V16c0 1.5 3 3 6 3s6-1.5 6-3v-4.5'},
  '健康': {color:'#ef4444', icon:'M12 20s-7-4.5-7-9.5A4 4 0 0 1 12 7a4 4 0 0 1 7 3.5C19 15.5 12 20 12 20M9 11h2l1-2 1.5 4 1-2H17'},
  '居住': {color:'#10b981', icon:'M4 11 12 4l8 7v9H4zM10 20v-5h4v5'}
};
const FALLBACK = {color:'#64748b', icon:'M12 8v8m-8-8h8'};
const MEMBER_COLORS = ['#0ea5e9','#f97316','#a855f7','#14b8a6','#e11d48','#7c3aed'];

function h(tag, cls, text){
  const el = document.createElement(tag);
  if(cls) el.className = cls;
  if(text != null) el.textContent = text;
  return el;
}
function svgIcon(pathD, cls){
  const s = document.createElementNS('http://www.w3.org/2000/svg','svg');
  s.setAttribute('viewBox','0 0 24 24');
  if(cls) s.setAttribute('class',cls);
  const p = document.createElementNS('http://www.w3.org/2000/svg','path');
  p.setAttribute('d', pathD);
  p.setAttribute('fill','none'); p.setAttribute('stroke','currentColor');
  p.setAttribute('stroke-width','2'); p.setAttribute('stroke-linecap','round'); p.setAttribute('stroke-linejoin','round');
  s.appendChild(p);
  return s;
}
function catMeta(name){ return CAT_META[name] || Object.assign({label:name}, FALLBACK); }
/* 精确到分的字符串格式化：不经过浮点 */
function fmtFen(fen){
  const neg = fen < 0; const a = Math.abs(fen);
  let yuan = String(Math.floor(a/100));
  yuan = yuan.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const j = a % 100;
  if(j === 0) return (neg?'-':'') + yuan;
  const s = j < 10 ? '0'+j : String(j);
  return (neg?'-':'') + yuan + '.' + (s[1]==='0' ? s[0] : s);
}
function monthOf(dateStr){ return dateStr.slice(0,7); }
function addMonths(ym, delta){
  const [y,m] = ym.split('-').map(Number);
  const t = y*12 + (m-1) + delta;
  return String(Math.floor(t/12)).padStart(4,'0') + '-' + String(t%12+1).padStart(2,'0');
}
function monthLabel(ym){ const [y,m] = ym.split('-'); return y + '年' + Number(m) + '月'; }
function dayLabel(dateStr){
  const d = new Date(dateStr + 'T00:00:00');
  return (d.getMonth()+1) + '月' + d.getDate() + '日 · ' + WEEK_CN[d.getDay()];
}
function daysElapsedTillToday(ym, today){
  if(ym === monthOf(today)) return Number(today.slice(8,10));
  if(ym < monthOf(today)){
    const [y,m] = ym.split('-').map(Number);
    const last = new Date(y, m, 0).getDate();
    return last;
  }
  return 0;
}

/* ================= 状态 ================= */
let state = null;
const ui = { view:'home', month:null, search:'', fCat:null, fMember:null, undo:null };
let editor = null; // {mode, id, amount, category, member}

function members(){
  const set = new Set(state.members || []);
  state.expenses.forEach(e => set.add(e.member));
  return [...set];
}
function categories(){
  const set = new Set(state.categories || []);
  state.expenses.forEach(e => set.add(e.category));
  return [...set];
}
function memberColor(name){
  const i = members().indexOf(name);
  return MEMBER_COLORS[(i>=0?i:0) % MEMBER_COLORS.length];
}
function save(){ localStorage.setItem(STORE_KEY, JSON.stringify(state)); }

function sum(list){ return list.reduce((s,e)=>s+e.amount_fen, 0); }
function inMonth(ym){ return state.expenses.filter(e => monthOf(e.date) === ym); }
function sortedDesc(list){ return [...list].sort((a,b)=> b.date.localeCompare(a.date) || b.id.localeCompare(a.id)); }
function nextId(){
  let n = 0;
  state.expenses.forEach(e=>{ const m = /^E(\d+)$/.exec(e.id); if(m) n = Math.max(n, Number(m[1])); });
  const gen = () => 'E' + String(++n).padStart(3,'0');
  let id = gen();
  while(state.expenses.some(e=>e.id===id)) id = gen();
  return id;
}

/* ================= 初始化与数据装载 ================= */
async function loadState(){
  const raw = localStorage.getItem(STORE_KEY);
  if(raw){
    try{
      const s = JSON.parse(raw);
      if(s && Array.isArray(s.expenses) && s.businessDate) return s;
    }catch(e){ /* 数据损坏时重新装载 */ }
  }
  let fixture;
  try{
    const r = await fetch('fixture.json');
    if(!r.ok) throw new Error(String(r.status));
    fixture = await r.json();
  }catch(err){
    showToast('示例数据加载失败，可从空账本开始记账');
    fixture = { business_date:'2026-11-28', members:[], categories:[], expenses:[] };
  }
  return {
    businessDate: fixture.business_date,
    members: fixture.members,
    categories: fixture.categories,
    expenses: fixture.expenses.map(e => ({
      id:e.id, date:e.date, member:e.member, category:e.category, amount_fen:e.amount_fen, note:e.note||''
    }))
  };
}

/* ================= 渲染：概览 ================= */
function render(){
  document.getElementById('view-home').classList.toggle('hidden', ui.view!=='home');
  document.getElementById('view-ledger').classList.toggle('hidden', ui.view!=='ledger');
  document.querySelectorAll('.tab[data-view]').forEach(t=>t.classList.toggle('active', t.dataset.view===ui.view));
  if(ui.view==='home') renderHome(); else renderLedger();
}

function renderHome(){
  const ym = ui.month;
  document.getElementById('month-label').textContent = monthLabel(ym);
  document.getElementById('total-month').textContent = monthLabel(ym) + ' · ';
  const list = inMonth(ym);
  const total = sum(list);
  document.getElementById('total-amount').textContent = '¥' + fmtFen(total);

  /* 与上月比较 */
  const prev = sum(inMonth(addMonths(ym,-1)));
  const sub = document.getElementById('total-sub');
  if(prev > 0 && total > 0){
    const diff = total - prev;
    sub.textContent = diff >= 0
      ? '比上月多花 ¥' + fmtFen(diff)
      : '比上月节省 ¥' + fmtFen(-diff);
  } else sub.textContent = prev === 0 && total === 0 ? '' : '上月无记录，可对比上月';

  /* 数字概览 */
  document.getElementById('fig-count').textContent = list.length;
  const days = daysElapsedTillToday(ym, state.businessDate);
  document.getElementById('fig-daily').textContent = days > 0 && total > 0 ? '¥' + fmtFen(Math.round(total/days)) : '—';

  /* 类别统计 */
  const byCat = new Map();
  list.forEach(e=>{ byCat.set(e.category,(byCat.get(e.category)||0)+e.amount_fen); });
  const cats = [...byCat.entries()].sort((a,b)=>b[1]-a[1]);
  document.getElementById('fig-top').textContent = cats.length ? cats[0][0] : '—';
  drawDonut(cats, total);
  drawLegend(cats, total);
  drawMemberBars(list, total);
  drawRecent(list);
}

function drawDonut(cats, total){
  const svg = document.getElementById('donut');
  while(svg.firstChild) svg.removeChild(svg.firstChild);
  const cx=70, cy=70, r=52, C=2*Math.PI*r;
  const mk = (tag,attrs)=>{ const el=document.createElementNS('http://www.w3.org/2000/svg',tag); for(const k in attrs) el.setAttribute(k,attrs[k]); return el; };
  svg.appendChild(mk('circle',{cx,cy,r,fill:'none',stroke:'#efe9de','stroke-width':16}));
  if(total > 0){
    let acc = 0;
    cats.forEach(([name,val])=>{
      const len = val/total*C;
      svg.appendChild(mk('circle',{cx,cy,r,fill:'none',stroke:catMeta(name).color,'stroke-width':16,
        'stroke-dasharray': Math.max(len-1.5,0.5)+' '+(C-Math.max(len-1.5,0.5)),
        'stroke-dashoffset': -acc, transform:'rotate(-90 '+cx+' '+cy+')','stroke-linecap':'butt'}));
      acc += len;
    });
    const t1 = mk('text',{x:cx,y:cy-4,'text-anchor':'middle','font-size':'11',fill:'#98917f'});
    t1.textContent = '总支出'; svg.appendChild(t1);
    const t2 = mk('text',{x:cx,y:cy+15,'text-anchor':'middle','font-size':'15','font-weight':'700',fill:'#2d2a26'});
    t2.textContent = '¥' + fmtFen(total); svg.appendChild(t2);
  }
}

function drawLegend(cats, total){
  const box = document.getElementById('cat-legend');
  box.textContent = '';
  if(!cats.length){ box.appendChild(h('div','empty','本月还没有记录')); return; }
  cats.forEach(([name,val])=>{
    const pct = Math.round(val/total*100);
    const row = h('div','legend-item');
    const dot = h('span','dot'); dot.style.background = catMeta(name).color;
    row.appendChild(dot);
    row.appendChild(h('span','legend-name',name));
    const bar = h('div','legend-bar'); const fill = h('i'); fill.style.width = pct+'%'; fill.style.background = catMeta(name).color; bar.appendChild(fill);
    row.appendChild(bar);
    row.appendChild(h('span','legend-val','¥'+fmtFen(val)+' · '+pct+'%'));
    box.appendChild(row);
  });
}

function drawMemberBars(list, total){
  const box = document.getElementById('member-bars');
  box.textContent = '';
  const byM = new Map();
  list.forEach(e=>{ byM.set(e.member,(byM.get(e.member)||0)+e.amount_fen); });
  const rows = [...byM.entries()].sort((a,b)=>b[1]-a[1]);
  if(!rows.length){ box.appendChild(h('div','empty','本月还没有记录')); return; }
  rows.forEach(([name,val])=>{
    const color = memberColor(name);
    const item = h('div','mb-item');
    const top = h('div','mb-top');
    const nm = h('div','mb-name');
    const av = h('span','avatar', name.slice(-1)); av.style.background = color;
    nm.appendChild(av); nm.appendChild(h('span',null,name));
    top.appendChild(nm);
    const info = h('span','legend-val','¥'+fmtFen(val)+' · '+Math.round(val/total*100)+'%');
    top.appendChild(info);
    item.appendChild(top);
    const track = h('div','mb-track'); const fill = h('i'); fill.style.width = (val/total*100)+'%'; fill.style.background = color;
    track.appendChild(fill); item.appendChild(track);
    box.appendChild(item);
  });
}

function entryRow(e, onClick){
  const meta = catMeta(e.category);
  const row = h('div','entry');
  const badge = h('div','cat-badge');
  badge.style.background = meta.color + '1a'; badge.style.color = meta.color;
  badge.appendChild(svgIcon(meta.icon));
  row.appendChild(badge);
  const mid = h('div','entry-mid');
  mid.appendChild(h('div','entry-title', e.note ? e.category + ' · ' + e.note : e.category));
  mid.appendChild(h('div','entry-sub', dayLabel(e.date) + ' · ' + e.member));
  row.appendChild(mid);
  row.appendChild(h('div','entry-amt','¥'+fmtFen(e.amount_fen)));
  if(onClick){ row.addEventListener('click', onClick); row.style.cursor='pointer'; }
  return row;
}

function drawRecent(list){
  const box = document.getElementById('recent-list');
  box.textContent = '';
  const recent = sortedDesc(list).slice(0,6);
  if(!recent.length){ box.appendChild(h('div','empty','本月还没有记录，点下方 + 记一笔')); return; }
  recent.forEach(e=> box.appendChild(entryRow(e, ()=>openEditor('edit', e.id))));
  if(list.length > recent.length){
    const more = h('button','empty','查看 ' + monthLabel(ui.month) + ' 全部 ' + list.length + ' 笔 ›');
    more.style.color = 'var(--primary)';
    more.addEventListener('click', ()=>{ switchView('ledger'); });
    box.appendChild(more);
  }
}

/* ================= 渲染：账单（查找/修改） ================= */
function renderFilterChips(){
  const catBox = document.getElementById('filter-cats');
  const memBox = document.getElementById('filter-members');
  catBox.textContent=''; memBox.textContent='';
  categories().forEach(name=>{
    const c = h('button','fchip'+(ui.fCat===name?' active':''));
    const dot = h('span','dot'); dot.style.background = catMeta(name).color; c.appendChild(dot);
    c.appendChild(h('span',null,name));
    c.addEventListener('click',()=>{ ui.fCat = ui.fCat===name?null:name; render(); });
    catBox.appendChild(c);
  });
  members().forEach(name=>{
    const c = h('button','fchip'+(ui.fMember===name?' active':''), name);
    c.addEventListener('click',()=>{ ui.fMember = ui.fMember===name?null:name; render(); });
    memBox.appendChild(c);
  });
}

function renderLedger(){
  renderFilterChips();
  const box = document.getElementById('ledger-lists');
  box.textContent = '';
  const q = ui.search.trim().toLowerCase();
  const filtered = state.expenses.filter(e=>{
    if(ui.fCat && e.category !== ui.fCat) return false;
    if(ui.fMember && e.member !== ui.fMember) return false;
    if(q){
      const hay = (e.note+' '+e.category+' '+e.member+' '+e.date).toLowerCase();
      if(!hay.includes(q)) return false;
    }
    return true;
  });
  document.getElementById('ledger-count').textContent =
    filtered.length ? '共 ' + filtered.length + ' 笔 · 合计 ¥' + fmtFen(sum(filtered)) : '';
  if(!filtered.length){ box.appendChild(h('div','empty', state.expenses.length ? '没有符合条件的账单，试试更换关键词或筛选' : '还没有账单，点下方 + 记第一笔')); return; }

  const byMonth = new Map();
  sortedDesc(filtered).forEach(e=>{
    const m = monthOf(e.date);
    if(!byMonth.has(m)) byMonth.set(m, []);
    byMonth.get(m).push(e);
  });
  [...byMonth.keys()].sort().reverse().forEach(m=>{
    const list = byMonth.get(m);
    const card = h('div','ledger-month-card');
    const head = h('div','month-head');
    head.appendChild(h('span',null,monthLabel(m)));
    head.appendChild(h('span','mh-total','¥'+fmtFen(sum(list))));
    card.appendChild(head);
    const byDay = new Map();
    list.forEach(e=>{ if(!byDay.has(e.date)) byDay.set(e.date,[]); byDay.get(e.date).push(e); });
    [...byDay.keys()].sort().reverse().forEach(d=>{
      const dayList = byDay.get(d);
      const dh = h('div','day-head');
      dh.appendChild(h('span',null,dayLabel(d)));
      dh.appendChild(h('span',null,'¥'+fmtFen(sum(dayList))));
      card.appendChild(dh);
      dayList.forEach(e=> card.appendChild(entryRow(e, ()=>openEditor('edit', e.id))));
    });
    box.appendChild(card);
  });
}

/* ================= 记账弹层 ================= */
function renderChips(){
  const catBox = document.getElementById('cat-chips');
  const memBox = document.getElementById('member-chips');
  catBox.textContent=''; memBox.textContent='';
  categories().forEach(name=>{
    const meta = catMeta(name);
    const c = h('button','chip'+(editor.category===name?' active':''));
    c.style.color = meta.color;
    c.appendChild(svgIcon(meta.icon));
    const label = h('span',null,name); label.style.color = 'var(--ink)';
    c.appendChild(label);
    c.addEventListener('click',()=>{ editor.category=name; renderChips(); });
    catBox.appendChild(c);
  });
  members().forEach(name=>{
    const c = h('button','chip'+(editor.member===name?' active':''));
    c.style.color = memberColor(name);
    const av = h('span','avatar', name.slice(-1)); av.style.background = memberColor(name); av.style.width='20px'; av.style.height='20px'; av.style.fontSize='11px';
    c.appendChild(av);
    c.appendChild(h('span',null,name));
    c.addEventListener('click',()=>{ editor.member=name; renderChips(); });
    memBox.appendChild(c);
  });
}
function renderAmount(){ document.getElementById('amount-text').textContent = editor.amount || '0'; }

function openEditor(mode, id){
  editor = mode==='edit'
    ? (()=>{ const e = state.expenses.find(x=>x.id===id);
        return {mode, id, amount: fmtFen(e.amount_fen), category:e.category, member:e.member}; })()
    : {mode:'add', amount:'0', category: categories()[0] || '餐饮', member: members()[0] || ''};
  document.getElementById('sheet-title').textContent = mode==='edit' ? '修改账单' : '记一笔';
  document.getElementById('entry-date').value = mode==='edit' ? state.expenses.find(x=>x.id===id).date : state.businessDate;
  document.getElementById('entry-note').value = mode==='edit' ? state.expenses.find(x=>x.id===id).note : '';
  document.getElementById('delete-btn').classList.toggle('hidden', mode!=='edit');
  const del = document.getElementById('delete-btn');
  del.textContent = '删除'; del.classList.remove('confirm'); del.dataset.armed = '';
  document.getElementById('sheet-error').textContent = '';
  renderChips(); renderAmount();
  document.getElementById('sheet-mask').classList.remove('hidden');
}
function closeEditor(){ editor=null; document.getElementById('sheet-mask').classList.add('hidden'); }

function pressKey(k){
  let a = editor.amount;
  if(a==='0' && /[0-9]/.test(k)) a = k;
  else if(a==='0' && k==='.') a = '0.';
  else if(k==='.'){ if(!a.includes('.')) a += '.'; }
  else if(k==='del'){ a = a.slice(0,-1); if(a==='') a='0'; }
  else {
    if(a.includes('.') && a.split('.')[1].length >= 2) return;
    if(a.replace('.','').length >= 9) return;
    a += k;
  }
  editor.amount = a;
  renderAmount();
}

function parseFen(str){
  if(!/^\d{1,9}(\.\d{1,2})?$/.test(str)) return null;
  const [y,j=''] = str.split('.');
  return Number(y)*100 + Number((j+'00').slice(0,2));
}

function saveEntry(){
  const fen = parseFen(editor.amount);
  const date = document.getElementById('entry-date').value;
  const note = document.getElementById('entry-note').value.trim();
  const err = [];
  if(fen === null || fen <= 0) err.push('请输入大于 0 的金额（最多两位小数）');
  if(!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) err.push('请选择日期');
  if(!editor.category) err.push('请选择类别');
  if(!editor.member) err.push('请选择家庭成员');
  if(err.length){ document.getElementById('sheet-error').textContent = err[0]; return; }
  if(editor.mode==='edit'){
    const e = state.expenses.find(x=>x.id===editor.id);
    Object.assign(e, {date, member:editor.member, category:editor.category, amount_fen:fen, note});
    showToast('已保存修改');
  }else{
    state.expenses.push({id:nextId(), date, member:editor.member, category:editor.category, amount_fen:fen, note});
    showToast('已记录 ¥' + fmtFen(fen));
    ui.month = monthOf(date);
  }
  save(); closeEditor(); render();
}

function deleteEntry(){
  const del = document.getElementById('delete-btn');
  if(del.dataset.armed !== '1'){
    del.dataset.armed = '1'; del.textContent = '确认删除？'; del.classList.add('confirm');
    setTimeout(()=>{ if(editor){ del.dataset.armed=''; del.textContent='删除'; del.classList.remove('confirm'); } }, 3000);
    return;
  }
  const idx = state.expenses.findIndex(x=>x.id===editor.id);
  const removed = state.expenses[idx];
  state.expenses.splice(idx,1);
  save(); closeEditor(); render();
  ui.undo = {expense:removed, index:idx};
  showToast('已删除「' + removed.category + ' ¥' + fmtFen(removed.amount_fen) + '」', true);
}

let toastTimer = null;
function showToast(msg, withUndo){
  const t = document.getElementById('toast');
  document.getElementById('toast-msg').textContent = msg;
  const u = document.getElementById('toast-undo');
  u.classList.toggle('hidden', !withUndo);
  t.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(()=> t.classList.add('hidden'), withUndo ? 4500 : 2200);
}
function doUndo(){
  if(!ui.undo) return;
  state.expenses.splice(Math.min(ui.undo.index, state.expenses.length), 0, ui.undo.expense);
  ui.undo = null; save(); render();
  document.getElementById('toast').classList.add('hidden');
  showToast('已恢复');
}

/* ================= 事件绑定与启动 ================= */
function switchView(v){ ui.view = v; render(); window.scrollTo(0,0); }

function bind(){
  document.querySelectorAll('.tab[data-view]').forEach(t=> t.addEventListener('click', ()=>switchView(t.dataset.view)));
  document.getElementById('fab').addEventListener('click', ()=>openEditor('add'));
  document.getElementById('month-prev').addEventListener('click', ()=>{ ui.month = addMonths(ui.month,-1); renderHome(); });
  document.getElementById('month-next').addEventListener('click', ()=>{ ui.month = addMonths(ui.month, 1); renderHome(); });
  document.getElementById('sheet-close').addEventListener('click', closeEditor);
  document.getElementById('sheet-mask').addEventListener('click', e=>{ if(e.target.id==='sheet-mask') closeEditor(); });
  document.getElementById('save-btn').addEventListener('click', saveEntry);
  document.getElementById('delete-btn').addEventListener('click', deleteEntry);
  document.getElementById('toast-undo').addEventListener('click', doUndo);
  document.getElementById('keypad').addEventListener('click', e=>{
    const b = e.target.closest('button[data-key]'); if(b) pressKey(b.dataset.key);
  });
  document.getElementById('search-input').addEventListener('input', e=>{ ui.search = e.target.value; renderLedger(); });
  document.addEventListener('keydown', e=>{
    if(!editor) return;
    if(e.key==='Escape') closeEditor();
    if(e.target.tagName==='INPUT') return;
    if(/^[0-9.]$/.test(e.key)) pressKey(e.key);
    if(e.key==='Backspace') pressKey('del');
    if(e.key==='Enter') saveEntry();
  });
}

async function init(){
  state = await loadState();
  ui.month = monthOf(state.businessDate);
  bind();
  render();
}
init();
