const Store = (function () {
  'use strict';
  const LS_KEY = 'family-ledger-v1';

  function hasStorage() { return typeof localStorage !== 'undefined'; }

  function loadState() {
    if (!hasStorage()) return null;
    try {
      const raw = localStorage.getItem(LS_KEY);
      if (!raw) return null;
      const s = JSON.parse(raw);
      return (s && s.version === 1 && Array.isArray(s.expenses)) ? s : null;
    } catch (e) { return null; }
  }

  function saveState(s) {
    if (hasStorage()) localStorage.setItem(LS_KEY, JSON.stringify(s));
  }

  function seqFromId(id) {
    const m = /^E(\d+)$/.exec(id || '');
    return m ? parseInt(m[1], 10) : 0;
  }

  async function init(fetcher) {
    let s = loadState();
    if (s) return s;
    const fx = await fetcher('fixture.json');
    const expenses = fx.expenses.map(e => ({
      id: e.id, date: e.date, member: e.member, category: e.category,
      amount_fen: e.amount_fen, note: e.note || ''
    }));
    const maxSeq = expenses.reduce((m, e) => Math.max(m, seqFromId(e.id)), 0);
    s = {
      version: 1,
      businessDate: fx.business_date,
      members: fx.members.slice(),
      categories: fx.categories.slice(),
      expenses: expenses,
      nextSeq: maxSeq + 1
    };
    saveState(s);
    return s;
  }

  function nextId(s) { return 'E' + String(s.nextSeq).padStart(3, '0'); }

  function add(s, data) {
    const e = {
      id: nextId(s), date: data.date, member: data.member,
      category: data.category, amount_fen: data.amount_fen, note: data.note || ''
    };
    s.expenses.push(e);
    s.nextSeq += 1;
    saveState(s);
    return e;
  }

  function update(s, id, data) {
    const e = s.expenses.find(x => x.id === id);
    if (!e) return null;
    e.date = data.date; e.member = data.member; e.category = data.category;
    e.amount_fen = data.amount_fen; e.note = data.note || '';
    saveState(s);
    return e;
  }

  function remove(s, id) {
    const i = s.expenses.findIndex(x => x.id === id);
    if (i < 0) return false;
    s.expenses.splice(i, 1);
    saveState(s);
    return true;
  }

  function byDateDesc(a, b) {
    if (a.date !== b.date) return a.date < b.date ? 1 : -1;
    return a.id < b.id ? 1 : -1;
  }

  function byMonth(s, ym) {
    return s.expenses.filter(e => e.date.slice(0, 7) === ym).sort(byDateDesc);
  }

  function amountStrings(fen) {
    const yuan = (fen / 100).toFixed(2);
    return [yuan, yuan.replace(/0$/, ''), String(fen)];
  }

  function search(s, q) {
    q = q.trim().toLowerCase();
    if (!q) return [];
    return s.expenses.filter(e =>
      (e.note || '').toLowerCase().includes(q) ||
      e.member.toLowerCase().includes(q) ||
      e.category.toLowerCase().includes(q) ||
      e.date.includes(q) ||
      amountStrings(e.amount_fen).some(v => v.includes(q))
    ).sort(byDateDesc);
  }

  function total(list) { return list.reduce((t, e) => t + e.amount_fen, 0); }

  function groupSum(list, key) {
    const m = new Map();
    for (const e of list) m.set(e[key], (m.get(e[key]) || 0) + e.amount_fen);
    return Array.from(m.entries())
      .map(([k, v]) => ({ key: k, total: v }))
      .sort((a, b) => b.total - a.total);
  }

  function parseAmountToFen(str) {
    if (typeof str !== 'string') return null;
    str = str.trim().replace(/^[\u00a5\uffe5]/, '').replace(/,/g, '');
    if (!/^\d+(\.\d{1,2})?$/.test(str)) return null;
    const parts = str.split('.');
    const fen = parseInt(parts[0], 10) * 100 + (parts[1] ? parseInt(parts[1].padEnd(2, '0'), 10) : 0);
    return fen;
  }

  function formatFen(fen) {
    const sign = fen < 0 ? '-' : '';
    fen = Math.abs(fen);
    const yuan = String(Math.floor(fen / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return sign + '\u00a5' + yuan + '.' + String(fen % 100).padStart(2, '0');
  }

  function monthLabel(ym) {
    const p = ym.split('-');
    return p[0] + '\u5e74' + parseInt(p[1], 10) + '\u6708';
  }

  function shiftMonth(ym, d) {
    const p = ym.split('-').map(Number);
    const dt = new Date(p[0], p[1] - 1 + d, 1);
    return dt.getFullYear() + '-' + String(dt.getMonth() + 1).padStart(2, '0');
  }

  return {
    init: init, add: add, update: update, remove: remove,
    byMonth: byMonth, search: search, total: total, groupSum: groupSum,
    parseAmountToFen: parseAmountToFen, formatFen: formatFen,
    monthLabel: monthLabel, shiftMonth: shiftMonth, saveState: saveState
  };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = Store;
