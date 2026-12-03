(() => {
'use strict';
const DATA = window.QUIZ_DATA;
const QS = DATA.questions;
const byId = new Map(QS.map(q => [q.id, q]));
const CH = DATA.chapters;
const KEY = 'xsd_practice_v1';
const DAY = 86400000;

/* ---------- 存储层（后续可整体替换为接口） ---------- */
const Store = {
  db: null,
  load() {
    try { this.db = JSON.parse(localStorage.getItem(KEY)) || null; } catch (e) { this.db = null; }
    if (!this.db) this.db = { version: 1, q: {}, srs: {}, log: [], days: {}, flags: {}, settings: { size: 20 } };
    this.db.q ||= {}; this.db.srs ||= {}; this.db.log ||= []; this.db.days ||= {}; this.db.flags ||= {};
    this.db.settings ||= {};
    this.db.settings.size ||= 20;
    this.db.settings.target ||= 30;
    this.db.settings.skin ||= (this.db.settings.theme === 'dark' ? 'ink' : 'classic');
    return this.db;
  },
  save() {
    try { localStorage.setItem(KEY, JSON.stringify(this.db)); } catch (e) { console.warn('save failed', e); }
  }
};
const DB = Store.load();

/* ---------- 工具 ---------- */
const $ = s => document.querySelector(s);
const $$ = s => Array.from(document.querySelectorAll(s));
const pad = n => String(n).padStart(2, '0');
const dayKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
const esc = s => String(s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const chName = no => (CH.find(c => c.no === no) || {name: '未分类'}).name;
const SHORT = {1:'导论',2:'第一章 进入新时代',3:'第二章 使命任务',4:'第三章 经济建设',5:'第四章 政治建设',6:'第五章 文化建设',7:'第六章 社会建设',8:'第七章 生态文明',9:'第八章 重要保障',10:'第九章 大国外交',11:'第十章 党的领导'};
const shortName = no => SHORT[no] || chName(no);
const shortCh = shortName;

function updateBadges() {
  const w = Object.keys(DB.q).filter(id => inWrong(+id)).length;
  const d = dueIds().length;
  const bw = $('#badge-wrong'); const bd = $('#badge-due');
  if (bw) bw.textContent = w;
  if (bd) bd.textContent = d;
}

const SKINS = [
  { id: 'classic', name: '硃红', desc: '米白 + 深红，默认', bg: '#f5f2ea', fg: '#8c1d18', dot: '#b9964f' },
  { id: 'ink',     name: '夜墨', desc: '深底暖字，夜里不刺眼', bg: '#151412', fg: '#d4574a', dot: '#d8b271' },
  { id: 'jade',    name: '竹青', desc: '清透绿，久看不累', bg: '#edf3ef', fg: '#2f6b4f', dot: '#a98a46' },
  { id: 'indigo',  name: '靛蓝', desc: '学术冷调，偏书卷气', bg: '#eef1f8', fg: '#2b4a8b', dot: '#8a76b5' },
  { id: 'clay',    name: '陶土', desc: '暖沙赭石，纸质手感', bg: '#f8f0e6', fg: '#a4552f', dot: '#b8873f' },
  { id: 'mono',    name: '松烟', desc: '灰白 + 墨黑，最克制', bg: '#f2f2f0', fg: '#232323', dot: '#8d8d86' }
];

function applySkin() {
  const id = DB.settings.skin || 'classic';
  document.documentElement.setAttribute('data-skin', id);
  const meta = document.querySelector('meta[name="theme-color"]');
  const sk = SKINS.find(x => x.id === id);
  if (meta && sk) meta.setAttribute('content', sk.bg);
  const b = $('#btn-theme');
  if (b) b.textContent = '◐';
}

function qState(id) { return DB.q[id] || (DB.q[id] = { seen: 0, right: 0, wrong: 0, streak: 0, last: 0 }); }
function srsOf(id) { return DB.srs[id] || (DB.srs[id] = { e: 2.5, i: 0, due: 0, r: 0, l: 0 }); }

function recordAnswer(q, ok) {
  const st = qState(q.id);
  st.seen++; st.last = Date.now();
  if (ok) { st.right++; st.streak++; } else { st.wrong++; st.streak = 0; }
  const s = srsOf(q.id);
  if (ok) {
    s.r++;
    s.i = s.i ? Math.round(s.i * s.e) : 1;
    s.due = Date.now() + s.i * DAY;
  } else {
    s.l++; s.i = 0; s.due = Date.now() + 600000; s.e = Math.max(1.3, +(s.e - 0.2).toFixed(2));
  }
  const dk = dayKey();
  const d = DB.days[dk] || (DB.days[dk] = { n: 0, ok: 0 });
  d.n++; if (ok) d.ok++;
  DB.log.push({ t: Date.now(), id: q.id, ok: ok ? 1 : 0 });
  updateBadges();
  if (DB.log.length > 3000) DB.log = DB.log.slice(-2000);
  Store.save();
}

/* ---------- 队列 ---------- */
const now = () => Date.now();
const isDue = id => (DB.srs[id]?.due || 0) <= now();
const inWrong = id => { const s = DB.q[id]; return s && s.wrong > 0 && s.streak < 2; };

function dueIds() { return Object.keys(DB.srs).filter(isDue).filter(id => byId.has(+id)).map(Number); }
function wrongIds() { return QS.filter(q => inWrong(q.id)).map(q => q.id); }

function chapterStats() {
  return CH.map(c => {
    const list = QS.filter(q => q.ch === c.no);
    const seen = list.filter(q => DB.q[q.id]?.seen);
    const right = seen.reduce((n, q) => n + (DB.q[q.id].right ? 1 : 0), 0);
    return { no: c.no, name: c.name, total: list.length, seen: seen.length,
             acc: seen.length ? Math.round(right / seen.length * 100) : null };
  });
}
function weakest() {
  const cs = chapterStats().filter(c => c.seen >= 3).sort((a, b) => a.acc - b.acc);
  return cs.length ? cs[0] : null;
}

function recommend(n = 20) {
  const out = [], seen = new Set();
  const push = id => { if (!seen.has(id) && byId.has(id)) { seen.add(id); out.push(id); } };
  dueIds().sort((a, b) => (DB.srs[a].due - DB.srs[b].due)).forEach(push);
  wrongIds().forEach(push);
  const weak = weakest();
  const pool = weak ? QS.filter(q => q.ch === weak.no) : QS;
  pool.filter(q => !DB.q[q.id]?.seen).forEach(q => push(q.id));
  QS.filter(q => !DB.q[q.id]?.seen).forEach(q => push(q.id));
  QS.forEach(q => push(q.id));
  return out.slice(0, n);
}

/* ---------- 视图 ---------- */
const views = ['home', 'start', 'practice', 'wrong', 'review', 'stats', 'settings'];
let current = 'home';

function go(view, opts = {}) {
  current = view;
  views.forEach(v => { const el = $('#view-' + v); if (el) el.hidden = (v !== view); });
  $$('.nav-item').forEach(a => a.classList.toggle('active', a.dataset.view === view));
  const label = { home: '总览', start: '开始练习', practice: '答题中', wrong: '错题本', review: '记忆曲线', stats: '学习统计', settings: '数据与设置' }[view] || '';
  $('#crumb-view').textContent = label;
  window.scrollTo(0, 0);
  updateBadges();
  if (view === 'home') renderHome();
  if (view === 'start') renderStart();
  if (view === 'wrong') renderWrong();
  if (view === 'review') renderReview();
  if (view === 'stats') renderStats();
  if (view === 'settings') renderSettings();
  if (opts.closeSide) $('#side').classList.remove('open');
}

/* ---------- 首页 ---------- */
function renderHome() {
  const done = Object.values(DB.q).filter(s => s.seen > 0).length;
  const right = Object.values(DB.q).reduce((n, s) => n + (s.right ? 1 : 0), 0);
  const acc = done ? Math.round(right / done * 100) : null;
  $('#s-due').textContent = dueIds().length;
  $('#s-done').textContent = done;
  $('#s-done-t').textContent = `共 ${QS.length} 题`;
  $('#s-acc').textContent = acc === null ? '—' : acc + '%';
  $('#s-acc-t').textContent = done ? `按题目首答计` : '尚无记录';
  $('#s-wrong').textContent = wrongIds().length;
  $('#top-streak').textContent = `连续 ${streak()} 天`;
  $('#badge-wrong').textContent = wrongIds().length;
  $('#badge-due').textContent = dueIds().length;

  // 今日目标环
  const goal = DB.settings.target || 30;
  const todayN = DB.days[dayKey()]?.n || 0;
  const pct = Math.min(1, todayN / goal);
  const ring = $('#ring-fg');
  if (ring) ring.setAttribute('stroke-dashoffset', String(Math.round(314 * (1 - pct))));
  $('#goal-num').textContent = todayN;
  $('#goal-total').textContent = '/ ' + goal + ' 题';
  $('#goal-tip').textContent = '每天 ' + goal + ' 题';
  $('#goal-hint').textContent = todayN >= goal ? '今天达标了' : (todayN === 0 ? '还没开始' : '还差 ' + (goal - todayN) + ' 题');

  // 未来 7 天复习量
  const buckets = new Array(7).fill(0);
  const t0 = new Date(); t0.setHours(0, 0, 0, 0);
  Object.values(DB.srs).forEach(x => {
    if (!x.due) return;
    const idx = Math.floor((x.due - t0.getTime()) / 86400000);
    if (idx <= 0) buckets[0]++;
    else if (idx < 7) buckets[idx]++;
  });
  const mx = Math.max(1, ...buckets);
  const names = ['今天', '明天', '', '', '', '', ''];
  const f = $('#forecast');
  if (f) f.innerHTML = buckets.map((n, i) => {
    const d = new Date(t0.getTime() + i * 86400000);
    const lb = i === 0 ? '今天' : i === 1 ? '明天' : (d.getMonth() + 1) + '/' + d.getDate();
    return '<div class="fcol"><div class="fnum">' + n + '</div>' +
      '<div class="fbar ' + (n ? (i === 0 ? 'today has' : 'has') : '') + '" style="height:' + Math.round(n / mx * 100) + '%"></div>' +
      '<div class="flb">' + lb + '</div></div>';
  }).join('');

  const all = chapterStats();
  const weak = all.filter(c => c.seen > 0).sort((a, b) => a.acc - b.acc).slice(0, 3);
  const rows = (weak.length ? weak : all.slice(0, 3)).map(c => {
    const pct = c.acc === null ? 0 : c.acc;
    const cls = c.acc === null ? '' : (pct < 60 ? 'low' : pct < 80 ? 'mid' : '');
    return `<div class="chrow">
      <div class="nm" title="${esc(c.name)}">${esc(shortName(c.no))}</div>
      <div class="track"><i class="${cls}" style="width:${c.seen ? Math.max(3, pct) : 0}%"></i></div>
      <div class="pct">${c.acc === null ? '未做' : pct + '%'}</div>
    </div>`;
  }).join('');
  $('#chlist').innerHTML = rows + (weak.length ? '' : '<p class="muted small" style="margin:6px 0 0">还没有作答记录，先去练一组吧。</p>');
  const ew = $('#entry-wrong-n'), er = $('#entry-review-n');
  if (ew) ew.textContent = wrongIds().length;
  if (er) er.textContent = dueIds().length;
}

function streak() {
  let n = 0; let d = new Date();
  while (true) {
    const k = dayKey(d);
    if (DB.days[k]?.n) { n++; d = new Date(d.getTime() - DAY); } else break;
    if (n > 365) break;
  }
  return n;
}

/* ---------- 开始练习页 ---------- */
function renderStart() {
  const due = dueIds().length, wr = wrongIds().length;
  const unseen = QS.filter(q => !DB.q[q.id]?.seen).length;
  const rg = $('#recgrid');
  if (rg) rg.innerHTML = [
    [due, '今日到期'], [wr, '错题在册'], [unseen, '还没做过'], [DB.settings.size, '本组题量']
  ].map(([v, k]) => `<div class="reccell"><b>${v}</b><span>${k}</span></div>`).join('');
  const rs = $('#rec-size'); if (rs) rs.textContent = DB.settings.size;

  const cg = $('#chgrid');
  if (cg) {
    cg.innerHTML = chapterStats().map(c => {
      const pct = c.acc === null ? 0 : c.acc;
      return `<button class="chitem" data-ch="${c.no}"><b>${esc(shortName(c.no))}</b>
        <span>${c.total} 题 · ${c.seen ? c.seen + ' 已做 · ' + pct + '%' : '未做'}</span>
        <div class="mini"><i style="width:${c.seen ? Math.max(3, pct) : 0}%"></i></div></button>`;
    }).join('');
    cg.querySelectorAll('.chitem').forEach(b => b.onclick = () => {
      const ch = +b.dataset.ch;
      startQuiz(QS.filter(q => q.ch === ch).map(q => q.id), shortName(ch));
    });
  }
  const cnt = { single: 0, multi: 0, judge: 0 };
  QS.forEach(q => cnt[q.type]++);
  ['single', 'multi', 'judge'].forEach(t => { const el = $('#cnt-' + t); if (el) el.textContent = cnt[t] + ' 题'; });
}

/* ---------- 练习 ---------- */
let S = null;

function startQuiz(ids, title) {
  if (!ids.length) { toast('没有可用的题目'); return; }
  S = { ids, i: 0, right: 0, done: 0, sel: new Set(), locked: false, results: {}, t0: Date.now(), title };
  go('practice');
  renderQ();
}

function renderQ() {
  const q = byId.get(S.ids[S.i]);
  if (!q) return finish();
  const rec = S.results[S.i];
  S.sel = new Set(rec ? rec.sel : []);
  S.locked = !!rec;
  $('#q-counter').textContent = `${S.i + 1} / ${S.ids.length}`;
  $('#q-bar').style.width = `${(S.i) / S.ids.length * 100}%`;
  $('#q-tag').textContent = { single: '单选题', multi: '多选题', judge: '判断题' }[q.type];
  $('#q-ch').textContent = q.chn.replace(/^第[一二三四五六七八九十]+章\s*/, '');
  $('#q-stem').textContent = q.q;
  $('#q-exp').hidden = true;
  $('#btn-next').hidden = false;
  $('#btn-prev').disabled = S.i === 0;
  $('#btn-next').textContent = (S.i + 1 >= S.ids.length) ? '完成本组 →' : (rec ? '下一题 →' : '跳过 →');
  $('#btn-submit').hidden = q.type !== 'multi' || !!rec;
  $('#q-hint').textContent = q.type === 'multi' ? '可多选，选好后点提交' : '选择后立即判定';

  const box = $('#q-opts');
  if (q.type === 'judge') {
    box.innerHTML = ['正确', '错误'].map(v =>
      `<button class="opt" data-k="${v}"><span class="k">${v === '正确' ? '✓' : '✗'}</span><span>${v}</span></button>`
    ).join('');
  } else {
    box.innerHTML = q.o.map(o => `<button class="opt" data-k="${o.k}"><span class="k">${o.k}</span><span>${esc(o.v)}</span></button>`).join('');
  }
  box.querySelectorAll('.opt').forEach(b => b.addEventListener('click', () => onPick(b, q)));
  if (rec) paintResult(q, rec.sel, rec.ok, false);
  updateTimer();
}

function onPick(btn, q) {
  if (S.locked) return;
  const k = btn.dataset.k;
  if (q.type === 'multi') {
    if (S.sel.has(k)) { S.sel.delete(k); btn.classList.remove('sel'); }
    else { S.sel.add(k); btn.classList.add('sel'); }
    return;
  }
  S.sel = new Set([k]);
  judge(q);
}

function judge(q) {
  if (S.locked || !S.sel.size) return;
  S.locked = true;
  const picked = [...S.sel].sort().join(',');
  const want = (q.type === 'judge' ? [q.a] : q.a.split('')).sort().join(',');
  const ok = picked === want;
  S.done++; if (ok) S.right++;
  recordAnswer(q, ok);

  const box = $('#q-opts');
  box.querySelectorAll('.opt').forEach(b => {
    const k = b.dataset.k;
    const isAns = q.a.includes(k);
    if (isAns) b.classList.add('ok');
    else if (S.sel.has(k)) b.classList.add('bad');
    else b.classList.add('dim');
    b.disabled = true;
  });

  S.results[S.i] = { sel: [...S.sel], ok };
  paintResult(q, [...S.sel], ok, true);
}

function paintResult(q, sel, ok, fresh) {
  const box = $('#q-opts');
  box.querySelectorAll('.opt').forEach(b => {
    const k = b.dataset.k;
    if (q.a.includes(k)) b.classList.add('ok');
    else if (sel.includes(k)) b.classList.add('bad');
    else b.classList.add('dim');
    b.disabled = true;
  });
  const exp = $('#q-exp');
  exp.hidden = false;
  $('#exp-ans').textContent = q.type === 'judge' ? q.a : q.a.split('').join('、');
  $('#exp-text').innerHTML = expHtml(q);
  $('#exp-ref').textContent = `${q.chn}　第 ${q.no} 题`;
  $('#btn-next').hidden = false;
  $('#btn-submit').hidden = true;
  $('#q-hint').textContent = ok ? '答对了' : '答错了，已加入错题本';
  $('#btn-next').textContent = (S.i + 1 >= S.ids.length) ? '完成本组 →' : '下一题 →';
  if (fresh) {
    $('#btn-next').focus();
    requestAnimationFrame(() => {
      const r = exp.getBoundingClientRect();
      if (r.bottom > window.innerHeight - 24) exp.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    });
  }
}

function expHtml(q) {
  const out = [];
  if (q.exp) out.push('<p class="expl-note">' + esc(q.exp) + '</p>');
  if (q.src) {
    out.push('<div class="expl-quote">“' + esc(q.src.t) + '”<i>教材第 ' + q.src.p + ' 页</i></div>');
  } else if (!q.exp) {
    out.push('<p class="expl-note">' + esc(autoExp(q)) + '<br><span class="muted small">（教材中未检索到对应原句，以上为考点归纳）</span></p>');
  }
  if (q.type !== 'judge') {
    const neg = /不属于|不包括|不是|不正确|说法错误|错误的是|除外|不符合/.test(q.q);
    const rows = q.o.map(o => {
      const ok = q.a.includes(o.k);
      const why = neg
        ? (ok ? '符合题意：本题为反向选择' : '表述本身成立，但不是本题答案')
        : (ok ? '教材表述，正确项' : '干扰项，与教材不符');
      return '<li class="' + (ok ? 'good' : 'bad') + '"><b>' + o.k + '</b>' + esc(o.v) +
        '<span class="why">' + why + '</span></li>';
    }).join('');
    out.push('<ul class="optexp">' + rows + '</ul>');
  } else {
    out.push('<ul class="optexp"><li class="' + (q.a === '正确' ? 'good' : 'bad') + '"><b>' + q.a + '</b>' +
      (q.a === '正确' ? '题干表述与教材一致' : '题干表述与教材结论相反，注意绝对化或主体颠倒') + '</li></ul>');
  }
  return out.join('');
}

function autoExp(q) {
  if (q.type === 'judge') return q.a === '正确' ? '该表述与教材一致。' : '该表述与教材不符，注意题干中的绝对化或颠倒表述。';
  const texts = q.o.filter(o => q.a.includes(o.k)).map(o => `${o.k}. ${o.v}`).join('；');
  const neg = /不属于|不包括|不是|不正确|说法错误|错误的是|除外|不符合/.test(q.q);
  if (neg) return `本题为反向选择，符合题意的是 ${q.a}：${texts}。其余三项表述本身成立，只是不满足“……不属于”的要求。`;
  if (q.type === 'single') return `正确项为 ${q.a}：${texts}。其余选项或偷换主体，或方向相反。`;
  return `正确项为 ${q.a}：${texts}。漏选、多选均不得分。`;
}

function nextQ() {
  if (!S) return;
  if (!S.results[S.i]) toast('未作答，已跳过');
  if (S.i + 1 >= S.ids.length) return finish();
  S.i++; renderQ();
}

function prevQ() {
  if (!S || S.i === 0) return;
  S.i--; renderQ();
}

function finish() {
  $('#q-bar').style.width = '100%';
  const total = S.ids.length, acc = Math.round(S.right / Math.max(1, S.done) * 100);
  const card = $('#qcard');
  card.innerHTML = `<div class="qhead"><span class="qtag">本组完成</span></div>
    <h2 class="qstem">${acc >= 80 ? '这组掌握得不错' : acc >= 60 ? '还有几处需要回看' : '这一组错得较多，建议重练'}</h2>
    <p class="muted">共 ${total} 题，答对 ${S.right} 题，正确率 ${acc}%。答错的题目已进入错题本，可在“记忆曲线”里安排复习。</p>
    <div class="qfoot"><button class="primary" id="btn-back-home">回到总览</button>
    <button class="ghost-btn" style="display:inline-block" id="btn-again">再来一组</button></div>`;
  $('#btn-back-home').onclick = () => go('home');
  $('#btn-again').onclick = () => startQuiz(recommend(DB.settings.size), '推荐练习');
}

let timerId = null;
function updateTimer() {
  clearInterval(timerId);
  timerId = setInterval(() => {
    if (!S) return;
    const s = Math.floor((Date.now() - S.t0) / 1000);
    $('#q-timer').textContent = `${pad(Math.floor(s / 60))}:${pad(s % 60)}`;
  }, 1000);
}

/* ---------- 错题本 ---------- */
let wf = { type: 'all', q: '' };

function wrongFiltered() {
  let ids = wrongIds();
  if (wf.type !== 'all') ids = ids.filter(id => byId.get(id).type === wf.type);
  if (wf.q.trim()) {
    const k = wf.q.trim();
    ids = ids.filter(id => byId.get(id).q.includes(k));
  }
  return ids;
}

function renderWrong() {
  const ids = wrongFiltered();
  const box = $('#wrong-list');
  if (!ids.length) {
    box.innerHTML = '<p class="muted">' + (wrongIds().length ? '没有符合筛选条件的错题。' : '还没有错题。做错的题会自动出现在这里。') + '</p>';
    return;
  }
  box.innerHTML = ids.slice(0, 200).map((id, i) => {
    const q = byId.get(id);
    return `<div class="witem"><span class="idx">${i + 1}</span>
      <span class="txt" title="${esc(q.q)}">${esc(q.q.slice(0, 42))}…</span>
      <span class="ans">${q.a}</span>
      <button class="go" data-id="${id}">重做</button></div>`;
  }).join('');
  box.querySelectorAll('.go').forEach(b => b.onclick = () => startQuiz([+b.dataset.id], '单题重做'));
}

/* ---------- 复习 ---------- */
function renderReview() {
  const due = dueIds();
  const learning = Object.values(DB.srs).filter(s => s.i === 0).length;
  const mastered = Object.values(DB.srs).filter(s => s.i >= 15).length;
  const total = Object.keys(DB.srs).length;
  $('#review-grid').innerHTML = [
    ['今日到期', due.length], ['在学', learning], ['已巩固', mastered], ['已进曲线', total]
  ].map(([k, v]) => `<div class="rg"><b>${v}</b><span>${k}</span></div>`).join('');
  const box = $('#due-list');
  box.innerHTML = due.slice(0, 60).map((id, i) => {
    const q = byId.get(id);
    return `<div class="witem"><span class="idx">${i + 1}</span>
      <span class="txt">${esc(q.q.slice(0, 42))}…</span>
      <span class="ans">${shortCh(q.ch)}</span></div>`;
  }).join('') || '<p class="muted">今天没有到期需要复习的题目。</p>';
}

/* ---------- 统计 ---------- */
function renderStats() {
  const done = Object.values(DB.q).filter(s => s.seen > 0).length;
  const right = Object.values(DB.q).reduce((n, s) => n + (s.right ? 1 : 0), 0);
  const today = DB.days[dayKey()]?.n || 0;
  $('#st-done').textContent = done;
  $('#st-acc').textContent = done ? Math.round(right / done * 100) + '%' : '—';
  $('#st-today').textContent = today;
  $('#st-streak').textContent = streak();

  const days = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(Date.now() - i * DAY);
    const k = dayKey(d);
    days.push({ label: `${d.getMonth() + 1}/${d.getDate()}`, n: DB.days[k]?.n || 0 });
  }
  const max = Math.max(1, ...days.map(d => d.n));
  $('#chart7').innerHTML = days.map(d =>
    `<div class="col"><div class="b ${d.n ? 'has' : ''}" style="height:${Math.round(d.n / max * 100)}%"></div><div class="lb">${d.label}</div><div class="lb">${d.n}</div></div>`
  ).join('');

  $('#st-chlist').innerHTML = chapterStats().map(c => {
    const pct = c.acc === null ? 0 : c.acc;
    return `<div class="chrow"><div class="nm" title="${esc(c.name)}">${esc(shortName(c.no))}</div>
      <div class="track"><i style="width:${c.seen ? Math.max(3, pct) : 0}%"></i></div>
      <div class="pct">${c.acc === null ? '—' : c.acc + '%'} · ${c.seen}/${c.total}</div></div>`;
  }).join('');
}

/* ---------- 设置 ---------- */
function renderSettings() {
  $('#store-info').textContent = `本机已记录：${Object.keys(DB.q).length} 题、${DB.log.length} 次作答，占用约 ${(JSON.stringify(DB).length / 1024).toFixed(1)} KB。`;
  const t = $('#set-target'); if (t) t.value = DB.settings.target || 30;
  const cur = SKINS.find(x => x.id === (DB.settings.skin || 'classic')) || SKINS[0];
  const skb = $('#skin-current');
  if (skb) skb.textContent = '当前：' + cur.name + '　（点击换肤）';
  const fn = Object.keys(DB.flags || {}).length;
  const fi = $('#flag-info');
  if (fi) fi.textContent = fn ? `已标记 ${fn} 道有疑问的题，导出记录时会一起带走。` : '遇到题干或答案有问题，练习页点“⚠ 题目有误”。';
}

/* ---------- 弹窗 ---------- */
function openSkinPick() {
  const body = $('#modal-body');
  $('#modal-title').textContent = '选择皮肤';
  const cur = DB.settings.skin || 'classic';
  body.innerHTML = '<div class="skins">' + SKINS.map(k =>
    '<button class="skin ' + (k.id === cur ? 'on' : '') + '" data-skin-id="' + k.id + '">' +
    '<span class="sw" style="background:' + k.bg + '"><i style="background:' + k.fg + '"></i></span>' +
    '<span><b>' + k.name + '</b><span>' + k.desc + '</span></span></button>'
  ).join('') + '</div>';
  $('#modal').hidden = false;
  body.querySelectorAll('.skin').forEach(b => b.onclick = () => {
    DB.settings.skin = b.dataset.skinId; Store.save(); applySkin();
    $('#modal').hidden = true;
  });
}

function openChapterPick() {
  const body = $('#modal-body');
  body.innerHTML = CH.map(c => {
    const n = QS.filter(q => q.ch === c.no).length;
    return `<button class="chpick" data-ch="${c.no}">${esc(shortName(c.no))}<span>${n} 题</span></button>`;
  }).join('');
  $('#modal-title').textContent = '选择章节';
  $('#modal').hidden = false;
  body.querySelectorAll('.chpick').forEach(b => b.onclick = () => {
    $('#modal').hidden = true;
    const ch = +b.dataset.ch;
    startQuiz(QS.filter(q => q.ch === ch).map(q => q.id), chName(ch));
  });
}

/* ---------- 事件 ---------- */
function bind() {
  $$('.nav-item').forEach(a => a.onclick = e => {
    e.preventDefault();
    go(a.dataset.view);
  });
  $('#btn-settings').onclick = () => go('settings');
  $('#btn-theme').onclick = openSkinPick;
  const skbtn = $('#btn-skin-page');
  if (skbtn) skbtn.onclick = openSkinPick;
  $$('#wrong-chips .chip').forEach(c => c.onclick = () => {
    $$('#wrong-chips .chip').forEach(x => x.classList.toggle('on', x === c));
    wf.type = c.dataset.f; renderWrong();
  });
  $('#wrong-search').oninput = e => { wf.q = e.target.value; renderWrong(); };
  $('#btn-flag').onclick = () => {
    if (!S) return;
    const q = byId.get(S.ids[S.i]);
    DB.flags[q.id] = Date.now(); Store.save();
    const b = $('#btn-flag'); b.classList.add('done'); b.textContent = '✓ 已记录';
    setTimeout(() => { b.classList.remove('done'); b.textContent = '⚠ 题目有误'; }, 1500);
  };
  $('#set-target').onchange = e => {
    const v = Math.max(5, Math.min(200, parseInt(e.target.value, 10) || 30));
    DB.settings.target = v; e.target.value = v; Store.save(); renderHome();
  };
  $('#btn-menu').onclick = () => $('#side').classList.toggle('open');
  $('#btn-continue').onclick = () => startQuiz(recommend(DB.settings.size), '智能推荐');
  $('#entry-start').onclick = () => go('start');
  $('#entry-wrong').onclick = () => go('wrong');
  $('#entry-review').onclick = () => go('review');
  $('#link-all-ch').onclick = () => { go('start'); switchTab('ch'); };
  $$('#start-seg button').forEach(b => b.onclick = () => switchTab(b.dataset.tab));
  $('#btn-rec-start').onclick = () => startQuiz(recommend(DB.settings.size), '智能推荐');
  $('#rec-size-btn').onclick = () => {
    const order = [10, 20, 30, 50];
    const i = order.indexOf(DB.settings.size);
    DB.settings.size = order[(i + 1) % order.length];
    Store.save(); renderStart();
  };
  $$('#view-start .tabpane[data-pane="rand"] .mode').forEach(b => b.onclick = () => {
    const n = +b.dataset.n;
    if (n === 0) return startQuiz(fullBank(), '全库练习');
    startQuiz(shuffle(QS.map(q => q.id)).slice(0, n), '随机 ' + n + ' 题');
  });
  $('#btn-all-bank').onclick = () => startQuiz(fullBank(), '全库练习');
  $$('#view-start .tabpane[data-pane="spec"] .mode').forEach(b => b.onclick = () => {
    const t = b.dataset.type;
    const name = { single: '单选', multi: '多选', judge: '判断' }[t];
    startQuiz(shuffle(QS.filter(q => q.type === t).map(q => q.id)).slice(0, 20), name + '专项');
  });
  const quitQuiz = () => { S = null; go('start'); toast('已退出，作答记录已保存'); };
  $('#btn-quit').onclick = quitQuiz;
  $('#btn-submit').onclick = () => { if (S && S.sel.size) judge(byId.get(S.ids[S.i])); };
  $('#btn-next').onclick = nextQ;
  $('#btn-prev').onclick = prevQ;
  $('#btn-redo-wrong').onclick = () => { const ids = wrongIds(); if (!ids.length) return toast('错题本是空的'); startQuiz(ids, '错题重练'); };
  $('#btn-review-now').onclick = () => { const ids = dueIds(); if (!ids.length) return toast('今天没有到期题目'); startQuiz(ids, '到期复习'); };
  $('#modal-x').onclick = () => $('#modal').hidden = true;
  $('#modal').onclick = e => { if (e.target.id === 'modal') $('#modal').hidden = true; };
  $('#btn-export').onclick = () => {
    const blob = new Blob([JSON.stringify(DB, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `新时代期末练习-记录-${dayKey()}.json`;
    a.click();
  };
  $('#file-import').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    try {
      const data = JSON.parse(await f.text());
      if (!data || typeof data !== 'object') throw new Error('格式不对');
      Object.assign(DB, data); Store.save(); go('home'); toast('导入成功');
    } catch (err) { toast('导入失败：' + err.message); }
  };
  let resetArmed = -1e12;
  $('#btn-reset').onclick = () => {
    const b = $('#btn-reset');
    if (Date.now() - resetArmed > 4000) {
      resetArmed = Date.now();
      b.textContent = '再点一次确认清空'; b.classList.add('armed');
      setTimeout(() => { b.textContent = '清空全部记录'; b.classList.remove('armed'); }, 4000);
      return;
    }
    localStorage.removeItem(KEY);
    location.reload();
  };
  document.addEventListener('keydown', e => {
    if (current === 'practice' && S && e.key === 'Escape') { quitQuiz(); return; }
    if (current !== 'practice' || !S) return;
    const q = byId.get(S.ids[S.i]);
    if (!q) return;
    if (/^[1-9]$/.test(e.key)) {
      const idx = +e.key - 1;
      const btns = $$('#q-opts .opt:not([disabled])');
      if (btns[idx]) btns[idx].click();
    }
    if (e.key === 'Enter') {
      if (!$('#btn-next').hidden) nextQ();
      else if (!$('#btn-submit').hidden) $('#btn-submit').click();
    }
  });
}

function fullBank() {
  return QS.slice().sort((a, b) => a.ch - b.ch || a.type.localeCompare(b.type) || a.no - b.no).map(q => q.id);
}

function switchTab(tab) {
  $$('#start-seg button').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
  $$('#view-start .tabpane').forEach(p => { p.hidden = p.dataset.pane !== tab; });
}

function toast(msg) {
  let t = document.getElementById('banner');
  if (!t) {
    t = document.createElement('div');
    t.id = 'banner'; t.className = 'banner';
    const host = document.querySelector('.view:not([hidden])') || document.querySelector('.main');
    host.insertBefore(t, host.firstChild);
  }
  t.textContent = msg;
  clearTimeout(t._h);
  t._h = setTimeout(() => t.remove(), 2500);
}

function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0;[a[i], a[j]] = [a[j], a[i]]; } return a; }

/* ---------- 启动 ---------- */
bind();
applySkin();
go('home');

// PWA：注册 Service Worker（file:// 下会静默失败，不影响使用）
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}

// 安装提示
let deferredPrompt = null;
window.addEventListener('beforeinstallprompt', e => {
  e.preventDefault(); deferredPrompt = e;
  const b = $('#btn-install'); if (b) b.hidden = false;
});
const ib = $('#btn-install');
if (ib) ib.onclick = async () => {
  if (!deferredPrompt) return;
  deferredPrompt.prompt();
  await deferredPrompt.userChoice;
  deferredPrompt = null; ib.hidden = true;
};
console.log('[新时代期末练习] 题库', QS.length, '题');
})();
