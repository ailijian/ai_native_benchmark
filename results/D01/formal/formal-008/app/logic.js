'use strict';

var SEED = {
  members: ["林岚", "陈宇", "小禾"],
  categories: ["餐饮", "日用", "交通", "教育", "健康", "居住"],
  expenses: [
    { id: "E001", date: "2026-10-02", member: "林岚", category: "餐饮", amount_fen: 3250, note: "早餐" },
    { id: "E002", date: "2026-10-04", member: "陈宇", category: "日用", amount_fen: 8620, note: "家庭日用品" },
    { id: "E003", date: "2026-10-05", member: "小禾", category: "交通", amount_fen: 1200, note: "公交充值" },
    { id: "E004", date: "2026-10-08", member: "小禾", category: "教育", amount_fen: 18900, note: "绘画课程" },
    { id: "E005", date: "2026-10-11", member: "林岚", category: "健康", amount_fen: 6850, note: "门诊" },
    { id: "E006", date: "2026-10-12", member: "陈宇", category: "居住", amount_fen: 21680, note: "水电费" },
    { id: "E007", date: "2026-10-15", member: "陈宇", category: "餐饮", amount_fen: 14650, note: "周末聚餐" },
    { id: "E008", date: "2026-10-18", member: "林岚", category: "日用", amount_fen: 4399, note: "清洁用品" },
    { id: "E009", date: "2026-10-21", member: "陈宇", category: "交通", amount_fen: 5600, note: "加油" },
    { id: "E010", date: "2026-10-24", member: "小禾", category: "教育", amount_fen: 3580, note: "练习册" },
    { id: "E011", date: "2026-10-26", member: "林岚", category: "餐饮", amount_fen: 9735, note: "蔬菜采购" },
    { id: "E012", date: "2026-10-30", member: "陈宇", category: "居住", amount_fen: 12000, note: "网络费" },
    { id: "E013", date: "2026-11-01", member: "林岚", category: "日用", amount_fen: 5680, note: "纸巾补货" },
    { id: "E014", date: "2026-11-03", member: "陈宇", category: "餐饮", amount_fen: 4835, note: "周二晚餐" },
    { id: "E015", date: "2026-11-04", member: "小禾", category: "交通", amount_fen: 1800, note: "交通卡" },
    { id: "E016", date: "2026-11-06", member: "林岚", category: "健康", amount_fen: 9750, note: "配药" },
    { id: "E017", date: "2026-11-07", member: "小禾", category: "教育", amount_fen: 26800, note: "游泳课" },
    { id: "E018", date: "2026-11-10", member: "陈宇", category: "居住", amount_fen: 23860, note: "水电费" },
    { id: "E019", date: "2026-11-12", member: "林岚", category: "餐饮", amount_fen: 12345, note: "家庭买菜" },
    { id: "E020", date: "2026-11-15", member: "陈宇", category: "交通", amount_fen: 8800, note: "加油" },
    { id: "E021", date: "2026-11-18", member: "小禾", category: "教育", amount_fen: 6580, note: "故事书" },
    { id: "E022", date: "2026-11-20", member: "林岚", category: "日用", amount_fen: 7450, note: "厨具" },
    { id: "E023", date: "2026-11-23", member: "陈宇", category: "餐饮", amount_fen: 17590, note: "家庭聚餐" },
    { id: "E024", date: "2026-11-26", member: "林岚", category: "居住", amount_fen: 9900, note: "物业维修" }
  ]
};

var CATEGORY_META = {
  "餐饮": { icon: "🍜", color: "#f2704a" },
  "日用": { icon: "🧺", color: "#3e9c8f" },
  "交通": { icon: "🚌", color: "#5b8bd6" },
  "教育": { icon: "📚", color: "#8e6fc8" },
  "健康": { icon: "💊", color: "#e06c9b" },
  "居住": { icon: "🏠", color: "#c08a4e" }
};
var FALLBACK_META = { icon: "💰", color: "#9aa0a6" };
var MEMBER_COLORS = ["#5b8bd6", "#3e9c8f", "#e8a33d", "#b06fd4", "#e06c9b"];

function categoryMeta(name) {
  return CATEGORY_META[name] || FALLBACK_META;
}
function memberColor(name) {
  var idx = SEED.members.indexOf(name);
  if (idx < 0) idx = 0;
  return MEMBER_COLORS[idx % MEMBER_COLORS.length];
}

function esc(s) {
  return String(s == null ? "" : s)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

function fenToStr(fen) {
  fen = Math.round(fen);
  var neg = fen < 0;
  if (neg) fen = -fen;
  var int = Math.floor(fen / 100);
  var dec = fen % 100;
  var intStr = String(int).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return (neg ? "-" : "") + intStr + "." + (dec < 10 ? "0" + dec : dec);
}

function fenToInputText(fen) {
  if (fen % 100 === 0) return String(fen / 100);
  if (fen % 10 === 0) return (fen / 100).toFixed(1);
  return (fen / 100).toFixed(2);
}

function parseAmountToFen(text) {
  var t = String(text == null ? "" : text).trim().replace(/[,，\s]/g, "");
  if (t === "") return { ok: false, error: "请输入金额" };
  if (!/^\d+(\.\d{1,2})?$/.test(t)) {
    return { ok: false, error: "金额格式不正确，请输入如 25.80（最多两位小数）" };
  }
  var parts = t.split(".");
  var fen = parseInt(parts[0], 10) * 100;
  if (parts[1]) fen += parseInt((parts[1] + "00").slice(0, 2), 10);
  if (fen <= 0) return { ok: false, error: "金额需要大于 0" };
  if (fen > 100000000) return { ok: false, error: "金额过大，单笔上限 ¥1,000,000" };
  return { ok: true, fen: fen };
}

function isValidDateStr(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(s || ""))) return false;
  var p = s.split("-");
  var y = +p[0], m = +p[1], d = +p[2];
  if (m < 1 || m > 12 || d < 1) return false;
  return d <= daysInMonth(y + "-" + p[1]);
}

function monthKeyOf(dateStr) { return String(dateStr).slice(0, 7); }

function daysInMonth(mk) {
  var p = String(mk).split("-");
  return new Date(+p[0], +p[1], 0).getDate();
}

function shiftMonth(mk, delta) {
  var p = String(mk).split("-");
  var d = new Date(+p[0], +p[1] - 1 + delta, 1);
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0");
}

function monthLabel(mk) {
  var p = String(mk).split("-");
  return p[0] + "年" + parseInt(p[1], 10) + "月";
}

function todayStr(now) {
  var d = now || new Date();
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}

var WEEKDAYS = ["日", "一", "二", "三", "四", "五", "六"];
function dayLabel(dateStr) {
  var p = String(dateStr).split("-");
  var d = new Date(+p[0], +p[1] - 1, +p[2]);
  return parseInt(p[1], 10) + "月" + parseInt(p[2], 10) + "日 周" + WEEKDAYS[d.getDay()];
}

function sumFen(list) {
  var s = 0;
  for (var i = 0; i < list.length; i++) s += list[i].amount_fen;
  return s;
}

function groupTotals(list, keyName) {
  var map = {};
  var order = [];
  list.forEach(function (e) {
    var k = e[keyName];
    if (!map[k]) { map[k] = { name: k, total: 0, count: 0 }; order.push(k); }
    map[k].total += e.amount_fen;
    map[k].count += 1;
  });
  return order.map(function (k) { return map[k]; })
    .sort(function (a, b) { return b.total - a.total; });
}

function computeMonthStats(expenses, mk, today) {
  var list = expenses.filter(function (e) { return monthKeyOf(e.date) === mk; });
  var total = sumFen(list);
  var byCategory = groupTotals(list, "category");
  var byMember = groupTotals(list, "member");
  var days;
  if (mk === monthKeyOf(today)) {
    days = parseInt(today.slice(8), 10);
  } else {
    days = daysInMonth(mk);
  }
  return {
    monthKey: mk,
    total: total,
    count: list.length,
    byCategory: byCategory,
    byMember: byMember,
    topCategory: byCategory.length ? byCategory[0] : null,
    dailyAvgFen: days > 0 ? Math.round(total / days) : 0
  };
}

function matchesSearch(e, q) {
  if (!q) return true;
  var s = q.toLowerCase();
  return String(e.note || "").toLowerCase().indexOf(s) >= 0
    || String(e.category || "").toLowerCase().indexOf(s) >= 0
    || String(e.member || "").toLowerCase().indexOf(s) >= 0;
}

function filterExpenses(expenses, mk, search, member) {
  var arr = expenses
    .map(function (e, i) { return { e: e, i: i }; })
    .filter(function (x) {
      return monthKeyOf(x.e.date) === mk
        && (!member || x.e.member === member)
        && matchesSearch(x.e, (search || "").trim());
    })
    .sort(function (a, b) {
      if (a.e.date !== b.e.date) return a.e.date < b.e.date ? 1 : -1;
      return b.i - a.i;
    })
    .map(function (x) { return x.e; });
  return arr;
}

function validateExpenseInput(input) {
  var errors = {};
  var amt = parseAmountToFen(input.amountText);
  if (!amt.ok) errors.amount = amt.error;
  if (!input.date) errors.date = "请选择日期";
  else if (!isValidDateStr(input.date)) errors.date = "日期不正确";
  if (!input.member) errors.member = "请选择成员";
  if (!input.category) errors.category = "请选择类别";
  var note = String(input.note == null ? "" : input.note).trim();
  if (note.length > 50) errors.note = "备注最多 50 个字";
  var ok = Object.keys(errors).length === 0;
  return {
    ok: ok,
    errors: errors,
    value: ok ? {
      date: input.date,
      member: input.member,
      category: input.category,
      amount_fen: amt.fen,
      note: note
    } : null
  };
}

var idCounter = 0;
function genId(now) {
  idCounter += 1;
  return "x" + (now || Date.now()).toString(36) + idCounter.toString(36);
}
