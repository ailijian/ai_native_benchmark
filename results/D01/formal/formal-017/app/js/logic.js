'use strict';

const CATEGORY_COLORS = {
  '餐饮': '#ff7a5c',
  '日用': '#4da9ff',
  '交通': '#8e7bff',
  '教育': '#2fbf87',
  '健康': '#ffb03a',
  '居住': '#46bcc8'
};
const FALLBACK_COLORS = ['#e86ba9', '#7a8699', '#b0894f', '#5c8a4f', '#8a5cd6', '#d65c5c'];

function categoryColor(name, categories) {
  if (CATEGORY_COLORS[name]) return CATEGORY_COLORS[name];
  const i = (categories || []).indexOf(name);
  return FALLBACK_COLORS[(i < 0 ? 0 : i) % FALLBACK_COLORS.length];
}

function parseAmountToFen(str) {
  const s = String(str == null ? '' : str).trim().replace(/^￥|^¥/, '');
  if (!s) return { ok: false, error: '请输入金额' };
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(s)) return { ok: false, error: '金额应为正数，最多两位小数' };
  const parts = s.split('.');
  const dec = (parts[1] || '').padEnd(2, '0');
  const fen = Number(parts[0]) * 100 + Number(dec);
  if (!(fen > 0)) return { ok: false, error: '金额需大于 0' };
  return { ok: true, fen: fen };
}

function formatFen(fen) {
  const yuan = Math.floor(fen / 100);
  const cent = String(fen % 100).padStart(2, '0');
  return '¥' + String(yuan).replace(/\B(?=(\d{3})+$)/g, ',') + '.' + cent;
}

function fenToYuan(fen) {
  return Math.floor(fen / 100) + '.' + String(fen % 100).padStart(2, '0');
}

function monthKey(dateStr) { return dateStr.slice(0, 7); }

function monthLabel(key) {
  const parts = key.split('-');
  return parts[0] + '年' + Number(parts[1]) + '月';
}

function addMonths(key, delta) {
  let y = Number(key.slice(0, 4));
  let m = Number(key.slice(5, 7)) + delta;
  y += Math.floor((m - 1) / 12);
  m = ((m - 1) % 12 + 12) % 12 + 1;
  return y + '-' + String(m).padStart(2, '0');
}

function isValidDateStr(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const p = s.split('-').map(Number);
  const dt = new Date(p[0], p[1] - 1, p[2]);
  return dt.getFullYear() === p[0] && dt.getMonth() === p[1] - 1 && dt.getDate() === p[2];
}

function dayLabel(s) {
  const p = s.split('-').map(Number);
  return p[1] + '月' + p[2] + '日';
}

function weekdayCn(s) {
  const p = s.split('-').map(Number);
  return '周' + '日一二三四五六'[new Date(p[0], p[1] - 1, p[2]).getDay()];
}

function filterExpenses(list, f) {
  const q = (f.query || '').trim().toLowerCase();
  return list.filter(function (e) {
    if (f.month && monthKey(e.date) !== f.month) return false;
    if (f.member && e.member !== f.member) return false;
    if (f.category && e.category !== f.category) return false;
    if (q) {
      const hay = (e.note + ' ' + e.category + ' ' + e.member + ' ' + e.date).toLowerCase();
      if (hay.indexOf(q) === -1) return false;
    }
    return true;
  });
}

function sortDesc(list) {
  return list.slice().sort(function (a, b) {
    if (a.date !== b.date) return a.date < b.date ? 1 : -1;
    return a.id < b.id ? 1 : a.id > b.id ? -1 : 0;
  });
}

function sumFen(list) {
  return list.reduce(function (s, e) { return s + e.amountFen; }, 0);
}

function monthlyStats(list, month) {
  const items = list.filter(function (e) { return monthKey(e.date) === month; });
  const totalFen = sumFen(items);
  function groupBy(key) {
    const map = new Map();
    items.forEach(function (e) { map.set(e[key], (map.get(e[key]) || 0) + e.amountFen); });
    return Array.from(map.entries())
      .map(function (en) { return { name: en[0], fen: en[1], pct: totalFen ? en[1] / totalFen * 100 : 0 }; })
      .sort(function (a, b) { return b.fen - a.fen; });
  }
  return { totalFen: totalFen, count: items.length, byCategory: groupBy('category'), byMember: groupBy('member') };
}

function listMonths(list) {
  const set = new Set(list.map(function (e) { return monthKey(e.date); }));
  return Array.from(set).sort().reverse();
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { categoryColor, parseAmountToFen, formatFen, fenToYuan, monthKey, monthLabel, addMonths, isValidDateStr, dayLabel, weekdayCn, filterExpenses, sortDesc, sumFen, monthlyStats, listMonths };
}
