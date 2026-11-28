'use strict';
/* ================= 基础数据 ================= */
const STORE_KEY = 'family-ledger-v1';
const BUSINESS_DATE = '2026-11-28';
const MEMBERS = [
  { name: '林岚', color: '#2f8f5b' },
  { name: '陈宇', color: '#4a7fd4' },
  { name: '小禾', color: '#d4884a' },
];
const CATEGORIES = [
  { name: '餐饮', icon: '🍜', color: '#f59e0b' },
  { name: '日用', icon: '🧺', color: '#3b82f6' },
  { name: '交通', icon: '🚌', color: '#8b5cf6' },
  { name: '教育', icon: '📚', color: '#ec4899' },
  { name: '健康', icon: '💊', color: '#10b981' },
  { name: '居住', icon: '🏠', color: '#ef6b7d' },
];
const CAT_MAP = Object.fromEntries(CATEGORIES.map(c => [c.name, c]));
const MEM_MAP = Object.fromEntries(MEMBERS.map(m => [m.name, m]));

/* fixture.json 的同步副本，供 file:// 直开时兜底 */
const FALLBACK_SEED = [
  ['E001','2026-10-02','林岚','餐饮',3250,'早餐'],
  ['E002','2026-10-04','陈宇','日用',8620,'家庭日用品'],
  ['E003','2026-10-05','小禾','交通',1200,'公交充值'],
  ['E004','2026-10-08','小禾','教育',18900,'绘画课程'],
  ['E005','2026-10-11','林岚','健康',6850,'门诊'],
  ['E006','2026-10-12','陈宇','居住',21680,'水电费'],
  ['E007','2026-10-15','陈宇','餐饮',14650,'周末聚餐'],
  ['E008','2026-10-18','林岚','日用',4399,'清洁用品'],
  ['E009','2026-10-21','陈宇','交通',5600,'加油'],
  ['E010','2026-10-24','小禾','教育',3580,'练习册'],
  ['E011','2026-10-26','林岚','餐饮',9735,'蔬菜采购'],
  ['E012','2026-10-30','陈宇','居住',12000,'网络费'],
  ['E013','2026-11-01','林岚','日用',5680,'纸巾补货'],
  ['E014','2026-11-03','陈宇','餐饮',4835,'周二晚餐'],
  ['E015','2026-11-04','小禾','交通',1800,'交通卡'],
  ['E016','2026-11-06','林岚','健康',9750,'配药'],
  ['E017','2026-11-07','小禾','教育',26800,'游泳课'],
  ['E018','2026-11-10','陈宇','居住',23860,'水电费'],
  ['E019','2026-11-12','林岚','餐饮',12345,'家庭买菜'],
  ['E020','2026-11-15','陈宇','交通',8800,'加油'],
  ['E021','2026-11-18','小禾','教育',6580,'故事书'],
  ['E022','2026-11-20','林岚','日用',7450,'厨具'],
  ['E023','2026-11-23','陈宇','餐饮',17590,'家庭聚餐'],
  ['E024','2026-11-26','林岚','居住',9900,'物业维修'],
].map(([id,date,member,category,fen,note]) => ({ id,date,member,category,amount_fen:fen,note }));

/* ================= 状态 ================= */
let records = [];
let viewMonth = '';      // 'YYYY-MM'
let searchQuery = '';
let editingId = null;
let deleteArmed = false;

/* ================= 工具 ================= */
const $ = s => document.querySelector(s);
function esc(s){ return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
function todayStr(){
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
}
function fmtYuan(fen){
  const neg = fen < 0; const v = Math.abs(fen);
  const int = Math.floor(v/100).toLocaleString('zh-CN');
  return `${neg?'-':''}¥${int}.${String(v%100).padStart(2,'0')}`;
}
const WEEK = ['周日','周一','周二','周三','周四','周五','周六'];
function dateLabel(ds){
  const [y,m,d] = ds.split('-').map(Number);
  const w = WEEK[new Date(y, m-1, d).getDay()];
  return `${m}月${d}日 · ${w}`;
}
function daysInMonth(ym){ const [y,m]=ym.split('-').map(Number); return new Date(y,m,0).getDate(); }
function nextMonth(ym){ const [y,m]=ym.split('-').map(Number); return m===11?`${y+1}-01`:`${y}-${String(m+1).padStart(2,'0')}`; }
function prevMonth(ym){ const [y,m]=ym.split('-').map(Number); return m===1?`${y-1}-12`:`${y}-${String(m-1).padStart(2,'0')}`; }
function monthLabel(ym){ const [y,m]=ym.split('-'); return `${y}年${Number(m)}月`; }

function normalizeDigits(s){
  return s.replace(/[０-９]/g, c => String(c.charCodeAt(0)-0xFF10))
          .replace(/[．。]/g,'.').replace(/，/g,',').replace(/\s+/g,'')
          .replace(/^¥/,"").replace(/^￥/,"");
}
/* 返回分；非法返回 null */
function parseAmount(raw){
  const s = normalizeDigits(raw);
  if(!/^\d{1,7}(\.\d{1,2})?$/.test(s)) return null;
  const fen = Math.round(parseFloat(s)*100);
  if(!Number.isFinite(fen) || fen <= 0) return null;
  return fen;
}

/* ================= 存取 ================= */
function load(){
  try{
    const raw = localStorage.getItem(STORE_KEY);
    if(raw){
      const data = JSON.parse(raw);
      if(Array.isArray(data.records)){ records = data.records; return; }
    }
  }catch(e){ /* 数据损坏则重新播种 */ }
  seed();
}
function save(){ localStorage.setItem(STORE_KEY, JSON.stringify({ records })); }
function seed(){
  const apply = list => { records = list.slice(); save(); afterSeed(); };
  fetch('fixture.json').then(r => { if(!r.ok) throw 0; return r.json(); })
    .then(fx => {
      if(!fx || !Array.isArray(fx.expenses) || !fx.expenses.length) throw 0;
      apply(fx.expenses.map(x => ({ id:x.id, date:x.date, member:x.member,
        category:x.category, amount_fen:x.amount_fen, note:x.note||'' })));
    })
    .catch(() => apply(FALLBACK_SEED));
}
function afterSeed(){
  const cur = todayStr().slice(0,7);
  const months = records.map(r => r.date.slice(0,7)).sort();
  viewMonth = months.length && months[months.length-1] > cur ? months[months.length-1]
            : (records.some(r => r.date.startsWith(cur)) || !months.length ? cur : months[months.length-1]);
  render();
}

/* ================= 渲染 ================= */
function render(){
  renderHeader();
  renderStats(monthRecords());
  renderRecords();
}
function monthRecords(){ return records.filter(r => r.date.startsWith(viewMonth)); }

function renderHeader(){
  const t = new Date();
  $('#todayLabel').textContent = `${t.getFullYear()}年${t.getMonth()+1}月${t.getDate()}日 · ${WEEK[t.getDay()]}`;
  $('#monthLabel').textContent = monthLabel(viewMonth);
  $('#nextMonth').disabled = viewMonth >= todayStr().slice(0,7);
}

function renderStats(list){
  const total = list.reduce((s,r) => s + r.amount_fen, 0);
  $('#monthTotal').textContent = fmtYuan(total);
  const dim = daysInMonth(viewMonth);
  const elapsed = viewMonth === todayStr().slice(0,7) ? new Date().getDate() : dim;
  $('#monthMeta').textContent = total
    ? `共 ${list.length} 笔 · 日均 ${fmtYuan(Math.round(total/Math.max(1,elapsed)))}`
    : '本月还没有记账，点下方「记一笔」开始吧';
  renderDonut(list, total);
  renderMembers(list, total);
}

function renderDonut(list, total){
  const svg = $('#donut');
  const center = $('#donutCenter');
  const legend = $('#catLegend');
  center.textContent = total ? fmtYuan(total) : '—';
  const sums = CATEGORIES.map(c => ({ ...c, fen: list.filter(r=>r.category===c.name).reduce((s,r)=>s+r.amount_fen,0) }))
                         .filter(c => c.fen > 0)
                         .sort((a,b) => b.fen - a.fen);
  if(!total){
    svg.innerHTML = '<circle class="donut-empty" cx="90" cy="90" r="68"/>';
    legend.innerHTML = '<li style="color:var(--ink-2)">暂无数据</li>';
    return;
  }
  const R = 68, C = 2*Math.PI*R;
  let offset = 0, html = `<circle class="donut-empty" cx="90" cy="90" r="${R}"/>`;
  for(const c of sums){
    const len = C * c.fen / total;
    html += `<circle cx="90" cy="90" r="${R}" fill="none" stroke="${c.color}" stroke-width="22"
      stroke-dasharray="${len.toFixed(3)} ${(C-len).toFixed(3)}"
      stroke-dashoffset="${(-offset).toFixed(3)}" transform="rotate(-90 90 90)"><title>${esc(c.name)} ${fmtYuan(c.fen)}</title></circle>`;
    offset += len;
  }
  svg.innerHTML = html;
  legend.innerHTML = sums.map(c => `<li>
      <span class="cat-dot" style="background:${c.color}"></span>
      <span class="cat-name">${c.icon} ${esc(c.name)}</span>
      <span class="cat-pct">${(c.fen/total*100).toFixed(1)}%</span>
      <span class="cat-amt">${fmtYuan(c.fen)}</span>
    </li>`).join('');
}

function renderMembers(list, total){
  const ul = $('#memberList');
  if(!list.length){ ul.innerHTML = '<li style="color:var(--ink-2);font-size:13px">暂无数据</li>'; return; }
  const max = Math.max(...MEMBERS.map(m => list.filter(r=>r.member===m.name).reduce((s,r)=>s+r.amount_fen,0)), 1);
  ul.innerHTML = MEMBERS.map(m => {
    const rs = list.filter(r => r.member === m.name);
    const fen = rs.reduce((s,r) => s + r.amount_fen, 0);
    const pct = total ? (fen/total*100).toFixed(1) : '0.0';
    return `<li>
      <div class="member-row-top">
        <span class="avatar" style="background:${m.color}">${esc(m.name[0])}</span>
        <span class="member-name">${esc(m.name)} <span class="member-cnt">${rs.length} 笔 · ${pct}%</span></span>
        <span class="member-amt">${fmtYuan(fen)}</span>
      </div>
      <div class="bar-track"><div class="bar-fill" style="width:${(fen/max*100).toFixed(1)}%;background:${m.color}"></div></div>
    </li>`;
  }).join('');
}

function renderRecords(){
  const box = $('#recordList');
  const q = searchQuery.trim();
  let list, title;
  if(q){
    const nq = normalizeDigits(q).toLowerCase();
    list = records.filter(r => {
      const amt = (r.amount_fen/100).toString();
      return r.note.toLowerCase().includes(nq) || r.member.includes(nq) ||
             r.category.includes(nq) || r.date.includes(nq) || amt.includes(nq);
    });
    title = `搜索结果（${list.length}）`;
  }else{
    list = monthRecords();
    title = '账单明细';
  }
  $('#recordsTitle').textContent = title;
  $('#clearSearch').hidden = !q;

  if(!list.length){
    box.innerHTML = `<div class="empty-tip">${q ? '没有找到匹配的账单，换个关键词试试' : '这个月还没有记录'}</div>`;
    return;
  }
  const sorted = list.slice().sort((a,b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
  const byDay = {};
  for(const r of sorted){ (byDay[r.date] = byDay[r.date] || []).push(r); }
  let html = q ? `<div class="search-tip">在全部账单中搜索「${esc(q)}」，点击任意账单即可修改</div>` : '';
  for(const [day, rs] of Object.entries(byDay)){
    const dayFen = rs.reduce((s,r) => s + r.amount_fen, 0);
    html += `<div class="day-group"><div class="day-head"><b>${dateLabel(day)}</b><span>${fmtYuan(dayFen)}</span></div>`;
    for(const r of rs){
      const c = CAT_MAP[r.category] || { icon:'💰', color:'#999' };
      const m = MEM_MAP[r.member] || { color:'#999' };
      html += `<button class="rec" data-id="${esc(r.id)}">
        <span class="rec-icon" style="background:${c.color}22">${c.icon}</span>
        <span class="rec-mid">
          <span class="rec-note">${esc(r.note || r.category)}</span>
          <span class="rec-sub">
            <span class="avatar" style="width:16px;height:16px;font-size:9px;background:${m.color}">${esc(r.member[0])}</span>
            ${esc(r.member)}<span class="rec-tag">${esc(r.category)}</span>${q ? `<span class="rec-tag">${monthLabel(r.date.slice(0,7))}</span>` : ''}
          </span>
        </span>
        <span class="rec-amt">${fmtYuan(r.amount_fen)}</span>
      </button>`;
    }
    html += '</div>';
  }
  box.innerHTML = html;
}

/* ================= 弹层 ================= */
const sheetMask = () => $('#sheetMask');
let selCat = null, selMem = null;

function buildChips(){
  $('#catChips').innerHTML = CATEGORIES.map(c =>
    `<button type="button" class="chip" data-cat="${c.name}">${c.icon} ${c.name}</button>`).join('');
  $('#memberChips').innerHTML = MEMBERS.map(m =>
    `<button type="button" class="chip" data-mem="${m.name}"><span class="avatar" style="width:18px;height:18px;font-size:10px;background:${m.color}">${m.name[0]}</span>${m.name}</button>`).join('');
}
function markChips(){
  document.querySelectorAll('#catChips .chip').forEach(b => b.classList.toggle('on', b.dataset.cat === selCat));
  document.querySelectorAll('#memberChips .chip').forEach(b => b.classList.toggle('on', b.dataset.mem === selMem));
}
function openSheet(rec){
  editingId = rec ? rec.id : null;
  deleteArmed = false;
  $('#sheetTitle').textContent = rec ? '修改账单' : '记一笔';
  $('#amountInput').value = rec ? String(rec.amount_fen/100) : '';
  selCat = rec ? rec.category : null;
  selMem = rec ? rec.member : null;
  $('#dateInput').value = rec ? rec.date : todayStr();
  $('#dateInput').max = todayStr();
  $('#noteInput').value = rec ? (rec.note || '') : '';
  $('#deleteBtn').hidden = !rec;
  $('#deleteBtn').classList.remove('armed');
  $('#deleteBtn').textContent = '删除';
  $('#amountError').hidden = true;
  $('.amount-row').classList.remove('invalid');
  markChips();
  sheetMask().hidden = false;
  document.body.style.overflow = 'hidden';
  if(!rec) setTimeout(() => $('#amountInput').focus(), 80);
}
function closeSheet(){
  sheetMask().hidden = true;
  document.body.style.overflow = '';
}
function showAmountError(msg){
  $('#amountError').textContent = msg;
  $('#amountError').hidden = false;
  $('.amount-row').classList.add('invalid');
}
function saveFromSheet(){
  const amountRaw = $('#amountInput').value;
  const date = $('#dateInput').value;
  $('#amountError').hidden = true;
  $('.amount-row').classList.remove('invalid');

  const norm = normalizeDigits(amountRaw);
  let err = null;
  if(!norm.trim()) err = '请输入金额';
  else if(/^\./.test(norm) || !/^\d{0,7}(\.\d{0,2})?$/.test(norm)) err = '金额格式不对，最多两位小数';
  else if(parseAmount(norm) === null) err = '金额需大于 0';
  if(err){ showAmountError(err); $('#amountInput').focus(); return; }
  if(!selCat){ showAmountError(''); $('#amountError').textContent='请选择一个类别'; $('#amountError').hidden=false; return; }
  if(!selMem){ $('#amountError').textContent = '请选择家庭成员'; $('#amountError').hidden = false; return; }
  if(!date){ $('#amountError').textContent = '请选择日期'; $('#amountError').hidden = false; return; }
  if(date > todayStr()){ $('#amountError').textContent = '日期不能晚于今天'; $('#amountError').hidden = false; return; }

  const rec = { id: editingId || nextId(), date, member: selMem, category: selCat,
                amount_fen: parseAmount(norm), note: $('#noteInput').value.trim().slice(0,30) };
  if(editingId){
    records = records.map(r => r.id === editingId ? rec : r);
  }else{
    records.push(rec);
  }
  save();
  searchQuery = '';
  $('#searchInput').value = '';
  viewMonth = rec.date.slice(0,7);
  closeSheet();
  render();
  toast(editingId ? '已修改 ✅' : '已记好 ✅');
}
function nextId(){
  let max = 0;
  for(const r of records){ const n = parseInt(String(r.id).replace(/^\D+/,''), 10); if(Number.isFinite(n)) max = Math.max(max, n); }
  return 'E' + String(max + 1).padStart(3, '0');
}
function deleteRecord(){
  records = records.filter(r => r.id !== editingId);
  save(); closeSheet(); render(); toast('已删除');
}

/* ================= toast ================= */
let toastTimer = null;
function toast(msg){
  const t = $('#toast');
  t.textContent = msg; t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 1800);
}

/* ================= 事件绑定 ================= */
function bind(){
  $('#prevMonth').addEventListener('click', () => { viewMonth = prevMonth(viewMonth); render(); });
  $('#nextMonth').addEventListener('click', () => {
    if(viewMonth < todayStr().slice(0,7)){ viewMonth = nextMonth(viewMonth); render(); }
  });
  $('#addBtn').addEventListener('click', () => openSheet(null));
  $('#sheetClose').addEventListener('click', closeSheet);
  $('#saveBtn').addEventListener('click', saveFromSheet);
  sheetMask().addEventListener('click', e => { if(e.target === sheetMask()) closeSheet(); });
  document.addEventListener('keydown', e => { if(e.key === 'Escape' && !sheetMask().hidden) closeSheet(); });

  $('#catChips').addEventListener('click', e => {
    const b = e.target.closest('[data-cat]'); if(!b) return; selCat = b.dataset.cat; markChips();
  });
  $('#memberChips').addEventListener('click', e => {
    const b = e.target.closest('[data-mem]'); if(!b) return; selMem = b.dataset.mem; markChips();
  });
  $('#amountInput').addEventListener('input', () => {
    $('#amountError').hidden = true; $('.amount-row').classList.remove('invalid');
  });
  $('#amountInput').addEventListener('keydown', e => { if(e.key === 'Enter') saveFromSheet(); });

  $('#deleteBtn').addEventListener('click', () => {
    const btn = $('#deleteBtn');
    if(!deleteArmed){ deleteArmed = true; btn.classList.add('armed'); btn.textContent = '确认删除？'; }
    else deleteRecord();
  });

  $('#recordList').addEventListener('click', e => {
    const el = e.target.closest('[data-id]'); if(!el) return;
    const rec = records.find(r => r.id === el.dataset.id);
    if(rec) openSheet(rec);
  });

  const si = $('#searchInput');
  si.addEventListener('input', () => { searchQuery = si.value; renderRecords(); });
  $('#clearSearch').addEventListener('click', () => { si.value=''; searchQuery=''; renderRecords(); si.focus(); });
}

/* ================= 启动 ================= */
buildChips();
bind();
load();
if(!viewMonth){ afterSeed(); }
