/* 统计：所有数字均由当前账单实时推导，改一笔账，各处汇总同步变化 */
window.HZ = window.HZ || {};

HZ.stats = (function () {
  const D = HZ.date;
  const M = HZ.money;

  function inMonth(list, key) {
    return list.filter(function (e) { return D.monthKey(e.date) === key; });
  }

  function groupSum(list, field) {
    const map = Object.create(null);
    list.forEach(function (e) {
      const g = map[e[field]] || (map[e[field]] = { fen: 0, count: 0 });
      g.fen += e.amountFen;
      g.count += 1;
    });
    return map;
  }

  function toRows(map, total) {
    return Object.keys(map).map(function (name) {
      return { name: name, fen: map[name].fen, count: map[name].count, pct: M.pct(map[name].fen, total) };
    }).sort(function (a, b) { return b.fen - a.fen; });
  }

  /** 单月汇总 */
  function month(key) {
    const all = HZ.store.all();
    const list = inMonth(all, key);
    const total = list.reduce(function (s, e) { return s + e.amountFen; }, 0);
    const days = daysInMonth(key);
    const today = D.today();
    // 本月还没过完时，日均按已过天数算，避免“日均”失真
    const elapsed = key === D.monthKey(today) ? Math.max(1, D.dayOfMonth(today)) : days;

    const byCat = groupSum(list, 'category');
    const byMem = groupSum(list, 'member');

    const dailyMap = Object.create(null);
    list.forEach(function (e) {
      const d = D.dayOfMonth(e.date);
      const cur = dailyMap[d] || { day: d, fen: 0, count: 0, iso: e.date };
      cur.fen += e.amountFen;
      cur.count += 1;
      cur.iso = e.date;
      dailyMap[d] = cur;
    });
    const daily = [];
    for (let d = 1; d <= days; d++) daily.push(dailyMap[d] || { day: d, fen: 0, count: 0, iso: key + '-' + String(d).padStart(2, '0') });

    const top = list.slice().sort(function (a, b) { return b.amountFen - a.amountFen; }).slice(0, 5);

    const prev = monthTotals(key)[D.shiftMonth(key, -1)];

    return {
      key: key,
      label: D.monthLabel(key),
      count: list.length,
      totalFen: total,
      days: days,
      avgPerDay: Math.round(total / elapsed),
      avgPerBill: list.length ? Math.round(total / list.length) : 0,
      elapsed: elapsed,
      isCurrent: key === D.monthKey(today),
      byCategory: toRows(byCat, total).map(function (r) { r.color = HZ.store.categoryColor(r.name); r.icon = HZ.store.categoryIcon(r.name); return r; }),
      byMember: toRows(byMem, total).map(function (r) { r.color = HZ.store.memberColor(r.name); return r; }),
      daily: daily,
      busiest: daily.slice().sort(function (a, b) { return b.fen - a.fen; })[0] || null,
      top: top,
      prevFen: prev || 0,
      diffFen: total - (prev || 0),
      diffPct: prev ? M.pct(total - prev, prev) : null,
      list: list
    };
  }

  /** 有账单的月份 -> 总额，只算一次，供环比使用 */
  const totalsCache = Object.create(null);
  function monthTotals(key) {
    const cacheKey = key + '|' + HZ.store.peek().updatedAt;
    if (totalsCache[cacheKey]) return totalsCache[cacheKey];
    const out = Object.create(null);
    HZ.store.all().forEach(function (e) {
      const mk = D.monthKey(e.date);
      out[mk] = (out[mk] || 0) + e.amountFen;
    });
    totalsCache[cacheKey] = out;
    return out;
  }

  function daysInMonth(key) {
    const p = String(key).split('-');
    return new Date(Number(p[0]), Number(p[1]), 0).getDate();
  }

  /** 有数据的月份（倒序），并保证包含当前月 */
  function months() {
    const set = Object.create(null);
    HZ.store.all().forEach(function (e) { set[D.monthKey(e.date)] = 1; });
    const cur = D.monthKey(D.today());
    set[cur] = 1;
    return Object.keys(set).sort().reverse();
  }

  /** 最晚一笔账所在的月份；没有账单时回到当前月 */
  function latestMonthWithData() {
    const totals = monthTotals(D.monthKey(D.today()));
    const withData = months().filter(function (k) { return totals[k]; });
    return withData.length ? withData[0] : D.monthKey(D.today());
  }

  /** 全部月份的总览，用于筛选下拉 */
  function overall() {
    const list = HZ.store.all();
    const totals = monthTotals(D.monthKey(D.today()));
    return {
      count: list.length,
      totalFen: list.reduce(function (s, e) { return s + e.amountFen; }, 0),
      months: months().filter(function (k) { return totals[k]; })
    };
  }

  /** 明细查询：月份 / 分类 / 成员 / 关键词 组合筛选 */
  function query(f) {
    const opts = f || {};
    const kw = String(opts.text || '').trim().toLowerCase();
    return HZ.store.all().filter(function (e) {
      if (opts.month && D.monthKey(e.date) !== opts.month) return false;
      if (opts.category && e.category !== opts.category) return false;
      if (opts.member && e.member !== opts.member) return false;
      if (opts.date && e.date !== opts.date) return false;
      if (kw) {
        const hay = (e.note + ' ' + e.member + ' ' + e.category + ' ' + e.date).toLowerCase();
        if (hay.indexOf(kw) === -1) return false;
      }
      return true;
    });
  }

  /** 按日期分组（倒序），带每日小计 */
  function groupByDay(list) {
    const groups = [];
    const index = Object.create(null);
    list.forEach(function (e) {
      if (!index[e.date]) {
        index[e.date] = { date: e.date, items: [], fen: 0 };
        groups.push(index[e.date]);
      }
      index[e.date].items.push(e);
      index[e.date].fen += e.amountFen;
    });
    return groups;
  }

  /** 连续有账天数 */
  function streak() {
    const days = {};
    HZ.store.all().forEach(function (e) { days[e.date] = 1; });
    let n = 0;
    const cursor = new Date();
    if (!days[D.toISO(cursor)]) cursor.setDate(cursor.getDate() - 1);
    while (days[D.toISO(cursor)]) { n++; cursor.setDate(cursor.getDate() - 1); }
    return n;
  }

  /** 月份 -> 当月支出（分） */
  function totalsByMonth() { return monthTotals(D.monthKey(D.today())); }

  return { month: month, totalsByMonth: totalsByMonth, months: months, query: query, groupByDay: groupByDay, overall: overall, streak: streak, daysInMonth: daysInMonth, latestMonthWithData: latestMonthWithData };
})();
