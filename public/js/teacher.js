// 함께 읽어요 — 선생님용 화면 (기록을 "보기만" 합니다)
// 다른 사람이 쓴 글자(별명·책 제목·메모)는 모두 esc() 를 거쳐 화면에 넣습니다.

const $ = (id) => document.getElementById(id);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const p2 = (n) => String(n).padStart(2, '0');
const dstr = (d) => d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate());
const today = () => dstr(new Date());
const daysAgo = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return dstr(d); };
const num = (v) => Math.max(0, parseInt(v, 10) || 0);
const isDay = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));
function fmtDay(s) { if (!isDay(s)) return '아직 없음'; const a = s.split('-').map(Number); return a[1] + '월 ' + a[2] + '일'; }
function fmtMin(m) { if (m < 60) return m + '분'; const h = Math.floor(m / 60), mm = m % 60; return mm ? h + '시간 ' + mm + '분' : h + '시간'; }
function stageName(seeds) { let n = TREE_STAGES[0].name; TREE_STAGES.forEach((t) => { if (seeds >= t.min) n = t.name; }); return n; }
function toast(msg) { const t = $('toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), 2400); }
function show(id) { $$('.t-view').forEach((v) => v.classList.remove('active')); $(id).classList.add('active'); window.scrollTo(0, 0); }
async function sha(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
}
const codeHash = (code) => sha('hamkke-teacher|' + code);

let Api = null;
let first = false;       // 선생님 번호를 처음 정하는 중인가
let users = [];          // 이용자 요약
let sortBy = 'recent';

// ══════ 들어가기 ══════
function gate(mode, msg) {
  // mode: 'wait' 기다림 · 'enter' 번호 넣기 · 'first' 번호 처음 정하기 · 'stop' 쓸 수 없음
  first = mode === 'first';
  $('gate-card').style.display = (mode === 'enter' || mode === 'first') ? 'block' : 'none';
  $('gate-again').style.display = first ? 'block' : 'none';
  $('gate-label').textContent = first ? '선생님 번호 정하기 (8글자 이상)' : '선생님 번호';
  $('t-enter').textContent = first ? '이 번호로 정하기' : '들어가기';
  $('gate-note').style.display = first ? 'block' : 'none';
  $('gate-note').textContent = '처음 한 번만 정해요. 글자와 숫자를 섞어 8글자 이상으로, 다른 곳에서 쓰지 않는 번호로 해 주세요. 이 번호를 아는 사람은 모든 기록을 볼 수 있어요.';
  $('gate-sub').textContent = msg || (first ? '선생님 번호를 정해 주세요' : mode === 'enter' ? '선생님 번호를 눌러 주세요' : '연결하고 있어요…');
  $('t-code').value = ''; $('t-code2').value = '';
  show('t-gate');
}

async function start() {
  const cfg = window.FIREBASE_CONFIG;
  if (!cfg || !cfg.apiKey) { gate('stop', '파이어베이스 연결 정보(config.js)가 없어요.'); return; }
  gate('wait');
  try {
    const m = await import(new URL('teacher-api.js?v=' + (window.APP_V || ''), import.meta.url).href);
    // 내 컴퓨터 미리보기(localhost)에서는 실제 기록 저장소에 연결하지 않습니다. 꼭 보려면 주소 끝에 ?sync
    if (!m.fake && /^(localhost|127\.0\.0\.1)$/.test(location.hostname) && !/[?&]sync\b/.test(location.search)) {
      gate('stop', '미리보기에서는 실제 기록에 연결하지 않아요. (주소 끝에 ?sync 를 붙이면 연결)'); return;
    }
    Api = await m.create(cfg);
    if (await Api.isTeacher()) { await loadList(); return; }
    const r = await Api.ready();
    if (r === 'norules') { gate('stop', '새 보안 규칙을 아직 게시하지 않았어요. 파이어베이스 콘솔 → Firestore → 규칙에 firestore.rules 내용을 붙여 넣고 게시해 주세요.'); return; }
    gate(r === 'yes' ? 'enter' : 'first');
  } catch (e) {
    gate('stop', '연결하지 못했어요. 인터넷을 확인하고 다시 열어 주세요.');
  }
}

$('t-enter').addEventListener('click', async () => {
  const code = $('t-code').value;
  if (!Api) return;
  try {
    if (first) {
      if (code.length < 8) { toast('8글자 이상으로 정해 주세요'); return; }
      if (code !== $('t-code2').value) { toast('두 칸의 번호가 달라요'); return; }
      const h = await codeHash(code);
      await Api.setSecret(h);
      if (await Api.enter(h)) { toast('선생님 번호를 정했어요'); await loadList(); }
      else gate('enter', '번호를 정했어요. 다시 눌러 들어가 주세요.');
      return;
    }
    if (!code) { toast('선생님 번호를 눌러 주세요'); return; }
    if (await Api.enter(await codeHash(code))) await loadList();
    else { toast('번호가 달라요'); $('t-code').value = ''; }
  } catch (e) {
    // 번호를 정하는 사이 다른 기기가 먼저 정했을 수도 있으니 처음부터 다시 확인
    toast('잘 안 됐어요. 다시 해 볼게요'); start();
  }
});
$('t-code').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !first) $('t-enter').click(); });

// ══════ 목록 ══════
async function loadList() {
  show('t-list');
  $('t-count').textContent = '불러오고 있어요…';
  $('t-rows').innerHTML = '';
  try {
    const all = await Api.listUsers();
    // 기록을 새 휴대폰으로 옮겨 간 예전 것(movedTo)과 별명 없는 것은 빼기
    users = all.filter((u) => u && u.nickname && !u.movedTo).map((u) => ({
      uid: u.uid, nickname: String(u.nickname), seeds: num(u.seeds),
      lastDate: isDay(u.lastDate) ? u.lastDate : '', streak: num(u.streak),
      readMin: num(u.readMin), nanumMin: num(u.nanumMin), count: num(u.count),
    }));
    renderList();
  } catch (e) {
    $('t-count').textContent = '불러오지 못했어요. 새로 고침을 눌러 주세요.';
  }
}
// 연속일은 어제나 오늘 읽었을 때만 이어지는 중
const liveStreak = (u) => (u.lastDate && u.lastDate >= daysAgo(1) ? u.streak : 0);

function renderList() {
  const t = today(), week = daysAgo(6);
  const sumMin = users.reduce((a, u) => a + u.readMin + u.nanumMin, 0);
  $('t-stats').innerHTML = [
    ['전체', users.length + '명'],
    ['오늘 읽은 분', users.filter((u) => u.lastDate === t).length + '명'],
    ['최근 7일에 읽은 분', users.filter((u) => u.lastDate >= week).length + '명'],
    ['모두 함께 읽은 시간', fmtMin(sumMin)],
  ].map((x) => '<div class="stat"><div class="num">' + esc(x[1]) + '</div><div class="lbl">' + esc(x[0]) + '</div></div>').join('');

  const q = $('t-search').value.trim().toLowerCase();
  const list = users.filter((u) => !q || u.nickname.toLowerCase().includes(q));
  const cmp = {
    recent: (a, b) => (b.lastDate > a.lastDate ? 1 : b.lastDate < a.lastDate ? -1 : b.seeds - a.seeds),
    seeds: (a, b) => b.seeds - a.seeds,
    time: (a, b) => (b.readMin + b.nanumMin) - (a.readMin + a.nanumMin),
    name: (a, b) => a.nickname.localeCompare(b.nickname, 'ko'),
  }[sortBy];
  list.sort(cmp);
  $('t-count').textContent = q ? '찾은 분 ' + list.length + '명' : (users.length ? '이름을 누르면 읽은 기록이 보여요' : '아직 들어온 분이 없어요');
  $('t-rows').innerHTML = list.map((u) =>
    '<button class="t-row" data-uid="' + esc(u.uid) + '">' +
    '<span class="nm">' + esc(u.nickname) + '</span>' +
    '<span>🌱 ' + u.seeds + ' <span class="dim">' + esc(stageName(u.seeds)) + '</span></span>' +
    '<span class="c3">' + (u.lastDate === t ? '<span class="today">오늘</span>' : '<span class="dim">' + esc(fmtDay(u.lastDate)) + '</span>') +
      (liveStreak(u) > 0 ? ' 🔥' + liveStreak(u) + '일' : '') + '</span>' +
    '<span class="c4 dim">📖 ' + esc(fmtMin(u.readMin)) + ' · 💬 ' + esc(fmtMin(u.nanumMin)) + ' · ' + u.count + '번</span>' +
    '<span class="go">›</span></button>').join('');
}
$('t-search').addEventListener('input', renderList);
$$('#t-sort .chip').forEach((c) => c.addEventListener('click', () => {
  $$('#t-sort .chip').forEach((x) => x.classList.remove('on'));
  c.classList.add('on'); sortBy = c.dataset.sort; renderList();
}));
$('t-refresh').addEventListener('click', loadList);
$('t-leave').addEventListener('click', async () => {
  if (!confirm('이 기기에서 선생님 화면을 닫을까요? 다시 들어오려면 선생님 번호가 필요해요.')) return;
  try { await Api.leave(); } catch (e) {}
  users = []; gate('enter');
});
$('t-rows').addEventListener('click', (e) => {
  const row = e.target.closest('.t-row'); if (!row) return;
  const u = users.find((x) => x.uid === row.dataset.uid);
  if (u) openOne(u);
});

// 표 계산 프로그램에서 열 때 글자가 수식으로 읽히지 않게
function cell(v) {
  let s = String(v == null ? '' : v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return '"' + s.replace(/"/g, '""') + '"';
}
$('t-csv').addEventListener('click', () => {
  if (!users.length) { toast('받을 기록이 없어요'); return; }
  const rows = [['별명', '씨앗', '나무', '마지막 읽은 날', '연속일', '책읽기(분)', '독서 나눔(분)', '횟수']]
    .concat(users.slice().sort((a, b) => a.nickname.localeCompare(b.nickname, 'ko')).map((u) =>
      [u.nickname, u.seeds, stageName(u.seeds), u.lastDate, liveStreak(u), u.readMin, u.nanumMin, u.count]));
  const csv = '﻿' + rows.map((r) => r.map(cell).join(',')).join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  a.download = '함께읽어요_' + today() + '.csv';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
});

// ══════ 한 사람 ══════
async function openOne(u) {
  $('one-name').textContent = u.nickname;
  $('one-head').innerHTML = '<div class="one-grid">' + [
    ['씨앗', '🌱 ' + u.seeds], ['나무', stageName(u.seeds)], ['마지막 읽은 날', fmtDay(u.lastDate)],
    ['연속일', '🔥 ' + liveStreak(u) + '일'], ['📖 책읽기', fmtMin(u.readMin)], ['💬 독서 나눔', fmtMin(u.nanumMin)],
  ].map((x) => '<div class="stat"><div class="num">' + esc(x[1]) + '</div><div class="lbl">' + esc(x[0]) + '</div></div>').join('') + '</div>';
  $('one-body').innerHTML = '<div class="empty">불러오고 있어요…</div>';
  show('t-one');
  try {
    const list = (await Api.listSessions(u.uid)).filter((r) => r && isDay(r.date));
    list.sort((a, b) => (b.date > a.date ? 1 : b.date < a.date ? -1 : (Number(b.ts) || 0) - (Number(a.ts) || 0)));
    if (!list.length) { $('one-body').innerHTML = '<div class="empty">아직 읽은 기록이 없어요</div>'; return; }
    $('one-body').innerHTML = list.map((r) => {
      const stars = Math.min(5, num(r.rating));
      return '<div class="s-line"><div class="d">' + esc(fmtDay(r.date)) + ' · ' + (r.mode === 'timer' ? '📖 책읽기' : '💬 독서 나눔') + ' ' + num(r.minutes) + '분' +
        (num(r.cardsUsed) > 0 ? ' · 카드 ' + num(r.cardsUsed) + '장' : '') + '</div>' +
        ((r.book || stars || r.reaction) ? '<div class="b">' + (r.book ? '「' + esc(r.book) + '」 ' : '') + esc(r.reaction || '') + (stars ? ' ' + '⭐'.repeat(stars) : '') + '</div>' : '') +
        (r.memo ? '<div class="m">✏️ ' + esc(r.memo) + '</div>' : '') + '</div>';
    }).join('');
  } catch (e) {
    $('one-body').innerHTML = '<div class="empty">불러오지 못했어요</div>';
  }
}
$('t-back').addEventListener('click', () => show('t-list'));

start();
