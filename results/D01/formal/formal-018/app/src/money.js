/* 金额与日期工具：金额一律以“分”为单位做整数运算，避免浮点误差 */
window.HZ = window.HZ || {};

HZ.money = {
  MAX_FEN: 1000000000, // 单笔上限 1000 万元

  /** 分 -> "1,234.56" */
  format(fen) {
    const n = Math.round(Number(fen) || 0);
    const sign = n < 0 ? '-' : '';
    const abs = Math.abs(n);
    const yuan = Math.floor(abs / 100);
    const cents = String(abs % 100).padStart(2, '0');
    return sign + String(yuan).replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '.' + cents;
  },

  /** 分 -> "¥1,234.56" */
  yuan(fen) {
    return '¥' + this.format(fen);
  },

  /** 分 -> 省略角的短金额，用于坐标轴："1.2万" / "325" */
  short(fen) {
    const abs = Math.abs(fen);
    if (abs >= 1000000) return (fen / 1000000).toFixed(abs >= 10000000 ? 0 : 1) + '万';
    return String(Math.round(fen / 100));
  },

  /** "32.5" -> 3250；非法返回 {ok:false, reason} */
  parse(raw) {
    const s = String(raw == null ? '' : raw).trim().replace(/[,\s￥¥]/g, '');
    if (!s) return { ok: false, reason: '请先填写金额' };
    if (!/^[\d.]+$/.test(s)) return { ok: false, reason: '金额只能是数字' };
    if ((s.match(/\./g) || []).length > 1) return { ok: false, reason: '金额只能有一个小数点' };
    const parts = s.split('.');
    if (parts[1] && parts[1].length > 2) return { ok: false, reason: '金额最多两位小数' };
    if (parts[0].length > 9) return { ok: false, reason: '金额太大了，请检查' };
    const fen = parseInt(parts[0] || '0', 10) * 100 + parseInt((parts[1] || '').padEnd(2, '0'), 10);
    if (!Number.isFinite(fen)) return { ok: false, reason: '金额格式不正确' };
    if (fen <= 0) return { ok: false, reason: '金额要大于 0' };
    if (fen > this.MAX_FEN) return { ok: false, reason: '单笔金额不能超过 1000 万元' };
    return { ok: true, fen: fen };
  },

  /** 部分 -> 百分比（保留 1 位小数） */
  pct(part, total) {
    if (!total) return 0;
    return Math.round((part / total) * 1000) / 10;
  }
};

HZ.date = {
  WEEK: ['周日', '周一', '周二', '周三', '周四', '周五', '周六'],

  fromISO(iso) {
    const p = String(iso || '').split('-').map(Number);
    if (p.length !== 3 || !p[0] || !p[1] || !p[2]) return null;
    const d = new Date(p[0], p[1] - 1, p[2]);
    if (d.getFullYear() !== p[0] || d.getMonth() !== p[1] - 1 || d.getDate() !== p[2]) return null;
    return d;
  },

  toISO(d) {
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return d.getFullYear() + '-' + m + '-' + day;
  },

  today() {
    return this.toISO(new Date());
  },

  isValid(iso) {
    return !!this.fromISO(iso);
  },

  monthKey(iso) {
    return String(iso || '').slice(0, 7);
  },

  monthLabel(key) {
    const p = String(key || '').split('-');
    if (p.length !== 2) return '';
    return Number(p[0]) + '年' + Number(p[1]) + '月';
  },

  /** '2026-11' + 1 -> '2026-12' */
  shiftMonth(key, delta) {
    const p = key.split('-');
    const d = new Date(Number(p[0]), Number(p[1]) - 1 + delta, 1);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
  },

  /** 月份内第几天 */
  dayOfMonth(iso) {
    return Number(String(iso).slice(8, 10));
  },

  /** 11月26日 周四 */
  dayLabel(iso) {
    const d = this.fromISO(iso);
    if (!d) return iso;
    return (d.getMonth() + 1) + '月' + d.getDate() + '日 ' + this.WEEK[d.getDay()];
  },

  dayShort(iso) {
    const d = this.fromISO(iso);
    return d ? d.getDate() + '日' : iso;
  },

  isWeekend(iso) {
    const d = this.fromISO(iso);
    return !!d && (d.getDay() === 0 || d.getDay() === 6);
  },

  /** 相对今天的一句话描述 */
  relative(iso) {
    const d = this.fromISO(iso);
    if (!d) return '';
    const t = this.fromISO(this.today());
    const diff = Math.round((t - d) / 86400000);
    if (diff === 0) return '今天';
    if (diff === 1) return '昨天';
    if (diff === -1) return '明天';
    if (diff > 1 && diff < 30) return diff + '天前';
    if (diff < -1 && diff > -30) return Math.abs(diff) + '天后';
    return '';
  }
};
