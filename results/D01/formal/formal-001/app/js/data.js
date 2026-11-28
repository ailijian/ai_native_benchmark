"use strict";
const DB_KEY = "anxin-ledger-v1";

const CAT_ICONS = { "餐饮":"🍜", "日用":"🧴", "交通":"🚌", "教育":"📚", "健康":"💊", "居住":"🏠" };
const CAT_COLORS = { "餐饮":"#2fa46f", "日用":"#3d87d9", "交通":"#e8a33d", "教育":"#8770e0", "健康":"#e0645c", "居住":"#2fa8b8" };
const PALETTE = ["#5fb878", "#6fa8e8", "#e8b04b", "#a58ae8", "#ec8b74", "#55b8c9", "#d977a8", "#8fa3b8"];

function colorFor(i, custom) { return custom ? PALETTE[i % PALETTE.length] : null; }

function seedData() {
  const s = window.__SEED__;
  return {
    businessDate: s.businessDate,
    members: s.members.map((name, i) => ({ name, color: colorFor(i, false) || PALETTE[i % PALETTE.length] })),
    categories: s.categories.map((name, i) => ({ name, color: CAT_COLORS[name] || PALETTE[i % PALETTE.length], icon: CAT_ICONS[name] || "🧾" })),
    expenses: s.expenses.map(e => ({ ...e }))
  };
}

function normalize(raw) {
  const d = seedData();
  raw = raw || {};
  if (raw.businessDate) d.businessDate = raw.businessDate;
  if (Array.isArray(raw.members) && raw.members.length) d.members = raw.members;
  if (Array.isArray(raw.categories) && raw.categories.length) d.categories = raw.categories;
  if (Array.isArray(raw.expenses)) d.expenses = raw.expenses;
  return d;
}

let DATA = null;

async function load() {
  try {
    const res = await fetch("fixture.json", { cache: "no-store" });
    if (res.ok) {
      const j = await res.json();
      if (j && Array.isArray(j.expenses) && j.expenses.length) {
        return normalize({
          businessDate: j.business_date,
          members: j.members.map((n, i) => ({ name: n, color: PALETTE[i % PALETTE.length] })),
          categories: (j.categories || []).map((n, i) => ({ name: n, color: CAT_COLORS[n] || PALETTE[i % PALETTE.length], icon: CAT_ICONS[n] || "🧾" })),
          expenses: j.expenses.map(e => ({ id: e.id, date: e.date, member: e.member, category: e.category, amount: e.amount_fen, note: e.note || "" }))
        });
      }
    }
  } catch (err) { /* 使用内置示例数据 */ }
  return seedData();
}

function save() {
  try { localStorage.setItem(DB_KEY, JSON.stringify(DATA)); } catch (err) { console.warn("保存失败", err); }
}

function storeInit() {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(DB_KEY)); } catch (err) { saved = null; }
  return load().then(seed => { DATA = saved ? normalize(saved) : seed; return DATA; });
}

function today() { return DATA.businessDate; }
function getExpenses() { return DATA.expenses; }
function getMembers() { return DATA.members.map(m => m.name); }
function getCategories() { return DATA.categories.map(c => c.name); }
function memberInfo(name) { return DATA.members.find(m => m.name === name) || { name, color: "#8fa3b8" }; }
function categoryInfo(name) { return DATA.categories.find(c => c.name === name) || { name, color: "#8fa3b8", icon: "🧾" }; }

function nextId() { return "x" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
function addExpense(rec) { const e = { ...rec, id: nextId() }; DATA.expenses.push(e); save(); return e; }
function updateExpense(id, patch) { const e = DATA.expenses.find(x => x.id === id); if (e) { Object.assign(e, patch); save(); } return e; }
function removeExpense(id) { const i = DATA.expenses.findIndex(x => x.id === id); if (i < 0) return null; const e = DATA.expenses[i]; DATA.expenses.splice(i, 1); save(); return e; }
function restoreExpense(e) { if (!DATA.expenses.some(x => x.id === e.id)) DATA.expenses.push(e); save(); }

function addMember(name) {
  if (DATA.members.some(m => m.name === name)) return { err: "已有同名成员" };
  DATA.members.push({ name, color: PALETTE[DATA.members.length % PALETTE.length] });
  save(); return { ok: true };
}
function addCategory(name) {
  if (DATA.categories.some(c => c.name === name)) return { err: "已有同名类别" };
  DATA.categories.push({ name, color: PALETTE[DATA.categories.length % PALETTE.length], icon: "🧾" });
  save(); return { ok: true };
}

/* ---- 金额（分 <-> 元） ---- */
function fmtYuan(fen) { return (fen / 100).toFixed(2); }
function fmtMoney(fen) {
  const n = fmtYuan(fen);
  const [i, d] = n.split(".");
  return i.replace(/\B(?=(\d{3})+(?!\d))/g, ",") + "." + d;
}
function parseFen(s) {
  if (!/^\d{0,7}(\.\d{0,2})?$/.test(s) || s === "" || s === ".") return NaN;
  const [i, d = ""] = s.split(".");
  return (Number(i || 0) * 100) + Number((d + "00").slice(0, 2));
}

/* ---- 统计 ---- */
function sum(list) { return list.reduce((a, e) => a + e.amount, 0); }
function monthKey(ym, date) { return date >= ym + "-01" && date <= ymEnd(ym); }
function ymEnd(ym) { const [y, m] = ym.split("-").map(Number); return `${y}-${String(m).padStart(2, "0")}-${String(new Date(y, m, 0).getDate()).padStart(2, "0")}`; }
function ymMinus(ym, k) { const [y, m] = ym.split("-").map(Number); const d = new Date(y, m - 1 - k, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; }

function byMonth(ym) { return DATA.expenses.filter(e => monthKey(ym, e.date)); }
function monthTotal(ym) { return sum(byMonth(ym)); }
function catBreakdown(ym) {
  const map = new Map();
  byMonth(ym).forEach(e => map.set(e.category, (map.get(e.category) || 0) + e.amount));
  return [...map.entries()].map(([name, fen]) => ({ name, fen, ...categoryInfo(name) })).sort((a, b) => b.fen - a.fen);
}
function memberBreakdown(ym) {
  const map = new Map();
  byMonth(ym).forEach(e => map.set(e.member, (map.get(e.member) || 0) + e.amount));
  return DATA.members.filter(m => map.has(m.name)).map(m => ({ name: m.name, color: m.color, fen: map.get(m.name) })).sort((a, b) => b.fen - a.fen);
}
function trendMonths(n) {
  const out = [];
  for (let k = n - 1; k >= 0; k--) {
    const ym = ymMinus(today().slice(0, 7), k);
    out.push({ ym, label: Number(ym.slice(5)) + "月", fen: monthTotal(ym) });
  }
  return out;
}

function escapeHtml(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }
