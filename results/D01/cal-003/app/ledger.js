(function (root) {
  'use strict';
  const MAX_AMOUNT = 99999999999;
  const money = fen => (fen / 100).toLocaleString('zh-CN', {minimumFractionDigits: 2, maximumFractionDigits: 2});
  function parseAmount(value) {
    const text = String(value).trim();
    if (!/^\d{1,9}(\.\d{1,2})?$/.test(text)) throw new Error('请输入有效金额，最多两位小数，例如 35.80。');
    const [whole, fraction = ''] = text.split('.');
    const fen = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
    if (fen <= 0 || fen > MAX_AMOUNT) throw new Error('支出金额须大于 0，且不超过 999,999,999.99 元。');
    return fen;
  }
  function validDate(date) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < '1900-01-01') return false;
    const d = new Date(date + 'T12:00:00Z');
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0,10) === date;
  }
  function validateData(data, seed) {
    if (!data || !Array.isArray(data.expenses) || data.expenses.length > 100000) throw new Error('备份格式无效，或账单数量超过 100,000 笔。');
    const ids = new Set();
    for (const x of data.expenses) {
      if (!x || typeof x.id !== 'string' || !x.id || ids.has(x.id) || !validDate(x.date) || x.date > seed.business_date || !seed.members.includes(x.member) || !seed.categories.includes(x.category) || !Number.isSafeInteger(x.amount_fen) || x.amount_fen <= 0 || x.amount_fen > MAX_AMOUNT || typeof x.note !== 'string' || x.note.length > 100) throw new Error('账单数据无效：请检查日期、金额、成员、类别或重复编号。');
      ids.add(x.id);
    }
    return data.expenses.map(({id,date,member,category,amount_fen,note}) => ({id,date,member,category,amount_fen,note}));
  }
  const total = rows => rows.reduce((sum, row) => sum + row.amount_fen, 0);
  const monthRows = (rows, month) => rows.filter(row => row.date.slice(0,7) === month);
  function aggregate(rows, keys, field) { return keys.map(key => ({key, amount: total(rows.filter(x => x[field] === key)), count: rows.filter(x => x[field] === key).length})); }
  function filter(rows, options) {
    const query = options.query.trim().toLocaleLowerCase();
    return rows.filter(x => (!options.month || x.date.startsWith(options.month)) && (!options.category || options.category === x.category) && (!options.member || options.member === x.member) && (!query || [x.note,x.member,x.category,x.date,(x.amount_fen / 100).toFixed(2),money(x.amount_fen)].join(' ').toLocaleLowerCase().includes(query))).sort((a,b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
  }
  root.Ledger = {money,parseAmount,validDate,validateData,total,monthRows,aggregate,filter};
})(typeof window !== 'undefined' ? window : globalThis);
