/* 本地账本仓库：只使用浏览器 localStorage，无账号、无网络 */
window.HZ = window.HZ || {};

HZ.store = (function () {
  const KEY = 'huazhang-jtb-v1';
  const CAT_PALETTE = ['#F0883E', '#3FA7DC', '#37B89A', '#8B7BE8', '#EC6A80', '#6E8BD0', '#D9A441', '#5FB86B', '#B5765B', '#7E8CA0'];
  const MEMBER_PALETTE = ['#2F7D62', '#C4634E', '#5B7DB1', '#8E6BA8', '#B08A3E', '#4F8A70'];
  let state = null;
  let storageOK = true;

  function nowStamp() {
    return new Date().toISOString();
  }

  function blank() {
    return { version: 1, members: [], categories: [], expenses: [], nextSeq: 1, createdAt: nowStamp(), updatedAt: nowStamp() };
  }

  function fromSeed() {
    const s = HZ.SEED;
    const st = blank();
    st.members = s.members.slice();
    st.categories = s.categories.slice();
    st.expenses = s.expenses.map(function (e) {
      return {
        id: e.id, date: e.date, member: e.member, category: e.category,
        amountFen: e.amountFen, note: e.note || '',
        createdAt: s.businessDate + 'T00:00:00.000Z',
        updatedAt: s.businessDate + 'T00:00:00.000Z',
        edits: 0
      };
    });
    st.nextSeq = st.expenses.length + 1;
    return st;
  }

  function sanitize(raw) {
    if (!raw || !Array.isArray(raw.expenses)) return null;
    const st = blank();
    st.members = Array.isArray(raw.members) ? raw.members.filter(uniqueStr) : [];
    st.categories = Array.isArray(raw.categories) ? raw.categories.filter(uniqueStr) : [];
    st.nextSeq = Number(raw.nextSeq) || 1;
    st.createdAt = raw.createdAt || nowStamp();
    st.expenses = raw.expenses
      .filter(function (e) { return e && HZ.date.isValid(e.date) && Number.isFinite(Number(e.amountFen)) && Number(e.amountFen) > 0 && e.member && e.category; })
      .map(function (e) {
        return {
          id: String(e.id), date: e.date, member: String(e.member), category: String(e.category),
          amountFen: Math.round(Number(e.amountFen)), note: String(e.note || ''),
          createdAt: e.createdAt || nowStamp(), updatedAt: e.updatedAt || e.createdAt || nowStamp(),
          edits: Number(e.edits) || 0
        };
      });
    st.nextSeq = Math.max(st.nextSeq, st.expenses.length + 1);
    if (!st.members.length) st.members = HZ.SEED.members.slice();
    if (!st.categories.length) st.categories = HZ.SEED.categories.slice();
    return st;
  }

  function uniqueStr(v, i, arr) {
    return typeof v === 'string' && v.trim() && arr.indexOf(v) === i;
  }

  function nextId() {
    let n = state.nextSeq || 1;
    let id;
    do {
      id = 'E' + String(n).padStart(3, '0');
      n++;
    } while (state.expenses.some(function (e) { return e.id === id; }));
    state.nextSeq = n;
    return id;
  }

  function save() {
    if (!state) return;
    state.updatedAt = nowStamp();
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
      storageOK = true;
    } catch (err) {
      storageOK = false;
    }
  }

  function ensureName(list, name) {
    if (list.indexOf(name) === -1) list.push(name);
  }

  const api = {
    get storageOK() { return storageOK; },

    init: function () {
      let parsed = null;
      try {
        const raw = localStorage.getItem(KEY);
        if (raw) parsed = sanitize(JSON.parse(raw));
      } catch (err) {
        storageOK = false;
      }
      state = parsed || fromSeed();
      if (!parsed) save();
      return state;
    },

    peek: function () { return state; },

    /** 所有账单，按日期倒序（新的一天在前），同一天按录入先后倒序 */
    all: function () {
      return state.expenses.slice().sort(function (a, b) {
        if (a.date !== b.date) return a.date < b.date ? 1 : -1;
        return a.id < b.id ? 1 : -1;
      });
    },

    get: function (id) {
      return state.expenses.find(function (e) { return e.id === id; }) || null;
    },

    members: function () { return state.members.slice(); },
    categories: function () { return state.categories.slice(); },

    /** 已用次数，用于管理面板提醒 */
    usage: function (kind, name) {
      const key = kind === 'member' ? 'member' : 'category';
      return state.expenses.filter(function (e) { return e[key] === name; }).length;
    },
    usageMap: function (kind) {
      const key = kind === 'member' ? 'member' : 'category';
      const m = Object.create(null);
      state.expenses.forEach(function (e) { m[e[key]] = (m[e[key]] || 0) + 1; });
      return m;
    },
    fenByKind: function (kind, name) {
      const key = kind === 'member' ? 'member' : 'category';
      return state.expenses.reduce(function (sum, e) { return e[key] === name ? sum + e.amountFen : sum; }, 0);
    },

    /** 某个分类下最近用过的备注，方便一键复用 */
    recentNotes: function (category, member) {
      const seen = [];
      api.all().forEach(function (e) {
        if (e.category !== category) return;
        if (member && e.member !== member) return;
        const n = (e.note || '').trim();
        if (n && seen.indexOf(n) === -1) seen.push(n);
      });
      return seen.slice(0, 4);
    },

    add: function (input) {
      const rec = {
        id: nextId(),
        date: input.date,
        member: input.member,
        category: input.category,
        amountFen: input.amountFen,
        note: String(input.note || '').trim().slice(0, 40),
        createdAt: nowStamp(),
        updatedAt: nowStamp(),
        edits: 0
      };
      state.expenses.push(rec);
      ensureName(state.members, rec.member);
      ensureName(state.categories, rec.category);
      save();
      return rec;
    },

    update: function (id, patch) {
      const rec = api.get(id);
      if (!rec) return null;
      ['member', 'category', 'note'].forEach(function (k) {
        if (patch[k] != null) rec[k] = String(patch[k]).trim().slice(0, k === 'note' ? 40 : 20);
      });
      if (patch.date != null) rec.date = patch.date;
      if (patch.amountFen != null) rec.amountFen = patch.amountFen;
      rec.updatedAt = nowStamp();
      rec.edits = (rec.edits || 0) + 1;
      ensureName(state.members, rec.member);
      ensureName(state.categories, rec.category);
      save();
      return rec;
    },

    remove: function (id) {
      const idx = state.expenses.findIndex(function (e) { return e.id === id; });
      if (idx === -1) return null;
      const rec = state.expenses.splice(idx, 1)[0];
      save();
      return { record: rec, index: idx };
    },

    /** 撤销删除 */
    reinstate: function (rec, index) {
      state.expenses.splice(Math.min(index, state.expenses.length), 0, rec);
      save();
    },

    addMember: function (name) { return addItem('members', name); },
    addCategory: function (name) { return addItem('categories', name); },

    renameMember: function (from, to) { return renameItem('member', state.members, from, to); },
    renameCategory: function (from, to) { return renameItem('category', state.categories, from, to); },

    removeMember: function (name) { return dropItem(state.members, name); },
    removeCategory: function (name) { return dropItem(state.categories, name); },

    resetToSample: function () {
      state = fromSeed();
      save();
      return state;
    },
    clearAll: function () {
      const keepMembers = state.members.slice(), keepCats = state.categories.slice(), keepSeq = state.nextSeq;
      state = blank();
      state.members = keepMembers;
      state.categories = keepCats;
      state.nextSeq = keepSeq;
      save();
      return state;
    },

    categoryColor: function (name) {
      const i = state.categories.indexOf(name);
      return CAT_PALETTE[(i < 0 ? hash(name) : i) % CAT_PALETTE.length];
    },
    categoryIcon: function (name) {
      const i = HZ.SEED.categories.indexOf(name);
      return (HZ.ICONS && HZ.ICONS[i]) || 'i-tag';
    },
    memberColor: function (name) {
      const i = state.members.indexOf(name);
      return MEMBER_PALETTE[(i < 0 ? hash(name) : i) % MEMBER_PALETTE.length];
    }
  };

  function hash(str) {
    let h = 0;
    const s = String(str || '');
    for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
    return h;
  }

  function validName(list, name) {
    const n = String(name || '').trim();
    if (!n) return { ok: false, reason: '名称不能为空' };
    if (n.length > 6) return { ok: false, reason: '名称最多 6 个字' };
    if (list.indexOf(n) !== -1) return { ok: false, reason: '已经存在“' + n + '”' };
    if (list.length >= 10) return { ok: false, reason: '最多保留 10 个，先删几个再添加' }
    return { ok: true, name: n };
  }

  function addItem(listKey, name) {
    const list = state[listKey];
    const v = validName(list, name);
    if (!v.ok) return v;
    list.push(v.name);
    save();
    return { ok: true, name: v.name };
  }

  function renameItem(field, list, from, to) {
    const target = String(to || '').trim();
    if (!target) return { ok: false, reason: '名称不能为空' };
    if (target.length > 6) return { ok: false, reason: '名称最多 6 个字' };
    if (target !== from && list.indexOf(target) !== -1) return { ok: false, reason: '已经存在“' + target + '”' };
    const i = list.indexOf(from);
    if (i === -1) return { ok: false, reason: '没找到这一项' };
    list[i] = target;
    const key = field;
    state.expenses.forEach(function (e) { if (e[key] === from) { e[key] = target; e.updatedAt = nowStamp(); } });
    save();
    return { ok: true, name: target };
  }

  function dropItem(list, name) {
    const i = list.indexOf(name);
    if (i === -1) return { ok: false, reason: '没找到这一项' };
    list.splice(i, 1);
    save();
    return { ok: true };
  }

  return api;
})();
