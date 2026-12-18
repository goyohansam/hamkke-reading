'use strict';
/* ══════════════════════════════════════════════
   함께 읽어요 v2.1 — 앱 동작
   · 기록은 먼저 이 휴대폰(localStorage)에 저장하고,
     Firebase 설정(config.js)이 있으면 서버에도 보냅니다.
   · 서버가 느리거나 끊겨도 앱은 기다리지 않습니다.
   ══════════════════════════════════════════════ */
(function () {
  const SAVE_KEY = 'hamkke_v1';     // 저장 상태
  const LIVE_KEY = 'hamkke_live';   // 읽는 중인 타이머 (앱이 닫혀도 이어 하기)
  const LONG_GAP = 30 * 60 * 1000;  // 이보다 오래 닫혀 있었으면 마지막으로 본 때까지만 셈

  let S = null;            // 저장 상태
  let session = null;      // 진행 중 세션
  let lastResult = null;   // 방금 끝낸 세션의 씨앗 결과
  let tickInt = null;
  let curView = '';

  // ══════ 저장 ══════
  function defaultState() {
    return {
      nickname: '', soundOn: true, fontBig: false, lastMinutes: 10,
      seeds: 0, streak: 0, freeze: 1, lastDate: '',
      capDate: '', capBase: 0,     // 하루 기본 씨앗 한도 추적
      sessions: [],                // {id,date,mode,minutes,book,cardsUsed,rating,reaction,memo,completed,seeds,ts}
      ledger: [],                  // {date,event,delta,balance}
      cardUses: {},                // {카드번호: 활용(1분 이상) 횟수}
      favs: [],                    // ♥ 내 카드(카드 번호)
      // 기록 되찾기: 별명+숫자 4자리를 알아볼 수 없게 바꾼 글자(열쇠)만 둡니다. 숫자 자체는 저장하지 않아요.
      recKey: '', recNick: '', recState: '',   // recState: '' 없음 · 'wait' 서버에 등록 기다림 · 'ok' · 'taken' 다른 사람이 씀
      recOld: '',                  // 숫자를 바꿨을 때 지울 예전 열쇠
      recAsked: false,             // "숫자를 정할까요?"를 한 번 물어봤는지
      takeover: null,              // 되찾아 온 기록을 이 휴대폰 것으로 돌리는 일이 남았으면 {from}
      hello: false,                // 서버에 내 요약을 한 번이라도 보냈는지
      pending: [],                 // 아직 서버에 못 보낸 기록 번호
    };
  }
  function load() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (raw) {
        const p = JSON.parse(raw);
        S = Object.assign(defaultState(), p);
        if (p.lastMinutes == null && p.goalMinutes) S.lastMinutes = p.goalMinutes;  // 예전 버전 기록 이어받기
        S.sessions.forEach((r, i) => { if (!r.id) r.id = 'old' + i; });
      }
    } catch (e) { /* 사생활 보호 모드 등 — 메모리로만 진행 */ }
    if (!S) S = defaultState();
  }
  function persist() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(S)); } catch (e) {} }
  function saveLive() { try { localStorage.setItem(LIVE_KEY, JSON.stringify(session)); } catch (e) {} }
  function clearLive() { try { localStorage.removeItem(LIVE_KEY); } catch (e) {} }

  // ══════ 도구 ══════
  const $ = (id) => document.getElementById(id);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const sum = (a) => a.reduce((x, y) => x + y.delta, 0);
  const p2 = (n) => String(n).padStart(2, '0');
  function dstr(d) { return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()); }
  function todayStr() { return dstr(new Date()); }
  function parseDay(s) { const a = s.split('-').map(Number); return new Date(a[0], a[1] - 1, a[2]); }
  function addDays(s, n) { const d = parseDay(s); d.setDate(d.getDate() + n); return dstr(d); }
  function fmtDay(s) { const d = parseDay(s); return (d.getMonth() + 1) + '월 ' + d.getDate() + '일'; }
  function fmtMMSS(sec) { return Math.floor(sec / 60) + ':' + p2(sec % 60); }
  function fmtMinutes(m) { if (m < 60) return m + '분'; const h = Math.floor(m / 60), mm = m % 60; return mm ? h + '시간 ' + mm + '분' : h + '시간'; }
  function newId() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
  function dayHash(s) { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return h; }
  function stageIdx(seeds) { let i = 0; TREE_STAGES.forEach((t, k) => { if (seeds >= t.min) i = k; }); return i; }
  function cardById(id) { return CARDS.find((c) => c.id === id) || null; }

  function toast(msg) {
    const t = $('toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), 2200);
  }
  // 물어보는 창: btns = [{label, cls, fn}]
  function ask(title, body, btns) {
    $('modal-title').textContent = title;
    $('modal-body').textContent = body || '';
    $('modal-body').style.display = body ? 'block' : 'none';
    const box = $('modal-btns'); box.innerHTML = '';
    btns.forEach((b) => {
      const el = document.createElement('button');
      el.className = 'btn ' + (b.cls || '');
      el.textContent = b.label;
      el.addEventListener('click', () => { if (!b.keep) $('modal').classList.remove('show'); if (b.fn) b.fn(); });
      box.appendChild(el);
    });
    $('modal-pin').style.display = 'none';
    $('modal').classList.add('show');
  }
  // 숫자 4자리를 받는 창
  function askPin(title, body, cb) {
    ask(title, body, [
      { label: '정했어요', keep: true, fn: () => {
        const pin = $('modal-pin').value;
        if (!/^\d{4}$/.test(pin)) { toast('숫자 4개를 눌러 주세요'); return; }
        $('modal').classList.remove('show'); cb(pin);
      } },
      { label: '나중에 할게요', cls: 'text' },
    ]);
    $('modal-pin').value = ''; $('modal-pin').style.display = 'block';
  }
  $$('.pin').forEach((el) => el.addEventListener('input', () => { el.value = el.value.replace(/\D/g, '').slice(0, 4); }));

  // ── 종소리: 시작 버튼을 누를 때 미리 준비해 두어야 아이폰에서도 울려요 ──
  let actx = null;
  function primeAudio() {
    try {
      if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)();
      if (actx.state === 'suspended') actx.resume();
    } catch (e) {}
  }
  function bell() {
    if (!S.soundOn || !actx) return;
    try {
      if (actx.state === 'suspended') actx.resume();
      [523.25, 659.25, 783.99].forEach((fq, i) => {
        const o = actx.createOscillator(), g = actx.createGain();
        o.type = 'sine'; o.frequency.value = fq;
        o.connect(g); g.connect(actx.destination);
        const t0 = actx.currentTime + i * 0.22;
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(0.2, t0 + 0.03);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.3);
        o.start(t0); o.stop(t0 + 1.4);
      });
    } catch (e) {}
  }
  // ── 타이머 도는 동안 화면이 꺼지지 않게 (되는 휴대폰에서만) ──
  let wakeLock = null;
  async function keepAwake(on) {
    try {
      if (on) {
        if ('wakeLock' in navigator && !wakeLock) {
          wakeLock = await navigator.wakeLock.request('screen');
          wakeLock.addEventListener('release', () => { wakeLock = null; });
        }
      } else if (wakeLock) { const w = wakeLock; wakeLock = null; await w.release(); }
    } catch (e) { wakeLock = null; }
  }

  // ══════ 화면 전환 ══════
  const FLOW_VIEWS = ['view-onboard', 'view-restore', 'view-setup', 'view-draw', 'view-timer', 'view-record', 'view-reward'];
  function show(id) {
    $$('.view').forEach((v) => v.classList.remove('active'));
    $(id).classList.add('active');
    curView = id;
    $('nav').classList.toggle('hidden', FLOW_VIEWS.includes(id));
    const navId = id === 'view-path' ? 'view-home' : id;
    $$('nav button').forEach((b) => b.classList.toggle('on', b.dataset.view === navId));
    window.scrollTo(0, 0);
  }
  function goHome() { session = null; lastResult = null; renderHome(); show('view-home'); homeNudge(); }

  // ══════ 연속일 ══════
  // 홈을 열 때마다 날짜를 확인해서, 끊겼으면 0으로 보여 줍니다.
  function streakInfo() {
    const t = todayStr();
    if (!S.lastDate) return { n: 0, state: 'new' };
    if (S.lastDate === t) return { n: S.streak, state: 'done' };
    if (S.lastDate === addDays(t, -1)) return { n: S.streak, state: 'todo' };
    if (S.lastDate === addDays(t, -2) && S.freeze > 0) return { n: S.streak, state: 'shield' };
    return { n: 0, state: 'back' };
  }

  // ══════ 홈 ══════
  function renderHome() {
    const today = todayStr();
    const si = streakInfo();
    $('home-greet').textContent = S.nickname + '님의 나무';
    $('home-streak').textContent = '🔥 ' + si.n + '일' + (S.freeze > 0 ? ' 🛡' : '');

    // 이번 주 도장 (월~일)
    const doneDays = {};
    S.sessions.forEach((r) => { if (r.minutes >= 1) doneDays[r.date] = true; });
    const dow = (new Date().getDay() + 6) % 7;      // 월=0
    const monday = addDays(today, -dow);
    $('week').innerHTML = ['월', '화', '수', '목', '금', '토', '일'].map((w, i) => {
      const d = addDays(monday, i);
      const cls = (doneDays[d] ? ' done' : '') + (d === today ? ' today' : '') + (d > today ? ' future' : '');
      const mark = doneDays[d] ? '🌱' : (d < today ? '·' : '');
      return '<div class="day' + cls + '"><div class="w">' + w + '</div><div class="dot">' + mark + '</div></div>';
    }).join('');

    // 나무
    const idx = stageIdx(S.seeds);
    const st = TREE_STAGES[idx], next = TREE_STAGES[idx + 1];
    $('tree-art').innerHTML = treeSVG(idx, { happy: si.state === 'done' });
    const msgs = BUBBLES[si.state] || BUBBLES.todo;
    $('tree-bubble').textContent = msgs[dayHash(today) % msgs.length];
    $('tree-name').innerHTML = esc(st.name) + ' · <b>' + S.seeds + ' 🌱</b>';
    if (next) {
      $('tree-fill').style.width = Math.min(100, Math.round((S.seeds - st.min) / (next.min - st.min) * 100)) + '%';
      $('tree-next').textContent = next.name + '까지 ' + (next.min - S.seeds) + ' 🌱';
    } else {
      $('tree-fill').style.width = '100%';
      $('tree-next').textContent = '가장 큰 나무예요! 🎉';
    }

    // 오늘의 질문 (날마다 한 장)
    $('today-q-text').textContent = todayCard().q;

    // 시간 합계 (mode 없는 옛 기록은 독서 나눔으로 봄)
    $('stat-read').textContent = fmtMinutes(S.sessions.filter((x) => x.mode === 'timer').reduce((a, b) => a + b.minutes, 0));
    $('stat-nanum').textContent = fmtMinutes(S.sessions.filter((x) => x.mode !== 'timer').reduce((a, b) => a + b.minutes, 0));
  }
  function todayCard() { return CARDS[dayHash(todayStr()) % CARDS.length]; }

  // ── 나무가 자라는 길 ──
  function renderPath() {
    const now = stageIdx(S.seeds);
    $('path-grid').innerHTML = TREE_STAGES.map((t, i) =>
      '<div class="path-item ' + (i === now ? 'now' : i < now ? 'done' : 'todo') + '">' + treeSVG(i) +
      '<div class="n">' + esc(t.name) + '</div><div class="m">' + t.min + ' 🌱</div></div>'
    ).join('');
  }
  $('tree-card').addEventListener('click', () => { renderPath(); show('view-path'); });
  $('btn-path-back').addEventListener('click', goHome);

  // ══════ 첫 화면 ══════
  $('ob-start').addEventListener('click', async () => {
    const nick = $('ob-nick').value.trim(), pin = $('ob-pin').value;
    if (!nick) { toast('별명을 지어 주세요 😊'); return; }
    if (!/^\d{4}$/.test(pin)) { toast('숫자 4개를 눌러 주세요'); $('ob-pin').focus(); return; }
    S.nickname = nick; S.recAsked = true;
    try { S.recKey = await makeKey(nick, pin); S.recNick = nick; S.recState = 'wait'; } catch (e) { /* 아주 오래된 휴대폰: 되찾기 없이 진행 */ }
    $('ob-pin').value = '';
    persist(); goHome();
    toast('환영해요, ' + nick + '님! 🌱');
    flush(true); registerKey();
  });

  // ══════ 기록 되찾기 (별명 + 숫자 4자리) ══════
  // 별명과 숫자를 섞어 알아볼 수 없는 글자(열쇠)로 바꿉니다. 서버에는 이 열쇠만 갑니다.
  async function makeKey(nick, pin) {
    const text = 'hamkke|' + String(nick).trim().normalize('NFC') + '|' + pin;
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  // 숫자 정하기(설정·안내 창에서)
  async function setPin(pin) {
    let key = '';
    try { key = await makeKey(S.nickname, pin); } catch (e) { toast('이 휴대폰에서는 숫자를 정할 수 없어요'); return; }
    if (S.recState === 'ok' && S.recKey && S.recKey !== key) S.recOld = S.recKey;
    S.recKey = key; S.recNick = S.nickname; S.recState = 'wait'; S.recAsked = true;
    persist();
    if (curView === 'view-settings') renderSettings();
    if (Sync) registerKey(true); else toast('숫자를 정했어요 🔒');
  }
  let registering = false;
  function registerKey(loud) {
    if (!Sync || registering || !S.recKey || S.recState !== 'wait' || S.takeover) return;
    registering = true;
    const key = S.recKey;
    Sync.setKey(key, S.recOld).then((res) => {
      registering = false;
      if (S.recKey !== key || S.recState !== 'wait') { registerKey(loud); return; }   // 그사이 다시 바꿨으면 새 것으로
      if (res === 'ok') { S.recState = 'ok'; S.recOld = ''; persist(); if (loud) toast('숫자를 정했어요 🔒'); }
      else if (res === 'taken') { S.recState = 'taken'; persist(); homeNudge(); }
      else if (loud) toast('숫자를 너무 여러 번 바꿨어요');
      if (curView === 'view-settings') renderSettings();
    }).catch(() => { registering = false; });
  }
  // 홈에서 한 번씩 알려 주기: 같은 별명+숫자가 이미 있을 때 / 아직 숫자를 안 정했을 때(한 번만)
  function homeNudge() {
    if (!S.nickname || $('modal').classList.contains('show')) return;
    if (curView !== 'view-home' && curView !== 'view-settings') return;   // 읽는 중에는 방해하지 않기
    if (S.recState === 'taken') {
      ask('같은 별명과 숫자가 이미 있어요', '전에 쓰던 내 기록이라면 되찾을 수 있어요.', [
        { label: '전에 쓰던 기록 되찾기', fn: () => doRestore(S.recKey, S.recNick) },
        { label: '다른 숫자로 정하기', cls: 'soft', fn: () => askPin('숫자 4자리', '다른 숫자로 정해 주세요.', setPin) },
      ]);
    } else if (!S.recKey && !S.recAsked) {
      S.recAsked = true; persist();
      askPin('🔒 내 나무 지키기', '숫자 4자리를 정하면 휴대폰을 바꿔도 나무를 되찾을 수 있어요. 은행·휴대폰 비밀번호는 쓰지 마세요.', setPin);
    }
  }

  $('ob-restore').addEventListener('click', () => { $('rs-nick').value = $('ob-nick').value.trim(); $('rs-pin').value = ''; show('view-restore'); });
  $('rs-back').addEventListener('click', () => show('view-onboard'));
  let restoring = false, rsFails = 0, rsLockUntil = 0;
  $('rs-go').addEventListener('click', async () => {
    const nick = $('rs-nick').value.trim(), pin = $('rs-pin').value;
    if (!nick) { toast('별명을 눌러 주세요'); return; }
    if (!/^\d{4}$/.test(pin)) { toast('숫자 4개를 눌러 주세요'); return; }
    if (Date.now() < rsLockUntil) { toast('조금 뒤에 다시 해 주세요'); return; }
    let key = '';
    try { key = await makeKey(nick, pin); } catch (e) { toast('이 휴대폰에서는 되찾을 수 없어요'); return; }
    doRestore(key, nick);
  });
  function doRestore(key, nick) {
    if (!Sync) { toast('지금은 연결이 안 돼요. 조금 뒤에 다시 해 주세요'); return; }
    if (restoring) return;
    restoring = true; toast('찾고 있어요…');
    Sync.restore(key).then((r) => {
      restoring = false;
      if (r.state === 'limit') { ask('너무 여러 번 해 봤어요', '이 휴대폰에서는 더 찾을 수 없어요. 새로 시작해 주세요.', [{ label: '알겠어요' }]); return; }
      if (r.state !== 'ok') {
        rsFails++;
        if (rsFails >= 5) { rsFails = 0; rsLockUntil = Date.now() + 60000; ask('찾지 못했어요', '1분 뒤에 다시 해 주세요.', [{ label: '알겠어요' }]); }
        else ask('찾지 못했어요', '별명과 숫자를 다시 확인해 주세요.', [{ label: '다시 해 볼게요' }]);
        return;
      }
      applyRestore(r, key, nick);
    }).catch(() => { restoring = false; toast('지금은 연결이 안 돼요. 조금 뒤에 다시 해 주세요'); });
  }
  // 서버에서 온 기록 한 건을 앱이 쓰는 모양으로 다듬기
  function cleanRec(x) {
    return {
      id: String(x.id), date: String(x.date || ''), mode: x.mode === 'timer' ? 'timer' : 'nanum',
      minutes: Math.max(0, parseInt(x.minutes, 10) || 0), book: String(x.book || '').slice(0, 80),
      cardsUsed: parseInt(x.cardsUsed, 10) || 0, rating: Math.min(5, Math.max(0, parseInt(x.rating, 10) || 0)),
      reaction: String(x.reaction || '').slice(0, 8), memo: String(x.memo || '').slice(0, 200),
      completed: !!x.completed, seeds: Math.max(0, parseInt(x.seeds, 10) || 0), ts: Number(x.ts) || 0,
    };
  }
  // 되찾은 기록을 이 휴대폰 기록에 합칩니다(이미 있는 기록은 두 번 넣지 않음).
  function applyRestore(r, key, nick) {
    const u = r.user || {};
    const have = {}; S.sessions.forEach((x) => { have[x.id] = true; });
    const add = (r.sessions || []).filter((x) => x && x.id != null && !have[String(x.id)]).map(cleanRec)
      .filter((x) => /^\d{4}-\d{2}-\d{2}$/.test(x.date));
    const byDay = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
    S.sessions = S.sessions.concat(add).sort((a, b) => byDay(a, b) || (a.ts || 0) - (b.ts || 0));
    // 통장: 되찾은 기록은 한 번에 한 줄로 다시 적습니다.
    add.forEach((x) => {
      if (x.seeds > 0) S.ledger.push({ date: x.date, event: (x.mode === 'timer' ? '📖 책읽기 ' : '💬 독서 나눔 ') + x.minutes + '분', delta: x.seeds, balance: 0 });
    });
    S.ledger = S.ledger.map((l, i) => ({ l: l, i: i })).sort((a, b) => byDay(a.l, b.l) || a.i - b.i).map((x) => x.l);
    let bal = 0; S.ledger.forEach((l) => { bal += l.delta; l.balance = bal; });
    S.seeds = bal;
    // 카드
    const cu = u.cardUses || {};
    Object.keys(cu).forEach((id) => { const n = parseInt(cu[id], 10) || 0; if (n > 0 && cardById(Number(id))) S.cardUses[id] = (S.cardUses[id] || 0) + n; });
    (Array.isArray(u.favs) ? u.favs : []).forEach((id) => { id = Number(id); if (cardById(id) && !S.favs.includes(id)) S.favs.push(id); });
    // 연속일: 더 최근에 읽은 쪽을 따릅니다.
    if (String(u.lastDate || '') > (S.lastDate || '')) {
      S.lastDate = String(u.lastDate); S.streak = parseInt(u.streak, 10) || 0;
      S.freeze = u.freeze == null ? 1 : (parseInt(u.freeze, 10) > 0 ? 1 : 0);
    }
    // 오늘 한도
    const t = todayStr();
    if (S.capDate !== t) { S.capDate = t; S.capBase = 0; }
    S.capBase = Math.min(DAILY_CAP, S.capBase + add.filter((x) => x.date === t).reduce((a, b) => a + b.seeds, 0));
    if (!S.nickname) S.nickname = nick;
    S.recKey = key; S.recNick = nick; S.recAsked = true; S.recOld = '';
    if (r.self) { S.recState = 'ok'; S.takeover = null; }
    else { S.recState = 'wait'; S.takeover = { from: r.from }; add.forEach((x) => queueSync(x.id)); }
    persist(); goHome(); flush(true);
    ask('내 나무를 되찾았어요! 🌳', '씨앗 ' + S.seeds + '개와 통장이 돌아왔어요.', [{ label: '좋아요' }]);
  }

  // ══════ 세션: 시간·책 고르기 ══════
  // mode 'nanum' = 질문 카드와 함께 독서 나눔 / 'timer' = 타이머만(책읽기)
  function beginSession(mode, presetCard) {
    session = {
      id: newId(), mode: mode, target: S.lastMinutes * 60, book: '',
      cur: presetCard || null, preset: !!presetCard, seen: [], dwell: {}, cardStart: 0,
      startedAt: 0, pausedAcc: 0, pauseAt: 0, userPaused: false, done: false, completed: false,
      day: '', lastSeen: 0,
    };
    const isTimer = mode === 'timer';
    $$('.time-chip').forEach((c) => c.classList.toggle('on', parseInt(c.dataset.min, 10) === S.lastMinutes));
    $('setup-book').value = '';
    $('setup-title').textContent = isTimer ? '오늘은 몇 분 읽을까요?' : '오늘은 몇 분 함께 나눌까요?';
    $('setup-book-label').textContent = isTimer ? '오늘 읽을 책' : '오늘 나눌 책';
    $('btn-to-draw').textContent = isTimer ? '타이머 시작 ▶' : '질문 카드 뽑으러 가기 💬';
    // 최근 읽은 책 3권을 버튼으로
    const recent = [];
    for (let i = S.sessions.length - 1; i >= 0 && recent.length < 3; i--) {
      const b = S.sessions[i].book;
      if (b && !recent.includes(b)) recent.push(b);
    }
    $('setup-recent').innerHTML = recent.map((b) => '<button class="chip" data-book="' + esc(b) + '">📖 ' + esc(b) + '</button>').join('');
    $$('#setup-recent .chip').forEach((c) => c.addEventListener('click', () => {
      const on = !c.classList.contains('on');
      $$('#setup-recent .chip').forEach((x) => x.classList.remove('on'));
      c.classList.toggle('on', on);
      $('setup-book').value = on ? c.dataset.book : '';
    }));
    show('view-setup');
  }
  $('btn-nanum').addEventListener('click', () => beginSession('nanum'));
  $('btn-read').addEventListener('click', () => beginSession('timer'));
  $('today-q').addEventListener('click', () => beginSession('nanum', todayCard().id));
  $$('.time-chip').forEach((c) => c.addEventListener('click', () => {
    $$('.time-chip').forEach((x) => x.classList.remove('on'));
    c.classList.add('on');
  }));
  $('btn-setup-back').addEventListener('click', goHome);
  $('btn-to-draw').addEventListener('click', () => {
    const on = document.querySelector('.time-chip.on');
    const min = on ? parseInt(on.dataset.min, 10) : S.lastMinutes;
    session.target = min * 60;
    S.lastMinutes = min; persist();            // 지난번에 고른 시간 기억
    session.book = $('setup-book').value.trim();
    if (session.mode === 'timer') { startTimer(); return; }
    drawPhase = 'all';
    $$('#draw-phases .chip').forEach((x) => x.classList.toggle('on', x.dataset.phase === 'all'));
    if (session.cur) renderCard($('draw-card'), cardById(session.cur)); else drawCard();
    show('view-draw');
  });
  $('btn-draw-back').addEventListener('click', () => show('view-setup'));

  // ── 카드 뽑기 ──
  let drawPhase = 'all';
  function cardPool(phase) { return phase === 'all' ? CARDS : CARDS.filter((c) => c.phase === phase); }
  function pickCard() {
    const pool = cardPool(drawPhase);
    let c = pool.filter((x) => !session.seen.includes(x.id) && x.id !== session.cur);
    if (!c.length) c = pool.filter((x) => x.id !== session.cur);
    if (!c.length) c = pool;
    const fresh = c.filter((x) => !S.cardUses[x.id]);   // 아직 안 써 본 카드 먼저
    if (fresh.length) c = fresh;
    return c[Math.floor(Math.random() * c.length)].id;
  }
  function renderCard(el, c) {
    el.innerHTML = '<span class="phase-tag">' + PHASE_NAME[c.phase] + '</span>' +
      '<div class="q">' + esc(c.q) + '</div><div class="tip">💡 ' + esc(c.tip) + '</div>';
    el.classList.remove('slide'); void el.offsetWidth; el.classList.add('slide');
  }
  function drawCard() { session.cur = pickCard(); renderCard($('draw-card'), cardById(session.cur)); }
  $$('#draw-phases .chip').forEach((c) => c.addEventListener('click', () => {
    $$('#draw-phases .chip').forEach((x) => x.classList.remove('on'));
    c.classList.add('on'); drawPhase = c.dataset.phase; drawCard();
  }));
  $('draw-card').addEventListener('click', drawCard);
  $('btn-use-card').addEventListener('click', startTimer);

  // ══════ 타이머 ══════
  // 실제 시계로 계산합니다: 지금 − 시작한 때 − 쉰 시간. 화면이 꺼졌다 켜져도 시간이 맞아요.
  function rawElapsed(now) {
    const s = session;
    return (now - s.startedAt - s.pausedAcc - (s.pauseAt ? now - s.pauseAt : 0)) / 1000;
  }
  function elapsedSec() {
    if (!session || !session.startedAt) return 0;
    return Math.max(0, Math.min(session.target, Math.floor(rawElapsed(Date.now()))));
  }
  function startTimer() {
    primeAudio();
    const now = Date.now();
    Object.assign(session, {
      startedAt: now, pausedAcc: 0, pauseAt: 0, userPaused: false, done: false, completed: false,
      day: todayStr(), cardStart: 0, lastSeen: now,
    });
    if (session.cur && !session.seen.includes(session.cur)) session.seen.push(session.cur);
    saveLive();
    enterTimer();
  }
  function enterTimer() {
    clearInterval(tickInt);
    tickInt = setInterval(tick, 500);
    keepAwake(true);
    try { history.pushState({ hamkke: 'timer' }, ''); } catch (e) {}
    renderTimer(true);
    show('view-timer');
    tick();
  }
  function settleDone(now) {
    // 고른 시간이 다 됐으면 바로 그 순간에 시계를 멈춰 둡니다(더 쌓이지 않게).
    if (!session.pauseAt && rawElapsed(now) >= session.target) {
      session.pauseAt = session.startedAt + session.pausedAcc + session.target * 1000;
      session.userPaused = false; session.done = true; session.completed = true;
      return true;
    }
    return false;
  }
  const running = () => !!(session && session.startedAt && !session.ended);
  function tick() {
    if (!running()) return;
    const now = Date.now();
    if (settleDone(now)) {
      saveLive(); bell();
      if (navigator.vibrate) try { navigator.vibrate([200, 100, 200]); } catch (e) {}
      renderTimer();
    }
    if (now - session.lastSeen > 5000) { session.lastSeen = now; saveLive(); }
    renderClock();
  }
  function renderClock() {
    const el = elapsedSec(), left = session.target - el;
    $('timer-time').textContent = fmtMMSS(Math.max(0, left));
    const pct = Math.round(el / session.target * 100);
    $('water').style.height = pct + '%';
    $('timer-emoji').textContent = pct < 34 ? '🌱' : pct < 67 ? '🌿' : pct < 100 ? '🌳' : '🌸';
  }
  function renderTimer(slide) {
    const nanum = session.mode === 'nanum';
    const base = nanum ? '독서 나눔 시간' : '책읽기 시간';
    $('timer-wrap').classList.toggle('nanum', nanum);
    $('timer-wrap').classList.toggle('paused', !!session.userPaused);
    $('timer-title').textContent = session.done ? '시간이 다 됐어요! 🎉' : session.userPaused ? '잠깐 쉬는 중 ☕' : base;
    $('timer-book').textContent = session.book ? '📕 ' + session.book : '';
    $('btn-pause').style.display = session.done ? 'none' : 'block';
    $('btn-pause').textContent = session.userPaused ? '▶ 다시 읽기' : '⏸ 잠깐 쉬기';
    $('btn-extend').textContent = session.done ? '➕ 1분 더 읽기' : '➕ 1분 더';
    $('btn-early').className = session.done ? 'btn' : 'btn soft';
    $('btn-early').textContent = session.done ? '마무리하기 ✏️' : '오늘은 여기까지';
    const c = nanum ? cardById(session.cur) : null;
    $('timer-q').textContent = c ? c.q : '';
    $('timer-tip').textContent = c ? '💡 ' + c.tip : '';
    if (c) {
      const i = session.seen.indexOf(session.cur);
      $('btn-prev-card').disabled = i <= 0;
      $('card-pos').textContent = (i + 1) + ' / ' + session.seen.length;
      $('timer-heart').classList.toggle('on', S.favs.includes(c.id));
    }
    if (slide && c) {
      const el = $('timer-card');
      el.classList.remove('slide', 'slide-back'); void el.offsetWidth; el.classList.add(slide === 'back' ? 'slide-back' : 'slide');
    }
    renderClock();
  }
  // 지금 보던 카드를 본 시간을 더해 둡니다. 한 카드를 1분 이상 보면 "활용"으로 인정.
  function commitDwell() {
    if (session.mode !== 'nanum' || !session.cur) return;
    const el = elapsedSec();
    session.dwell[session.cur] = (session.dwell[session.cur] || 0) + Math.max(0, el - session.cardStart);
    session.cardStart = el;
  }
  $('btn-pause').addEventListener('click', () => {
    if (session.done) return;
    primeAudio();
    const now = Date.now();
    if (session.userPaused) { session.pausedAcc += now - session.pauseAt; session.pauseAt = 0; session.userPaused = false; }
    else { session.pauseAt = now; session.userPaused = true; }
    saveLive(); renderTimer();
  });
  $('btn-extend').addEventListener('click', () => {
    primeAudio();
    session.target += 60;
    if (session.done) {            // 끝난 뒤 더 읽기: 멈춰 있던 동안은 세지 않고 이어서
      session.pausedAcc += Date.now() - session.pauseAt;
      session.pauseAt = 0; session.done = false;
    }
    saveLive(); renderTimer();
    toast('1분 더 함께해요 ⏱');
  });
  // 카드 넘기기: 앞 카드로 돌아가거나, 다음 카드(끝에서는 새 카드 뽑기)
  function gotoCard(id, dir) {
    commitDwell();
    session.cur = id;
    if (!session.seen.includes(id)) session.seen.push(id);
    saveLive(); renderTimer(dir);
  }
  function nextCard() {
    if (!running() || session.mode !== 'nanum') return;
    const i = session.seen.indexOf(session.cur);
    gotoCard(i >= 0 && i < session.seen.length - 1 ? session.seen[i + 1] : pickCard(), 'next');
  }
  function prevCard() {
    if (!running() || session.mode !== 'nanum') return;
    const i = session.seen.indexOf(session.cur);
    if (i > 0) gotoCard(session.seen[i - 1], 'back');
  }
  $('btn-more-card').addEventListener('click', nextCard);
  $('btn-prev-card').addEventListener('click', prevCard);
  // 카드를 손가락으로 옆으로 밀어도 넘어가요
  (function () {
    let x0 = null, y0 = 0;
    const el = $('timer-card');
    el.addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
    el.addEventListener('touchend', (e) => {
      if (x0 == null) return;
      const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0;
      x0 = null;
      if (Math.abs(dx) < 50 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
      if (dx < 0) nextCard(); else prevCard();
    }, { passive: true });
  })();
  $('timer-heart').addEventListener('click', () => {
    if (!session || !session.cur) return;
    toggleFav(session.cur);
    $('timer-heart').classList.toggle('on', S.favs.includes(session.cur));
  });
  $('btn-early').addEventListener('click', endTimer);

  // 화면을 다시 켰을 때: 시간을 다시 맞추고, 화면 꺼짐 막기를 다시 요청
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') { if (running()) { session.lastSeen = Date.now(); saveLive(); } return; }
    if (curView === 'view-timer' && running()) { keepAwake(true); tick(); }
  });
  // 타이머 중에 뒤로 가기를 누르면 한 번 물어봄. 다른 화면에서는 홈으로.
  window.addEventListener('popstate', () => {
    if (curView === 'view-timer' && running()) {
      try { history.pushState({ hamkke: 'timer' }, ''); } catch (e) {}
      ask('그만할까요?', '', [
        { label: '계속 읽기' },
        { label: '오늘은 여기까지', cls: 'soft', fn: endTimer },
      ]);
    } else if (curView === 'view-restore') {
      show('view-onboard');
    } else if (curView && curView !== 'view-home' && curView !== 'view-onboard' && curView !== 'view-record' && curView !== 'view-reward') {
      goHome();
    }
  });

  // 앱을 다시 열었을 때 읽던 것이 남아 있으면 이어 하기
  function checkLive() {
    let live = null;
    try { live = JSON.parse(localStorage.getItem(LIVE_KEY) || 'null'); } catch (e) {}
    if (!live || !live.startedAt || live.ended || !S.nickname) { clearLive(); return; }
    session = live;
    const now = Date.now();
    if (!session.pauseAt && now - session.lastSeen > LONG_GAP) { session.pauseAt = session.lastSeen; session.userPaused = true; }
    settleDone(now);
    const m = Math.floor(elapsedSec() / 60);
    ask('아까 읽던 것이 있어요', (session.book ? '「' + session.book + '」 · ' : '') + (m >= 1 ? m + '분 읽었어요' : '막 시작했어요'), [
      { label: '이어서 읽기', fn: () => {
        primeAudio();
        if (session.userPaused && !session.done) { session.pausedAcc += Date.now() - session.pauseAt; session.pauseAt = 0; session.userPaused = false; }
        saveLive(); enterTimer();
      } },
      { label: '여기까지로 마치기', cls: 'soft', fn: endTimer },
    ]);
  }

  // ══════ 씨앗 계산 ══════
  // 하루 한도(기본 씨앗 50)까지만 줍니다. 연속 보너스는 한도 밖.
  function grant(day, items) {
    if (S.capDate !== day) { S.capDate = day; S.capBase = 0; }
    const out = []; let capped = false;
    items.forEach((it) => {
      const g = Math.min(it.delta, Math.max(0, DAILY_CAP - S.capBase));
      if (g < it.delta) capped = true;
      if (g > 0) { out.push({ label: it.label, delta: g }); S.capBase += g; }
    });
    return { out: out, capped: capped };
  }
  function addLedger(day, earns) {
    earns.forEach((e) => { if (e.delta > 0) S.ledger.push({ date: day, event: e.label, delta: e.delta, balance: 0 }); });
    let bal = 0; S.ledger.forEach((l) => { bal += l.delta; l.balance = bal; });
  }

  // ① 타이머를 마치는 순간: 읽은 시간 씨앗을 바로 통장에 넣습니다(기록 화면에서 닫아도 남게).
  function endTimer() {
    if (!running()) return;          // 두 번 눌러도 한 번만
    clearInterval(tickInt); tickInt = null;
    keepAwake(false);
    commitDwell();
    const m = Math.floor(elapsedSec() / 60);
    const day = session.day || todayStr();
    const earns = [], notes = [];
    const prevIdx = stageIdx(S.seeds);

    // 연속일: 1분 이상 읽은 날만 셉니다.
    let first = false;
    if (m >= 1 && S.lastDate !== day) {
      first = true;
      if (S.lastDate === addDays(day, -1)) S.streak++;
      else if (S.lastDate === addDays(day, -2) && S.freeze > 0) { S.freeze--; S.streak++; notes.push('🛡 지킴이가 연속일을 지켜 줬어요!'); }
      else S.streak = 1;
      S.lastDate = day;
      if (S.streak % 7 === 0) S.freeze = 1;   // 7일마다 지킴이 다시 채움
    }
    const g = grant(day, m >= 1 ? [{ label: (session.mode === 'timer' ? '📖 책읽기 ' : '💬 독서 나눔 ') + m + '분', delta: m }] : []);
    g.out.forEach((e) => earns.push(e));
    if (first && STREAK_BONUS[S.streak]) earns.push({ label: '🔥 ' + S.streak + '일 연속 보너스', delta: STREAK_BONUS[S.streak] });
    const total = sum(earns);
    S.seeds += total;

    // 카드 활용(1분 이상 본 카드만, 씨앗과는 무관)
    const used = Object.keys(session.dwell).filter((id) => session.dwell[id] >= 60);
    used.forEach((id) => { S.cardUses[id] = (S.cardUses[id] || 0) + 1; });

    const rec = {
      id: session.id, date: day, mode: session.mode, minutes: m, book: session.book,
      cardsUsed: used.length, rating: 0, reaction: '', memo: '',
      completed: !!session.completed, seeds: total, ts: Date.now(),
    };
    const saved = m >= 1 || used.length > 0;
    if (saved) { S.sessions.push(rec); addLedger(day, earns); queueSync(rec.id); }
    lastResult = { rec: rec, saved: saved, earns: earns, notes: notes, capped: g.capped, prevIdx: prevIdx, mode: session.mode };
    session.ended = true;            // 끝난 세션은 다시 '읽는 중'으로 저장되지 않게
    clearLive(); persist(); flush();

    // 기록 화면
    const nanum = session.mode === 'nanum';
    $('record-title').textContent = m > 0
      ? (nanum ? '오늘 ' + m + '분 독서 나눔을 했어요!' : '오늘 ' + m + '분 책을 읽었어요!')
      : (nanum ? '오늘도 독서 나눔 시간을 가졌어요!' : '오늘도 책과 함께했어요!');
    $('record-got').style.display = total > 0 ? 'block' : 'none';
    $('record-got').textContent = '🌱 씨앗 ' + total + '개가 통장에 들어갔어요';
    recRating = 0; recReaction = '';
    $$('#rec-stars button').forEach((b) => b.classList.remove('on'));
    $$('#rec-react button').forEach((b) => b.classList.remove('on'));
    $('rec-memo').value = '';
    show('view-record');
  }

  // ② 별점·반응·메모는 같은 기록에 덧붙입니다.
  let recRating = 0, recReaction = '';
  $$('#rec-stars button').forEach((b) => b.addEventListener('click', () => {
    const v = parseInt(b.dataset.v, 10);
    recRating = recRating === v ? 0 : v;
    $$('#rec-stars button').forEach((x) => x.classList.toggle('on', parseInt(x.dataset.v, 10) <= recRating));
  }));
  $$('#rec-react button').forEach((b) => b.addEventListener('click', () => {
    recReaction = recReaction === b.dataset.v ? '' : b.dataset.v;
    $$('#rec-react button').forEach((x) => x.classList.toggle('on', x.dataset.v === recReaction));
  }));
  $('btn-save-record').addEventListener('click', () => {
    const r = lastResult; if (!r) { goHome(); return; }
    const memo = $('rec-memo').value.trim();
    const items = [];
    if (recRating > 0) items.push({ label: '⭐ 별점 남기기', delta: SEED_RATING });
    if (recReaction !== '') items.push({ label: '😊 아이 반응 남기기', delta: SEED_REACTION });
    if (memo !== '') items.push({ label: '✏️ 한 줄 메모 남기기', delta: SEED_MEMO });
    if (!items.length) { toast('별점이나 메모를 남겨 보세요 😊'); return; }
    const g = grant(r.rec.date, items);
    const add = sum(g.out);
    S.seeds += add;
    Object.assign(r.rec, { rating: recRating, reaction: recReaction, memo: memo, ts: Date.now() });
    r.rec.seeds += add;
    if (!r.saved) { S.sessions.push(r.rec); r.saved = true; }
    addLedger(r.rec.date, g.out);
    r.earns = r.earns.concat(g.out);
    r.capped = r.capped || g.capped;
    queueSync(r.rec.id);
    persist(); flush();
    renderReward(); show('view-reward');
  });
  $('btn-skip-record').addEventListener('click', () => { if (!lastResult) { goHome(); return; } renderReward(); show('view-reward'); });

  // ══════ 보상 ══════
  function renderReward() {
    const r = lastResult;
    const total = sum(r.earns);
    const newIdx = stageIdx(S.seeds);
    const grew = newIdx > r.prevIdx;
    $('reward-title').textContent = r.mode === 'timer' ? '오늘도 책을 읽었어요!' : '오늘도 함께 이야기했어요!';

    // 나무 + 떨어지는 씨앗
    const box = $('reward-tree');
    box.className = 'reward-tree' + (grew ? ' grow' : '');
    let drops = '';
    for (let i = 0; i < Math.min(10, total); i++) {
      drops += '<span class="drop" style="left:' + (18 + Math.random() * 60).toFixed(0) + '%;animation-delay:' + (i * 0.13).toFixed(2) + 's">🌱</span>';
    }
    box.innerHTML = treeSVG(newIdx, { happy: true }) + drops;

    const lines = r.earns.map((e) => ({ label: e.label, delta: e.delta }));
    r.notes.forEach((n) => lines.push({ label: n, delta: 0 }));
    if (r.capped) lines.push({ label: '🌙 하루 씨앗 한도 ' + DAILY_CAP + '개를 다 모았어요', delta: 0 });
    $('earn-list').innerHTML = lines.map((e, i) =>
      '<div class="earn-item" style="animation-delay:' + (i * 0.12) + 's"><span>' + esc(e.label) + '</span>' +
      (e.delta > 0 ? '<span class="amt">+' + e.delta + ' 🌱</span>' : '') + '</div>').join('');
    $('earn-total').textContent = '+' + total + ' 🌱';

    let extra = '';
    if (grew) {
      const st = TREE_STAGES[newIdx];
      extra += '<div class="grow-banner">나무가 자랐어요! 「' + esc(st.name) + '」<small>' + esc(st.msg) + '</small></div>';
    }
    const si = streakInfo();
    if (si.state === 'done' && S.streak >= 1) {
      const nextB = [3, 7, 30].find((n) => n > S.streak);
      extra += '<p class="next-hint">🔥 ' + S.streak + '일 연속!' +
        (nextB ? ' ' + (nextB - S.streak) + '일 더 읽으면 보너스 +' + STREAK_BONUS[nextB] + ' 🌱' : ' 정말 대단해요') + '</p>';
    }
    $('reward-extras').innerHTML = extra;
  }
  $('btn-reward-home').addEventListener('click', goHome);

  // ══════ 독서통장 ══════
  let pbTab = 'ledger';
  $$('.tabbtns .chip').forEach((c) => c.addEventListener('click', () => {
    $$('.tabbtns .chip').forEach((x) => x.classList.remove('on'));
    c.classList.add('on'); pbTab = c.dataset.tab; renderPassbookBody();
  }));
  function renderPassbook() {
    const idx = stageIdx(S.seeds);
    $('pb-who').textContent = S.nickname + '님의 통장';
    $('pb-balance').textContent = S.seeds + ' 🌱';
    $('pb-stage').textContent = TREE_STAGES[idx].name + ' 단계';
    $('pb-tree').innerHTML = treeSVG(idx);
    renderPassbookBody();
  }
  function renderPassbookBody() {
    const el = $('pb-content');
    if (pbTab === 'ledger') {
      if (!S.ledger.length) { el.innerHTML = '<div class="empty">아직 모은 씨앗이 없어요.<br>오늘 함께 읽고 씨앗을 모아 보세요 🌱</div>'; return; }
      // 날짜별로 묶기 (최근 30일치)
      const groups = [];
      S.ledger.forEach((l) => {
        let g = groups[groups.length - 1];
        if (!g || g.date !== l.date) { g = { date: l.date, items: [], sum: 0 }; groups.push(g); }
        g.items.push(l); g.sum += l.delta;
      });
      el.innerHTML = groups.slice(-30).reverse().map((g) =>
        '<div class="day-group"><div class="day-head"><span>' + fmtDay(g.date) + '</span><span>+' + g.sum + ' 🌱</span></div>' +
        g.items.map((l) => '<div class="day-line"><span>' + esc(l.event) + '</span><span>+' + l.delta + '</span></div>').join('') +
        '</div>').join('');
    } else {
      // 책별로 묶기: 몇 번·몇 분, 누르면 날짜별 반응과 메모
      const map = {}, order = [];
      S.sessions.forEach((r) => {
        const has = r.book || r.memo || r.reaction || r.rating;
        if (!has) return;
        const key = r.book || '제목을 안 적은 책';
        if (!map[key]) { map[key] = { title: key, visits: [], min: 0 }; order.push(key); }
        map[key].visits.push(r); map[key].min += r.minutes;
      });
      if (!order.length) { el.innerHTML = '<div class="empty">아직 기록한 책이 없어요.<br>책 제목은 안 적어도 괜찮아요 😊</div>'; return; }
      order.sort((a, b) => (map[b].visits[map[b].visits.length - 1].ts || 0) - (map[a].visits[map[a].visits.length - 1].ts || 0)
        || (map[b].visits[map[b].visits.length - 1].date > map[a].visits[map[a].visits.length - 1].date ? 1 : -1));
      el.innerHTML = order.slice(0, 40).map((k) => {
        const b = map[k];
        const lastRated = b.visits.slice().reverse().find((v) => v.rating > 0);
        return '<details class="book-item"><summary><div class="bt">📖 ' + esc(b.title) + '</div>' +
          '<div class="bm">' + b.visits.length + '번 · ' + fmtMinutes(b.min) + (lastRated ? ' · ' + '⭐'.repeat(lastRated.rating) : '') + '</div></summary>' +
          b.visits.slice().reverse().map((v) =>
            '<div class="visit"><div class="d">' + fmtDay(v.date) + ' · ' + (v.mode === 'timer' ? '📖 책읽기' : '💬 독서 나눔') + ' ' + v.minutes + '분 ' + esc(v.reaction || '') + (v.rating > 0 ? ' ' + '⭐'.repeat(v.rating) : '') + '</div>' +
            (v.memo ? '<div class="memo">✏️ ' + esc(v.memo) + '</div>' : '') + '</div>').join('') +
          '</details>';
      }).join('');
    }
  }

  // ══════ 카드 모음 ══════
  let colPhase = 'all', colView = 'all';     // colView: all 전체 · fav ♥ 내 카드 · new 안 써 본 카드
  function toggleFav(id) {
    id = Number(id);
    const i = S.favs.indexOf(id);
    if (i >= 0) S.favs.splice(i, 1); else { S.favs.push(id); toast('♥ 내 카드에 담았어요'); }
    persist(); favDirty = true;
    clearTimeout(favT); favT = setTimeout(flush, 3000);   // 여러 장을 눌러도 조금 뒤에 한 번만 서버로
  }
  let favDirty = false, favT = null;   // 내 카드가 바뀌었으면 요약을 서버에 다시 보냄
  $$('#col-phases .chip').forEach((c) => c.addEventListener('click', () => {
    $$('#col-phases .chip').forEach((x) => x.classList.remove('on'));
    c.classList.add('on'); colPhase = c.dataset.phase; renderCollection();
  }));
  $$('#col-views .chip').forEach((c) => c.addEventListener('click', () => {
    $$('#col-views .chip').forEach((x) => x.classList.remove('on'));
    c.classList.add('on'); colView = c.dataset.view; renderCollection();
  }));
  function renderCollection() {
    const usedTotal = CARDS.filter((c) => (S.cardUses[c.id] || 0) > 0).length;
    $('col-summary').textContent = '✅ 써 본 카드 ' + usedTotal + ' / ' + CARDS.length + '장 · ♥ ' + S.favs.length + '장';
    let list = cardPool(colPhase);
    if (colView === 'fav') list = list.filter((c) => S.favs.includes(c.id));
    if (colView === 'new') list = list.filter((c) => !(S.cardUses[c.id] > 0));
    if (!list.length) {
      $('col-list').innerHTML = '<div class="empty">' + (colView === 'fav'
        ? '아직 담은 카드가 없어요.<br>마음에 드는 카드의 ♥를 눌러 보세요'
        : colView === 'new' ? '여기 있는 카드는 모두 써 봤어요 🎉' : '카드가 없어요') + '</div>';
      return;
    }
    $('col-list').innerHTML = list.map((c) => {
      const n = S.cardUses[c.id] || 0;
      return '<div class="mini-card' + (n > 0 ? ' used' : '') + '" data-id="' + c.id + '">' +
        (n > 0 ? '<span class="use-badge">✓ ' + n + '회</span>' : '') +
        '<div class="q">' + esc(c.q) + '</div><span class="p">' + PHASE_NAME[c.phase] + '</span>' +
        '<div class="tip">💡 ' + esc(c.tip) + '</div>' +
        '<button class="heart' + (S.favs.includes(c.id) ? ' on' : '') + '" aria-label="내 카드에 담기">♥</button></div>';
    }).join('');
  }
  // 카드를 누르면 크게 보기, ♥를 누르면 내 카드에 담기
  let bigId = null;
  $('col-list').addEventListener('click', (e) => {
    const card = e.target.closest('.mini-card'); if (!card) return;
    const id = Number(card.dataset.id);
    if (e.target.closest('.heart')) {
      toggleFav(id);
      if (colView === 'fav') renderCollection(); else e.target.closest('.heart').classList.toggle('on', S.favs.includes(id));
      $('col-summary').textContent = $('col-summary').textContent.replace(/♥ \d+장/, '♥ ' + S.favs.length + '장');
      return;
    }
    openBig(id);
  });
  function renderBigHeart() {
    const on = S.favs.includes(bigId);
    $('big-heart').textContent = on ? '♥ 내 카드에 담았어요' : '♡ 내 카드에 담기';
    $('big-heart').classList.toggle('on', on);
  }
  function openBig(id) {
    const c = cardById(id); if (!c) return;
    bigId = id;
    renderCard($('big-card'), c);
    renderBigHeart();
    $('card-modal').classList.add('show');
  }
  function closeBig() { $('card-modal').classList.remove('show'); if (curView === 'view-collection') renderCollection(); }
  $('big-heart').addEventListener('click', () => { toggleFav(bigId); renderBigHeart(); });
  $('big-close').addEventListener('click', closeBig);
  $('card-modal').addEventListener('click', (e) => { if (e.target === $('card-modal')) closeBig(); });
  $('big-start').addEventListener('click', () => { $('card-modal').classList.remove('show'); beginSession('nanum', bigId); });

  // ══════ 설정 ══════
  function applyFont() { document.documentElement.classList.toggle('big', !!S.fontBig); }
  function renderSettings() {
    $('set-nick').value = S.nickname;
    $('set-sound').checked = S.soundOn;
    $$('#set-font .chip').forEach((c) => c.classList.toggle('on', (c.dataset.big === '1') === !!S.fontBig));
    // 내 나무 지키기
    const who = '별명 「' + (S.recNick || S.nickname) + '」 + 숫자 4자리';
    $('set-rec-text').textContent = !S.recKey ? '숫자 4자리를 정하면 휴대폰을 바꿔도 나무를 되찾을 수 있어요.'
      : S.recState === 'ok' ? '✅ ' + who + '로 되찾을 수 있어요.'
      : S.recState === 'taken' ? '⚠️ 같은 별명과 숫자가 이미 있어요. 다른 숫자로 정해 주세요.'
      : who + '. 인터넷이 되면 저장돼요.';
    $('btn-set-pin').textContent = S.recKey ? '숫자 바꾸기' : '숫자 4자리 정하기';
  }
  $('btn-set-pin').addEventListener('click', () => {
    askPin('숫자 4자리', '내 나무를 되찾을 때 쓸 숫자예요. 은행·휴대폰 비밀번호는 쓰지 마세요.', setPin);
  });
  $$('#set-font .chip').forEach((c) => c.addEventListener('click', () => {
    S.fontBig = c.dataset.big === '1'; persist(); applyFont(); renderSettings();
  }));
  $('btn-save-settings').addEventListener('click', () => {
    const nick = $('set-nick').value.trim();
    const renamed = !!nick && nick !== S.nickname;
    if (nick) S.nickname = nick;
    S.soundOn = $('set-sound').checked;
    persist(); flush(true);
    renderSettings();
    // 별명이 바뀌면 되찾기 숫자도 새 별명으로 다시 묶어야 합니다.
    if (renamed && S.recKey) askPin('별명을 바꿨어요', '새 별명으로 되찾을 수 있게 숫자 4자리를 다시 눌러 주세요.', setPin);
    else toast('저장했어요 ✅');
  });
  $('btn-reset').addEventListener('click', () => {
    ask('정말 모두 지울까요?', '나무와 통장이 처음으로 돌아가요.', [
      { label: '지우지 않을게요' },
      { label: '모두 지우기', cls: 'soft', fn: () => {
        try { localStorage.removeItem(SAVE_KEY); } catch (e) {}
        clearLive();
        S = defaultState(); session = null; lastResult = null;
        applyFont(); $('ob-nick').value = ''; $('ob-pin').value = '';
        show('view-onboard');
      } },
    ]);
  });

  // ══════ 아래 메뉴 ══════
  $$('nav button').forEach((b) => b.addEventListener('click', () => {
    const v = b.dataset.view;
    if (v === 'view-home') { goHome(); return; }
    if (v === 'view-passbook') renderPassbook();
    if (v === 'view-collection') renderCollection();
    if (v === 'view-settings') renderSettings();
    show(v);
  }));

  // ══════ 서버에 보내기 (Firebase) ══════
  // 못 보낸 기록은 S.pending 에 남겨 두었다가 다음에 다시 보냅니다. 같은 번호로 보내므로 두 번 들어가지 않아요.
  let Sync = null, flushing = false, syncTries = 0, takingOver = false;
  function queueSync(id) { if (!S.pending.includes(id)) S.pending.push(id); }
  function summary() {
    const cu = {};
    Object.keys(S.cardUses).forEach((id) => { if (S.cardUses[id] > 0) cu[id] = S.cardUses[id]; });
    return {
      nickname: S.nickname, seeds: S.seeds, streak: S.streak, lastDate: S.lastDate, freeze: S.freeze,
      readMin: S.sessions.filter((x) => x.mode === 'timer').reduce((a, b) => a + b.minutes, 0),
      nanumMin: S.sessions.filter((x) => x.mode !== 'timer').reduce((a, b) => a + b.minutes, 0),
      count: S.sessions.length, cardUses: cu, favs: S.favs.slice(0, 60), app: '2.1',
    };
  }
  function flush(force) {
    if (!Sync || flushing || !S.nickname) return;
    if (!S.pending.length && !force && S.hello && !favDirty) { afterFlush(); return; }
    flushing = true; favDirty = false;
    // 한 번에 200건까지만 보내고, 남은 것은 이어서 보냅니다.
    const known = S.pending.slice(0, 200);
    const snap = known.map((id) => S.sessions.find((r) => r.id === id)).filter(Boolean).map((r) => ({ rec: r, ts: r.ts }));
    Sync.push(snap.map((x) => Object.assign({ nickname: S.nickname }, x.rec)), summary()).then(() => {
      // 보내는 사이에 다시 고쳐진 기록은 남겨 두고 한 번 더 보냄
      const changed = snap.filter((x) => x.rec.ts !== x.ts).map((x) => x.rec.id);
      S.pending = S.pending.filter((id) => !known.includes(id) || changed.includes(id));
      S.hello = true;
      persist(); flushing = false;
      if (S.pending.length) flush(); else afterFlush();
    }).catch(() => { flushing = false; });
  }
  // 기록을 다 보낸 다음에 하는 일: 되찾아 온 기록을 이 휴대폰 것으로 돌리기, 되찾기 숫자 등록
  function afterFlush() {
    if (!Sync || S.pending.length) return;
    if (S.takeover && S.recKey) {
      if (takingOver) return;
      takingOver = true;
      const key = S.recKey;
      Sync.takeover(key, S.takeover.from).then(() => {
        takingOver = false;
        S.takeover = null;
        if (S.recKey === key) S.recState = 'ok';
        persist(); registerKey();
        if (curView === 'view-settings') renderSettings();
      }).catch(() => { takingOver = false; });
    } else registerKey();
  }
  function initSync() {
    const cfg = window.FIREBASE_CONFIG;
    if (!cfg || !cfg.apiKey || Sync) return;
    // 내 컴퓨터 미리보기(localhost)에서는 실제 기록 저장소에 보내지 않습니다. 꼭 보내 보려면 주소 끝에 ?sync
    if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname) && !/[?&]sync\b/.test(location.search)) return;
    syncTries++;
    const url = new URL('js/sync.js?v=' + (window.APP_V || ''), document.baseURI).href;
    import(url).then((m) => m.create(cfg)).then((s) => { Sync = s; flush(); })
      .catch(() => { if (syncTries < 4) setTimeout(initSync, syncTries * 45000); });   // 접속이 몰려 실패하면 조금 뒤 다시
  }
  window.addEventListener('online', () => { if (Sync) flush(); else initSync(); });

  // ══════ 시작 ══════
  load();
  applyFont();
  $('ob-tree').innerHTML = treeSVG(12, { happy: true });
  if (S.nickname) { renderHome(); show('view-home'); checkLive(); homeNudge(); }
  else { clearLive(); show('view-onboard'); }
  setTimeout(initSync, 1200);   // 화면을 먼저 보여 주고, 서버 연결은 그다음에
})();
