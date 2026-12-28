/* ===================================================================
   store.js — 이 서비스의 모든 데이터가 지나가는 단 하나의 문

   서버도 DB도 없다. 브라우저 localStorage 하나에만 쌓인다.

   ★ 화면 코드는 localStorage 를 직접 부르지 않는다. 반드시 이 파일을 거친다.
     나중에 서버가 생기면 이 파일만 바꾸면 되기 때문이다.

   ★ 아래 키 목록은 노동자 팀과 관리자 팀이 만나는 유일한 지점이다.
     한쪽이 쓰고 다른 쪽이 읽으므로, 모양을 바꾸려면 반드시 팀에 알린다.

       키          쓰는 쪽           읽는 쪽
       accounts    회원가입          로그인
       session     로그인            모든 화면(가드)
       setup       관리자 기능1      노동자 전부 · 관리자 전부
       library     운영자 기능9      관리자 기능2 · 노동자 기능3
       courses     관리자 기능2      노동자 기능3·4
       progress    노동자 기능3·4    관리자 기능5·6
       reports     노동자 기능8      관리자 기능6
       posts       노동자 기능7      노동자 기능7

   ES 모듈(import/export)을 쓰지 않는다. file:// 로 열면 모듈이 CORS 로 막히는데,
   "인터넷 없이 그냥 열린다"(외부 요청 0건 규칙)를 잃고 싶지 않다.
   =================================================================== */

var Store = (function () {
  'use strict';

  var PREFIX = 'safety.';
  var VERSION = 1;

  /* -----------------------------------------------------------------
     공통 어휘 — 화면과 저장이 같은 목록을 본다.
     여기 없는 값은 저장되지 않고, 저장된 값 중 여기 없는 것은 화면에서 무시된다.
     ----------------------------------------------------------------- */

  var LANGUAGES = [
    { code: 'km', name: '캄보디아어', native: 'ភាសាខ្មែរ' },
    { code: 'vi', name: '베트남어',     native: 'Tiếng Việt' },
    { code: 'ne', name: '네팔어',       native: 'नेपाली' },
    { code: 'th', name: '태국어',       native: 'ภาษาไทย' },
    { code: 'ko', name: '한국어',       native: '한국어' }
  ];

  var HAZARDS = [
    { code: 'pinch',    label: '끼임',     icon: '⚙' },
    { code: 'shock',    label: '감전',     icon: '⚡' },
    { code: 'fire',     label: '화재',     icon: '🔥' },
    { code: 'fall',     label: '추락',     icon: '🪜' },
    { code: 'choke',    label: '질식',     icon: '😷' },
    { code: 'chemical', label: '화학물질', icon: '🧪' }
  ];

  /* 🆕 2026-11-16 설비 등록용 위험유형 — 위 6종(노동자 신고·AI 문항이 쓰는 핵심)에 공식 분류를 더한 목록.
     ★ HAZARDS 는 그대로 둔다 — 노동자 신고 화면이 그 6개를 칩으로 보인다 (글 못 읽는 노동자에게 20개는 많다).
     분류 근거
       accident : 고용노동부 「산업재해 현황분석」 재해 발생형태 (떨어짐·끼임·감전 …)
       health   : 산업안전보건기준에 관한 규칙 제3편 보건기준 (소음·진동, 분진, 근골격계, 온도, 방사선)
     목록에 없는 것은 담당자가 직접 적는다 — 코드 'x:' + 글자 (customHazard) */
  var HAZARD_GROUPS = [
    { id: 'accident', label: '재해 발생형태 (고용노동부 산업재해 분류)' },
    { id: 'health',   label: '건강장해 (산업안전보건기준 규칙 보건기준)' }
  ];
  var HAZARD_TYPES = HAZARDS.map(function (h) { return { code: h.code, label: h.label, icon: h.icon, group: 'accident' }; }).concat([
    { code: 'trip',      label: '넘어짐',             icon: 'alert',   group: 'accident' },
    { code: 'crush',     label: '깔림·뒤집힘',        icon: 'box',     group: 'accident' },
    { code: 'collide',   label: '부딪힘',             icon: 'barrier', group: 'accident' },
    { code: 'struck',    label: '물체에 맞음',        icon: 'helmet',  group: 'accident' },
    { code: 'collapse',  label: '무너짐',             icon: 'barrier', group: 'accident' },
    { code: 'cut',       label: '절단·베임·찔림',     icon: 'tools',   group: 'accident' },
    { code: 'explode',   label: '폭발·파열',          icon: 'flame',   group: 'accident' },
    { code: 'temp',      label: '이상온도 접촉(화상)', icon: 'flame',   group: 'accident' },
    { code: 'strain',    label: '불균형·무리한 동작', icon: 'person',  group: 'accident' },
    { code: 'drown',     label: '빠짐·익사',          icon: 'alert',   group: 'accident' },
    { code: 'traffic',   label: '사업장 내 교통사고(지게차 등)', icon: 'tractor', group: 'accident' },
    { code: 'noise',     label: '소음',               icon: 'speaker', group: 'health' },
    { code: 'vibration', label: '진동',               icon: 'repeat',  group: 'health' },
    { code: 'dust',      label: '분진',               icon: 'mask',    group: 'health' },
    { code: 'msd',       label: '근골격계 부담',      icon: 'person',  group: 'health' },
    { code: 'heatcold',  label: '고열·한랭',          icon: 'flame',   group: 'health' },
    { code: 'radiation', label: '방사선·유해광선',    icon: 'eye',     group: 'health' }
  ]);
  var CUSTOM_HAZARD = 'x:';
  /** 담당자가 직접 적은 위험유형의 코드 — 같은 글자는 같은 코드 (목록에 있는 이름이면 그 코드) */
  function customHazard(text) {
    var t = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 20);
    if (!t) return '';
    for (var i = 0; i < HAZARD_TYPES.length; i++) if (HAZARD_TYPES[i].label === t) return HAZARD_TYPES[i].code;
    return CUSTOM_HAZARD + t;
  }

  var ICONS = ['⚙', '🏭', '🔧', '🔩', '⚡', '🔥', '🧪', '🧯', '📦', '🚜'];
  /* 🆕 2026-11-16 설비 픽토그램은 담당자가 고르지 않는다 — 종류(AI 검수로 확인)에서 정한다 */
  var KIND_ICON = { press: '⚙', paint: '🧪', injection: '🏭', electric: '⚡', milling: '⚙', drill: '🔩', other: '🔧' };

  /* 🆕 2026-11-11 설비 종류 — 설비(setup.equipments[].kind)와 안전 문구(library[].category)를
     **고정 id 로** 잇는다. 설비 이름 글자로 잇지 않는다 (「배전반 A」처럼 이름에 종류가 안 들어가는 설비가 있다).
     label 은 문구 분류(category) 값과 같다. 「공통」 문구는 모든 종류에 붙는다.
     ★ 새 종류를 더할 때는 문구 화면의 분류 이름도 같은 label 로 쓴다 */
  var EQUIPMENT_KINDS = [
    { id: 'press',     label: '프레스' },
    { id: 'paint',     label: '도장' },
    { id: 'injection', label: '사출성형' },
    { id: 'electric',  label: '전기설비' },
    { id: 'milling',   label: '밀링' },     // 🆕 2026-11-17 실제 촬영 설비
    { id: 'drill',     label: '드릴' },
    { id: 'other',     label: '기타' }
  ];
  var COMMON_CATEGORY = '공통';
  /* 종류 칸이 없던 옛 설비 — 이름으로 한 번만 짐작한다 (화면에 「종류 확인 필요」로 보인다) */
  var KIND_GUESS = [[/프레스/, 'press'], [/도장/, 'paint'], [/사출/, 'injection'], [/배전|분전|전기/, 'electric'], [/밀링|머시닝/, 'milling'], [/드릴|보링/, 'drill']];


  /* 사업장 규모는 11-admin-start.html 의 가입 폼과 같은 3구간을 쓴다.
     같은 개념을 두 화면이 다르게 물으면 나중에 합칠 때 값을 손으로 옮겨야 한다. */
  var SIZE_BANDS = ['10인 미만', '10~49인', '50인 이상'];

  var ROLES = [
    { code: 'worker',   label: '노동자',        landing: 'worker/home.html' },
    { code: 'admin',    label: '사업장 담당자', landing: 'admin/dashboard.html' },
    { code: 'operator', label: '시스템 운영자', landing: 'admin/library.html' }
  ];

  /* 검수 상태 3종 — SCREEN 기능9 의 데이터 정의를 그대로 쓴다 */
  /* ★ icon 은 icons.js 의 아이콘 이름이다 (글자가 아니다).
       모양이 서로 달라야 흑백 인쇄에서도 뜻이 남는다 —
       체크 / 찬 원 / 경고 삼각형. 색은 badge 가 따로 나른다. */
  var PHRASE_STATUS = {
    reviewed: { label: '검수 완료', badge: 'badge-ok',   icon: 'check' },
    waiting:  { label: '검수 대기', badge: 'badge-wait', icon: 'dot' },
    stopped:  { label: '사용 중지', badge: 'badge-stop', icon: 'alert' }
  };

  function arr(v) { return Array.isArray(v) ? v : []; }
  function obj(v) { return (v && typeof v === 'object' && !Array.isArray(v)) ? v : {}; }

  function available() {
    try {
      localStorage.setItem(PREFIX + 'probe', '1');
      localStorage.removeItem(PREFIX + 'probe');
      return true;
    } catch (e) {
      return false;
    }
  }

  function uid() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }

  /* -----------------------------------------------------------------
     저장소 하나를 만드는 공장

     저장 모양은 전부 { v, updatedAt, data } 로 통일한다.
     v 가 있어야 나중에 모양이 바뀌었을 때 옛 데이터를 옮길 자리가 생긴다.
     이게 없으면 "브라우저 캐시 지우세요" 말고는 답이 없어진다.

     normalize(data) 는 읽어 온 값을 화면이 기대하는 모양으로 다듬는다.
     빠진 필드를 채우고, 배열이어야 할 것이 아니면 배열로 바꾼다.
     ----------------------------------------------------------------- */
  /* ===================================================================
     Sync — 서버 모드 (T12 · A02 §14.5)

     ★ 읽기는 **언제나 이 기기의 캐시**에서 동기로 한다. 화면은 기다리지 않는다.
       서버는 뒤에서 당겨오고(pull), 바뀐 것이 있으면 캐시를 고치고 **한 번만**
       다시 그리게 알린다. 끊겨도 화면은 그대로 돈다.

     ★ 쓰기는 캐시에 먼저 쓰고 **보낼 대기열**(safety.outbox.v1)에 키 이름만 넣는다.
       한 키를 열 번 고쳐도 보낼 것은 한 번이다 (나중에 캐시째 보낸다).
       오프라인이면 쌓였다가 다시 연결될 때 간다. **조용히 잃지 않는다.**

     ★ 서버를 부르는 일은 net.js 가 한다 (C06 D-030). net.js 가 안 실린 화면에서는
       Sync 가 통째로 꺼진다 — 그 화면은 예전처럼 이 기기에만 쌓인다.
     =================================================================== */

  /** 이름으로 저장소를 찾는다. 저장소들은 아래에서 만들어지고, 이 함수는
      실제로 불릴 때(동기화할 때) 찾으므로 순서 문제가 없다. */
  function byName(name) {
    return (typeof Store !== 'undefined' && Store && Store[name]) ? Store[name] : null;
  }

  var OUTBOX_KEY = PREFIX + 'outbox.v1';   // ⚠️ 2026-11-01 새 키 (T12, 사용자 확인 받음)
  var META_KEY = PREFIX + 'sync.v1';       // 키별로 "내가 본 판"
  /* 🆕 2026-12-28 다른 사람이 들어와 지우기 전에 앞사람이 못 보낸 것만 떼어 두는 자리 (TD-24, 사용자 확인 받음).
     { 사용자id: { savedAt, keys: { 키: { data, baseVersion } } } }. Store 의 어느 키도 이것을 내주지 않는다.
     ponytail: 기한·개수 상한 없음 — 그 사람이 다시 들어와 보낼 때까지 남는다. 공용 폰에 쌓이면 savedAt 으로 오래된 것부터 버린다 */
  var PARK_KEY = PREFIX + 'parked.v1';

  /* 서버와 주고받는 키. accounts·session 은 서버 테이블이 대신하고,
     prefs(글자 크기)는 그 기기의 설정이라 올리지 않는다. reports 는 익명이라 별도 경로다 */
  var SYNC_KEYS = ['setup', 'courses', 'progress', 'posts', 'orders', 'library'];

  var Sync = (function () {
    var listeners = [];
    var rejectListeners = [];   // 🆕 2026-11-11 서버가 거절(400·403·413)한 변경 — 버리기 전에 화면에 알린다
    var state = 'idle';     // idle | ok | offline
    var sending = false;

    function readJson(key, fallback) {
      try {
        var raw = localStorage.getItem(key);
        var v = raw ? JSON.parse(raw) : null;
        return v === null || v === undefined ? fallback : v;
      } catch (e) { return fallback; }
    }

    function writeJson(key, value) {
      try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch (e) { return false; }
    }

    function meta() { return readJson(META_KEY, {}); }
    function outbox() { var v = readJson(OUTBOX_KEY, []); return Array.isArray(v) ? v : []; }

    /** 서버 모드인가. 셋이 다 맞아야 한다 (A02 §14.5) */
    function on() {
      return typeof Net !== 'undefined' && Net.available()
        && typeof location !== 'undefined' && location.protocol === 'https:'
        && typeof Auth !== 'undefined' && !!Auth.token();
    }

    /** 바뀐 것이 있을 때 한 번만 알린다. 화면은 여기서 다시 그린다 */
    function onChange(fn) { listeners.push(fn); }
    function fire(keys) {
      listeners.forEach(function (fn) {
        try { fn(keys); } catch (e) { /* 한 화면이 터져도 나머지는 돈다 */ }
      });
    }

    /* 상태만 바꾸고 알리지는 않는다 — 알리는 때는 부르는 쪽이 정한다.
       여기서 바로 알리면 한 번 당겨올 때 화면이 두 번 그려진다
       (상태 때문에 한 번, 바뀐 자료 때문에 한 번). 20초마다 깜빡이면 못 쓴다. */
    function setState(next) {
      var changed = state !== next;
      state = next;
      return changed;
    }

    function queue(name) {
      if (!on() || SYNC_KEYS.indexOf(name) === -1) return;
      var box = outbox();
      if (box.indexOf(name) === -1) box.push(name);
      writeJson(OUTBOX_KEY, box);
      send();
    }

    /* ── 보내기 ─────────────────────────────────────────────────── */

    function send() {
      if (!on() || sending) return Promise.resolve();
      var box = outbox();
      if (!box.length) return Promise.resolve();

      sending = true;
      var name = box[0];
      var store = byName(name);
      if (!store) { dropFirst(); sending = false; return Promise.resolve(); }

      var m = meta();
      return Net.request('PUT', '/api/store?key=' + encodeURIComponent(name),
        { data: store.load(), baseVersion: m[name] || 0 }, { token: Auth.token() }
      ).then(function (r) {
        sending = false;

        // 쌓아 둔다. 다음에 다시 보낸다 — 조용히 잃지 않는다
        if (r.failed) { if (setState('offline')) fire([]); return; }

        if (r.status === 409) {
          /* 다른 기기가 먼저 바꿨다 — 서버 것을 받아 캐시에 적고 다시 보낸다 */
          if (applyFromServer(name, r.data && r.data.data, r.data && r.data.version)) fire([name]);
          return send();
        }
        // 토큰이 만료됐다. 화면이 다음 가드에서 로그인으로 보낸다
        if (r.status === 401) { if (setState('offline')) fire([]); return; }
        /* 🆕 2026-12-07 서버 쪽 사정(5xx — 동시 저장 503 포함, T03)이면 우리가 틀린 것이 아니다.
           버리지 않고 쌓아 두었다가 다음에 다시 보낸다 */
        if (r.status >= 500) { if (setState('offline')) fire([]); return; }
        // 우리가 보낸 것이 틀렸다 (400·403). 쌓아 두면 영영 안 빠진다
        if (!r.ok) {
          /* 이 변경은 이 브라우저에만 남는다. 담당자가 모르면 「저장됐다」고 믿는다 — 알린다 (2026-11-11 점검에서 찾음) */
          var why = { key: name, status: r.status, code: (r.data && r.data.error) || '', message: (r.data && r.data.message) || '' };
          rejectListeners.forEach(function (fn) { try { fn(why); } catch (e) { /* 다음 화면 */ } });
          dropFirst(); if (setState('ok')) fire([]); return;
        }

        var moved = applyFromServer(name, r.data.data, r.data.version);
        dropFirst();
        var stateMoved = setState('ok');
        if (moved) fire([name]);
        else if (stateMoved) fire([]);
        return send();
      });
    }

    function dropFirst() {
      var box = outbox();
      box.shift();
      writeJson(OUTBOX_KEY, box);
    }

    /* ── 당겨오기 ───────────────────────────────────────────────── */

    function pull(names) {
      if (!on()) return Promise.resolve(false);
      var list = (names && names.length ? names : SYNC_KEYS)
        .filter(function (n) { return SYNC_KEYS.indexOf(n) !== -1; });
      if (!list.length) return Promise.resolve(false);
      /* 🆕 2026-12-28 쌓인 것을 먼저 올리고 나서 당겨온다 (화면을 다시 열었을 때 — TD-24).
         ponytail: 이미 보내는 중이면 기다리지 않고 당겨온다 — 그 키는 아래에서 대기열에 있어 덮지 않는다 */
      return send().then(function () {
        return Net.request('GET', '/api/store?keys=' + encodeURIComponent(list.join(',')),
          null, { token: Auth.token() });
      }).then(function (r) {
        if (r.failed || !r.ok) {
          if (setState('offline')) fire([]);
          return false;
        }
        var stateMoved = setState('ok');

        var changed = [];
        list.forEach(function (name) {
          var got = r.data && r.data[name];
          if (!got) return;
          /* ★ 아직 못 보낸 키는 덮지 않는다 — 덮으면 이 기기에서만 한 응시가 서버 사본으로 바뀌고
             그 사본이 다시 올라가 기록이 사라진다. 보내고 나면 서버가 합친 것을 받아 적는다 (send) */
          if (outbox().indexOf(name) !== -1) return;
          if (applyFromServer(name, got.data, got.version)) changed.push(name);
        });
        /* 바뀐 것이 있으면 한 번만 알린다. 없으면 배지만 고치면 된다 */
        if (changed.length) fire(changed);
        else if (stateMoved) fire([]);
        return changed.length > 0;
      });
    }

    /** 서버가 준 것을 캐시에 적는다. 달라졌으면 참. */
    function applyFromServer(name, data, version) {
      var store = byName(name);
      if (!store || data === undefined || data === null) return false;

      var before = JSON.stringify(store.load());
      var after = JSON.stringify(data);
      var m = meta();
      m[name] = version;
      writeJson(META_KEY, m);
      if (before === after) return false;

      store.save(data, { fromServer: true });
      return true;
    }

    /* 20초마다 당겨온다 (대시보드). 화면이 닫히면 멈춘다 */
    function every(ms, names) {
      if (!on()) return function () {};
      var timer = setInterval(function () { pull(names); }, ms);
      return function () { clearInterval(timer); };
    }

    function reset() {
      try { localStorage.removeItem(OUTBOX_KEY); localStorage.removeItem(META_KEY); } catch (e) {}
      state = 'idle';
    }

    /* 🆕 2026-12-08 로그아웃 전에 대기열을 비운다 (심층분석 T04). 남은 건수를 돌려준다.
       이미 보내는 중이면 끝날 때까지 기다리고, 그래도 남으면 한 번 더 보내 본다. 상한 ms 를 넘기면 그만둔다 */
    function flush(ms) {
      var until = Date.now() + (ms || 5000);
      var tried = false;
      return new Promise(function (resolve) {
        (function tick() {
          var left = outbox().length;
          if (!on() || (!left && !sending) || Date.now() > until) { resolve(left); return; }
          if (!sending) {
            if (tried) { resolve(left); return; }
            tried = true;
            send().then(tick, tick);
            return;
          }
          setTimeout(tick, 100);
        })();
      });
    }

    /* 이 기기의 캐시가 누구 것인가 — 다른 사람이 서버로 로그인하면 앞사람 것을 먼저 버린다 (T04).
       새 저장 키를 만들지 않고 「내가 본 판」(sync.v1) 안에 둔다 */
    function owner() { return meta()._owner || ''; }
    function setOwner(userId) { var m = meta(); m._owner = userId || ''; writeJson(META_KEY, m); }

    /* 🆕 2026-12-28 (TD-24) 지우기 전에 그 사람이 못 보낸 것만 떼어 둔다. 대기열이 비었으면 아무 일도 없다 */
    function park(userId) {
      var box = outbox();
      if (!userId || !box.length) return false;
      var m = meta();
      var all = readJson(PARK_KEY, {});
      var mine = all[userId] || { keys: {} };
      box.forEach(function (name) {
        var store = byName(name);
        if (store) mine.keys[name] = { data: store.load(), baseVersion: m[name] || 0 };
      });
      mine.savedAt = new Date().toISOString();
      all[userId] = mine;
      return writeJson(PARK_KEY, all);
    }

    /* 그 사람이 다시 들어왔다 — 캐시에 되살리고 대기열에 넣어 보낸다. 판이 오래됐으면 서버가 409·합치기로 맞춘다 */
    function unpark(userId) {
      var all = readJson(PARK_KEY, {});
      var mine = userId && all[userId];
      if (!mine || !mine.keys) return false;
      var m = meta();
      var box = outbox();
      Object.keys(mine.keys).forEach(function (name) {
        var store = byName(name);
        if (!store) return;
        store.save(mine.keys[name].data, { fromServer: true });
        m[name] = mine.keys[name].baseVersion || 0;
        if (box.indexOf(name) === -1) box.push(name);
      });
      writeJson(META_KEY, m);
      writeJson(OUTBOX_KEY, box);
      delete all[userId];
      writeJson(PARK_KEY, all);
      send();
      return true;
    }

    return {
      on: on, queue: queue, send: send, pull: pull, every: every,
      onChange: onChange, reset: reset, flush: flush, owner: owner, setOwner: setOwner,
      park: park, unpark: unpark,
      onReject: function (fn) { rejectListeners.push(fn); },
      state: function () { return state; },
      pending: function () { return outbox(); },
      versions: meta,
      KEYS: SYNC_KEYS, OUTBOX_KEY: OUTBOX_KEY, META_KEY: META_KEY, PARK_KEY: PARK_KEY
    };
  })();

  function makeStore(name, makeDefault, normalize) {
    var KEY = PREFIX + name + '.v' + VERSION;

    function load() {
      var raw;
      try {
        raw = localStorage.getItem(KEY);
      } catch (e) {
        return makeDefault();          // 저장소가 막힌 환경. 화면은 그대로 뜬다
      }
      if (!raw) return makeDefault();

      try {
        var box = JSON.parse(raw);
        // 봉투가 씌워지기 전에 저장된 값이 남아 있을 수 있다. 그대로 받아 준다.
        var data = (box && typeof box === 'object' && 'data' in box) ? box.data : box;
        return normalize(data);
      } catch (e) {
        return makeDefault();          // 값이 깨져 있어도 앱이 죽지 않는다
      }
    }

    function save(data, opts) {
      try {
        localStorage.setItem(KEY, JSON.stringify({
          v: VERSION,
          updatedAt: new Date().toISOString(),
          data: data
        }));
      } catch (e) {
        return false;
      }
      /* ★ 서버 모드면 **보낼 대기열**에 넣는다 (T12).
         저장은 늘 이 기기에 먼저 끝난다 — 서버가 느리거나 끊겨도 화면은 기다리지 않는다.
         opts.fromServer 는 서버가 준 것을 캐시에 적는 경우라 되돌려 보내지 않는다. */
      if (!(opts && opts.fromServer)) Sync.queue(name);
      return true;
    }

    /* 읽기 → 고치기 → 저장 한 사이클. 화면 코드는 되도록 이것만 쓴다. */
    function update(fn) {
      var data = load();
      var replaced = fn(data);
      if (replaced !== undefined) data = replaced;
      return { data: data, ok: save(data) };
    }

    function updatedAt() {
      try {
        var box = JSON.parse(localStorage.getItem(KEY));
        return (box && box.updatedAt) || null;
      } catch (e) {
        return null;
      }
    }

    function clear() {
      try { localStorage.removeItem(KEY); return true; } catch (e) { return false; }
    }

    return {
      KEY: KEY, load: load, save: save, update: update,
      updatedAt: updatedAt, clear: clear
    };
  }

  /* 목록형 저장소는 전부 같은 모양이라 한 번에 찍어 낸다 */
  function listStore(name) {
    return makeStore(name, function () { return []; }, arr);
  }

  /* 1. accounts — 회원가입이 쓰고 로그인이 읽는다
        { userId, pw, role, name, title, siteName, lang, processId } */
  var accounts = listStore('accounts');

  /* 2. session — 로그인이 쓰고 모든 화면이 읽는다 */
  var session = makeStore('session',
    function () { return { userId: '', role: '', at: null, offline: false }; },
    function (d) {
      d = obj(d);
      /* 🆕 2026-11-23 offline — 서버에 닿지 못해 이 기기 계정으로 들어왔는지 (Auth.current 가 배포 주소에서 본다) */
      return { userId: d.userId || '', role: d.role || '', at: d.at || null, offline: d.offline === true };
    });

  /* 3. setup — 관리자 기능1 (사업장 · 언어 · 공정 · 설비 · 노동자)
        equipments[]: { id, processId, name, icon, hazards[], note, maker, model, year,
                        🆕 2026-11-11 kind, photo, analysis }
          kind     : EQUIPMENT_KINDS 의 id — 문구·공식 문서·AI 조사를 이 값으로 잇는다
          photo    : 설비 사진 data URL (긴 변 640). AI 위치 찾기와 사진 문항이 쓴다
          analysis : { at, model, source, kind, research, guided } — AI 위험요소 분석 결과.
                     ★ 설비 탭이 원천이다. 콘텐츠(AI 교육 만들기)는 여기서 불러오고, 새로 분석하면 여기에 쓴다.
                     참고 사진(외부 그림 data)은 넣지 않는다 — 동기화 상한(512KB) 때문

        🆕 2026-11-15 (PRD-AD-01 FR-08·09) — 칸 하나가 늘었다. **더하기만 했다.**
          specialWork : [11]  특별교육 대상 작업 번호 (시행규칙 별표 5 제1호라목).
                        ★ **담당자가 체크했을 때만** 들어간다. 설비 이름에 낱말이
                          걸렸다고 우리가 넣지 않는다 — 「5대 이상」·「1톤 이상」 같은
                          조건은 담당자만 안다 (FR-09).
                        ★ 칸이 없거나 빈 배열이면 「표시 안 함」이다. 옛 설비가 그렇고,
                          그래도 교육·수강·증빙은 그대로 돈다

          🆕 2026-11-16 (더하기만)
          hazards[] : HAZARD_TYPES 코드 + 직접 적은 것('x:글자'). 읽을 때는 Store.hazard(code)
          review    : { status: 'checking'|'waiting'|'approved'|'error', at, model, message,
                        items: [{ key, field, claim, verdict: 'ok'|'wrong'|'unknown', suggest, reason,
                                  sources, decision: ''|'approved'|'deleted'|'redo', note }] }
                      등록 정보의 AI 1차 검수 (setup.js). ★ AI 는 제안만 — 반영은 담당자가 [승인]할 때만 */
  var setup = makeStore('setup',
    function () {
      return {
        site: { name: '', sizeBand: SIZE_BANDS[1] },
        languages: [], processes: [], equipments: [], workers: []
      };
    },
    function (d) {
      d = obj(d);
      return {
        site: {
          name: (d.site && d.site.name) || '',
          sizeBand: (d.site && d.site.sizeBand) || SIZE_BANDS[1]
        },
        languages: arr(d.languages),
        processes: arr(d.processes),
        equipments: arr(d.equipments),
        workers: arr(d.workers)
      };
    });

  /* 4. library — 운영자 기능9. 안전 문구와 언어별 검수 상태
        { id, category, ko, status,
          translations: { km: { text, back, status, agent, judged } },
          flags: [ { note, lang, at, resolvedAt } ] }

        🆕 2026-10-31 (T6 · A02 §6.3 · FR-AD-02-09) — 언어마다 칸 둘이 늘었다.
        **더하기만 했다. 옛 데이터는 두 칸이 없을 뿐 그대로 읽힌다.**

          agent  : { tries, flipped, escalated, model, at }
                   AI 가 몇 번 만에 냈는지 · 뜻이 뒤집혔었는지 · 사람에게 올렸는지.
                   ★ 이것은 기록일 뿐 판정이 아니다. status 를 건드리지 않는다
          judged : { by, at }
                   **사람이** 상태를 정한 기록. 누가 언제 승인·중지했는가.
                   ★ AI 는 이 칸을 만들지 않는다. agent 가 있고 judged 가 없으면
                     "AI 가 내놓았고 아직 아무도 안 봤다" 는 뜻이다

        읽을 때는 Store.phraseAgent(p, lang) · Store.phraseJudged(p, lang) 를 쓴다.
        화면이 t.agent 를 직접 뒤지면 칸이 없는 옛 데이터에서 터진다.

        🆕 2026-11-15 (PRD-AD-02 FR-10~15 · C06 D-039) — 법정 사항 태그 칸 둘이 늘었다.
        **더하기만 했다. 옛 문구는 두 칸이 없을 뿐 그대로 읽히고 그대로 쓰인다** (FR-12).

          legalItems   : [7, 8]       시행규칙 별표 5 제1호다목의 법정 교육 사항 번호
          specialItems : ['11-2']     특별교육 대상 작업의 개별 사항 (작업번호-사항번호)

          ★ 사람이 정한다. AI 가 달지 않는다 — 번역 판정과 무관하고,
            태그를 고쳐도 status·translations 는 건드리지 않는다 (FR-11).
          ★ 목록과 이름은 `assets/curriculum.js` 한 곳이다 (C06 D-046).
            읽을 때는 `LegalTag.of(p)` 를 쓴다 — 칸이 없는 옛 문구에서 터지지 않는다

        status 는 PHRASE_STATUS 의 세 가지 중 하나.
        translations[code].status 는 그 언어만의 판정이고, 없으면 문구 전체를 따른다.
        flags[].lang 이 있으면 그 언어만 중지된다 — 크메르어 오역 하나로
        네팔어 노동자까지 안전 지시를 못 듣게 되지 않는다.

        읽을 때는 Store.phraseOk(p, lang) 을 쓴다. p.status 를 직접 보면
        언어별 판정이 무시된다.
        검수 완료가 아닌 문구는 안전 지시로 쓰지 않는다 (SCREEN 기능9 · PRD §9.3). */
  var library = listStore('library');

  /* 5. courses — 관리자 기능2 가 만든 교육. 노동자 기능3·4 가 읽는다
        { id, title, equipmentId, languages: [], phraseIds: [], dueAt,
          quiz: [ { id, type, prompt, i18n } ], approved, createdAt }

        🆕 2026-11-11 AI 교육(autogen) 이 더하는 칸 — 더하기만 했다. 노동자 화면은 읽지 않는다
          photo     : 설비 사진 data URL (hotspot 문항이 쓴다)
          hazards   : [{ id, equipmentId, part, hazard, risk, status, official, specific, box, sources }]
                      문항이 어느 위험에서 나왔는지 추적하는 스냅샷. 서버가 equipmentId·hazardId 를 맞춰 본다
          rulesVersion : SAFETY_QUESTION_GENERATION_RULES.md 의 version
          quiz[]    : + hazardId · subtype(location|action|ox|situation) · difficulty · prevention ·
                      sources · evidence · answerFrom('phrase:ph-1' | 'ai') · aiWritten
          aiDraft   : AI 가 무엇을 냈고 담당자가 어떻게 봤나 (기록)

        문항의 한국어 문구는 prompt · options · results · pairs · why 에 있고,
        번역은 i18n[언어코드] 아래에 같은 이름으로 들어간다.
          i18n: { km: { prompt, options: [], results: [], pairs: [], why } }
        번역이 없으면 한국어로 내려간다. 읽을 때는 반드시 qtext() 를 쓴다 —
        아래 qtext 주석에 왜 화면에서 직접 뒤지면 안 되는지 적었다. */
  var courses = listStore('courses');

  /* 6. progress — 노동자 기능3·4 가 쓰고 관리자 기능5·6 이 읽는다
        { workerId, courseId, lang, learnedAt,
          quiz: { score, passed, answers, at, asked } }
        asked 는 그때 실제로 낸 문항의 id 목록이다 (C6). answers 와 자리가 짝지어진다.
        통과하지 못하면 교육 완료로 기록되지 않는다 (SCREEN 기능4). */
  var progress = listStore('progress');

  /* progress.quiz.answers[i] 가 가리키는 문항을 찾는다 (C6).

     ★ answers 는 "그때 실제로 낸 문항" 의 순서다. course.quiz 의 자리와
       같다는 보장이 없다 — 채점할 수 없는 문항이 섞여 있거나(quiz.js 의
       questionsOf 가 걸러 낸다) 나중에 문항을 내리면(retired) 어긋난다.
       어긋나면 대시보드의 취약 항목과 증빙이 **조용히 다른 문항을 가리킨다.**
       틀린 곳을 틀렸다고 말하지 못하는 것보다, 엉뚱한 곳을 가리키는 쪽이 나쁘다.

     ★ 그래서 새 기록에는 quiz.asked (문항 id 목록) 를 함께 남긴다.
       asked 가 있으면 그것으로 찾는다.

     ★ 없는 옛 기록은 지금까지처럼 자리로 찾는다.
       자리로 찾는 길을 없애면 이미 쌓인 기록이 통째로 빈다. */
  function askedQuestion(course, quizRow, i) {
    var list = (course && Array.isArray(course.quiz)) ? course.quiz : [];
    var asked = (quizRow && Array.isArray(quizRow.asked)) ? quizRow.asked : null;
    if (!asked) return list[i] || null;
    return asked[i] ? findBy(list, 'id', asked[i]) : null;
  }

  /* 7. reports — 노동자 기능8 위험요소 신고. 관리자 기능6 이 처리한다
        { id, processId, equipmentId, hazard, memo, status, createdAt }
        ★ 신고자 식별 정보를 넣지 않는다. 익명이 기본이다 (PRD §9.2).
          익명성이 깨지면 신고가 멈추고, 선행지표도 함께 사라진다. */
  var reports = listStore('reports');

  /* 8. posts — 노동자 기능7 현장 즉시 소통 게시판
        { id, title, body, author, anonymous, createdAt, comments: [] } */
  var posts = listStore('posts');

  /* 9. prefs — 이 브라우저의 보기 설정 (B3 글자 크기)

        { fontScale: 'small' | 'normal' | 'large' }

        ★ 계정이 아니라 기기에 딸린다. 현장에서는 한 대의 폰을 여러 사람이
          돌려 쓰기도 하고, 글자 크기는 "이 화면이 지금 잘 보이는가" 의 문제다.
          accounts 에 넣으면 로그인해야 글자가 커지는데, 로그인 화면 글자가
          안 보이는 사람은 거기서 막힌다.

        ★ 목록이 아니라 값 하나다. 늘어날 설정이 생기면 여기 필드를 더한다. */
  var FONT_SCALES = ['small', 'normal', 'large'];

  /* 내 언어 음성이 이 기기에 없을 때 무엇을 할지.

       silent — 소리를 내지 않는다 (기본)
       ko     — 한국어로 읽어 준다

     ★ 기본이 silent 인 이유 — 크메르어 노동자에게 한국어 음성은 대부분
       뜻이 닿지 않는다. 소리는 나는데 아무것도 전달되지 않으면,
       사람은 "들었다" 고 생각하고 넘어간다. 그게 이 제품이 막으려는 상황이다.

     ★ 그런데 ko 를 없애지도 않는다 — 말은 알아듣는데 글은 못 읽는 사람이
       흔하다. 이 제품이 겨냥한 것은 "문해력 없음" 이지 "한국어 전혀 모름" 이
       아니다. 그 사람에게 한국어 음성은 유일한 통로일 수 있다.
       그래서 없애는 대신 마이 화면에서 고르게 한다.

     ★ 계정이 아니라 기기에 딸린다 (fontScale 과 같은 이유).
       기기마다 있는 음성이 다르므로 이건 그 기기의 사정이다. */
  var VOICE_FALLBACKS = ['silent', 'ko'];

  /* ★ lang — 로그인 전 화면(로그인·가입)의 표시 언어 (H9 · FR-CM-01-08, 🆕 2026-11-01).
       로그인 전이라 계정(accounts.lang)을 아직 모른다 — fontScale 과 같은 이유로
       기기에 둔다. 빈 문자열이면 "아직 고르지 않음" 이고, 그때는 한국어로 보인다
       (I18N.lang() 이 그 순서로 내려간다). 로그인한 뒤에는 accounts.lang 이 우선이고
       이 값은 쓰이지 않는다 — 계정 언어와 기기 언어가 다르면 계정 쪽이 맞다. */
  var prefs = makeStore('prefs',
    function () { return { fontScale: 'normal', voiceFallback: 'silent', lang: '' }; },
    function (d) {
      d = obj(d);
      return {
        fontScale: FONT_SCALES.indexOf(d.fontScale) === -1 ? 'normal' : d.fontScale,
        voiceFallback: VOICE_FALLBACKS.indexOf(d.voiceFallback) === -1
          ? 'silent' : d.voiceFallback,
        lang: findBy(LANGUAGES, 'code', d.lang) ? d.lang : ''
      };
    });

  /* 10. orders — 담당자가 내린 재교육 지시 (D2)

        [ { id, workerId, courseId, note, at, by, canceledAt } ]

        ★ 해소됐는지는 여기 적지 않는다. progress 를 보고 판정한다 —
          지시를 내린 뒤(at) 그 교육을 통과했으면 해소된 것이다.
          "완료" 를 따로 저장하면 진실이 두 곳이 되고, 언젠가 어긋난다.

        ★ 이 기록으로 사람을 세지 않는다.
          "이 사람 재교육 3회" 는 인사 평가 자료다. 대시보드가 개인별 점수를
          인사·평가 목적으로 내보내지 않는다는 원칙과 같은 이유로,
          누적 횟수를 세거나 사람을 줄 세우는 화면을 만들지 않는다.
          지시는 "이 교육을 다시 듣게 한다" 는 뜻이지 "이 사람이 못했다" 가 아니다. */
  var orders = listStore('orders');

  /* 이 지시가 아직 살아 있는가 (D2).

     ★ 판정을 여기 한 곳에 둔다. 담당자 대시보드와 노동자 홈이 같은 함수를
       쓴다 — 계산을 화면마다 두면 한쪽만 고쳐져서, 담당자는 "보냈다" 고
       보고 노동자 화면에는 아무것도 안 뜨는 일이 생긴다.

     ★ 해소됐다는 것을 orders 에 적지 않는다. progress 를 보고 판정한다.
       "완료" 를 따로 저장하면 진실이 두 곳이 되고 언젠가 어긋난다.

     ★ 지시를 내린 뒤(at)에 통과했어야 해소다.
       그전에 통과한 기록으로 지시가 저절로 사라지면, 담당자가 방금 보낸
       지시가 보내자마자 없어진다. */
  function orderOpen(order, progressRow) {
    if (!order || order.canceledAt) return false;

    var q = progressRow && progressRow.quiz;
    if (!q || !q.passed) return true;
    if (!q.at || !order.at) return true;      // 언제인지 모르면 살아 있는 것으로 둔다

    return String(q.at) <= String(order.at);  // ISO 문자열이라 그대로 견줄 수 있다
  }


  /* -----------------------------------------------------------------
     글자 크기를 화면이 그려지기 전에 적용한다 (B3)

     ★ store.js 는 모든 화면의 <head> 에서 읽힌다. ui.js(문서 끝)에서 하면
       기본 크기로 한 번 그려졌다가 커지는 것이 눈에 보인다.
       저시력 사용자에게는 그 한 번이 "안 보이는 화면" 이다.

     ★ 저장소가 막힌 브라우저에서는 조용히 기본 크기로 간다.
       여기서 던지면 store.js 가 통째로 멈추고 화면이 아예 안 뜬다.
     ----------------------------------------------------------------- */
  try {
    var bootScale = prefs.load().fontScale;
    if (bootScale && bootScale !== 'normal' && document.documentElement) {
      document.documentElement.setAttribute('data-font', bootScale);
    }
  } catch (e) { /* 기본 크기로 간다 */ }


  /* -----------------------------------------------------------------
     지금 어디서 열렸는가 — 개발 자리인가, 배포된 자리인가 (2026-08-30)

     화면 여덟 개의 맨 아래에는 "여기부터 채우시면 됩니다" 칸이 있다.
     남은 일을 적어 둔 개발용 메모다. 그것이 **배포 주소에서 보이면
     시연 중에 "아직 안 만든 화면" 으로 읽힌다.** 그렇다고 지우면
     무엇이 남았는지를 잃는다.

     그래서 지우지 않고 **자리에 따라 감춘다.**

       <html data-env="dev">   file:// · localhost · 브랜치 미리보기
                               → 칸이 보인다 (개발할 때 봐야 하니까)
       <html data-env="live">  배포 주소 (2026-ax-ton.vercel.app)
                               → 칸이 감춰진다 (시연에서 안 보여야 하니까)

     ★ 감추는 쪽이 CSS 의 기본값이다 (app.css 의 `.todo { display: none }`).
       이 스크립트가 멈춰도 배포 주소에서는 여전히 안 보인다.
       실패해도 시연이 안전한 쪽으로 기울여 뒀다.

     ★ 브랜치 미리보기 주소에는 `-git-` 이 들어간다
       (예: 2026-ax-ton-git-develop-….vercel.app). 그것으로 갈라낸다.
     ----------------------------------------------------------------- */
  function whereAmI() {
    try {
      if (typeof location === 'undefined') return 'dev';
      if (location.protocol === 'file:') return 'dev';

      var host = String(location.hostname || '').toLowerCase();
      if (!host) return 'dev';
      if (host === 'localhost' || host === '127.0.0.1' || host === '::1') return 'dev';
      if (host.indexOf('.local') !== -1) return 'dev';
      if (host.indexOf('-git-') !== -1) return 'dev';   // Vercel 브랜치 미리보기

      return 'live';
    } catch (e) {
      return 'live';        /* 모르겠으면 감추는 쪽으로 — 시연이 우선이다 */
    }
  }

  var ENV = whereAmI();
  try {
    if (document.documentElement) document.documentElement.setAttribute('data-env', ENV);
  } catch (e) { /* 기본값(감춤)으로 간다 */ }

  var ALL = [accounts, session, setup, library, courses, progress, reports, posts,
             prefs, orders];

  /* -----------------------------------------------------------------
     전체 내보내기 / 불러오기 / 초기화

     서버가 없으니 데이터가 이 브라우저를 벗어나지 못한다.
     발표 전 백업하거나 다른 기기로 옮길 통로가 하나는 있어야 한다.
     ----------------------------------------------------------------- */

  /* ★ prefs 는 일부러 뺀다. 글자 크기와 음성 되돌림은 계정이 아니라
       "그 기기" 의 설정이다 (my.js). 옮겨 온 기기에는 그 기기의 화면과
       그 기기에 깔린 음성이 있으므로, 남의 기기 설정이 따라오면 안 된다.

     ★★ orders 는 반드시 넣는다. 여기서 빠져 있었고, 그래서
       내보내기 → 불러오기를 지나면 재교육 지시가 조용히 사라졌다.
       서버가 없어서 이 통로가 기기 사이를 옮기는 유일한 길인데,
       그 길에서 데이터가 없어지면 옮긴 사람은 없어진 줄도 모른다.
       ALL(초기화용)과 어긋나 있었던 것이 원인이라 아래 검사로 묶어 둔다. */
  var PAIRS = [
    [accounts, 'accounts'], [session, 'session'], [setup, 'setup'],
    [library, 'library'], [courses, 'courses'], [progress, 'progress'],
    [reports, 'reports'], [posts, 'posts'], [orders, 'orders']
  ];

  function exportAll() {
    var out = { v: VERSION, exportedAt: new Date().toISOString() };
    for (var i = 0; i < PAIRS.length; i++) out[PAIRS[i][1]] = PAIRS[i][0].load();
    return JSON.stringify(out, null, 2);
  }

  function importAll(text) {
    var parsed;
    try {
      parsed = JSON.parse(text);
    } catch (e) {
      return { ok: false, reason: 'JSON 형식이 아닙니다.' };
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ok: false, reason: '설정 데이터의 모양이 아닙니다.' };
    }
    for (var i = 0; i < PAIRS.length; i++) {
      if (parsed[PAIRS[i][1]] !== undefined) PAIRS[i][0].save(parsed[PAIRS[i][1]]);
    }
    return { ok: true };
  }

  /* 🆕 2026-12-08 사업장 업무 데이터만 버린다 — 서버 모드 로그아웃·사용자 전환 (심층분석 T04 · SEC-03 · C06 D-060).
     계정(accounts)·글자 크기(prefs)·로그인(session 은 Auth 가)은 그 기기의 것이라 남긴다.
     서버에서 다시 받아오는 캐시라 지워도 잃는 것이 없다 — 보내지 못한 것이 있으면 부르는 쪽이 먼저 막는다 */
  var WORKPLACE = [setup, courses, progress, posts, orders, library, reports];
  function wipeWorkplace() {
    Sync.park(Sync.owner());   // 🆕 2026-12-28 앞사람이 못 보낸 것은 떼어 둔다 (TD-24)
    for (var i = 0; i < WORKPLACE.length; i++) WORKPLACE[i].clear();
    Sync.reset();
    return true;
  }

  function resetAll() {
    for (var i = 0; i < ALL.length; i++) ALL[i].clear();
    return true;
  }

  /* 어휘를 코드로 찾는 helper — 화면마다 다시 만들지 않게 여기 둔다 */
  function findBy(list, key, value) {
    for (var i = 0; i < list.length; i++) {
      if (list[i][key] === value) return list[i];
    }
    return null;
  }
  function language(code) { return findBy(LANGUAGES, 'code', code); }
  /* 6종 → 공식 분류 → 직접 적은 것('x:글자') 순으로 찾는다 */
  function hazard(code) {
    var h = findBy(HAZARDS, 'code', code) || findBy(HAZARD_TYPES, 'code', code);
    if (h) return h;
    if (typeof code === 'string' && code.indexOf(CUSTOM_HAZARD) === 0 && code.length > CUSTOM_HAZARD.length) {
      return { code: code, label: code.slice(CUSTOM_HAZARD.length), icon: 'pencil', group: 'custom' };
    }
    return null;
  }
  function kindIcon(kindId) { return KIND_ICON[kindId] || KIND_ICON.other; }
  /** 교육에 쓸 수 있는 설비인가 — 새 흐름으로 등록한 설비는 담당자가 AI 검수를 승인해야 한다 (2026-11-16).
      review 칸이 없는 옛 설비는 이 흐름 전에 등록된 것이라 그대로 쓴다 */
  function equipmentReady(eq) { return !!eq && (!eq.review || eq.review.status === 'approved'); }
  function role(code)     { return findBy(ROLES, 'code', code); }

  /* -----------------------------------------------------------------
     문구를 언어별로 판정한다 — phraseStatus / phraseOk

     ★ 검수 상태가 문구 단위이면, 크메르어 번역 하나가 오역이어도 문구 전체가
       내려가고 네팔어·베트남어 노동자도 그 안전 지시를 함께 못 듣습니다.
       그것은 오역보다 나은 상태가 아닙니다 — 안전 지시가 조용히 사라집니다.

     그래서 언어마다 상태를 가질 수 있게 합니다.
       translations[code].status — 그 언어의 판정 (없으면 문구 전체를 따름)
       p.status                  — 문구 전체의 판정

     둘이 다르면 **엄한 쪽**을 따릅니다. 중지 > 대기 > 완료.
     한국어 원문이 아직 대기인데 번역만 완료라고 해서 쓸 수는 없고,
     문구 전체가 중지면 어느 언어로도 나가지 않아야 합니다.

     번역이 없는 언어는 판정이 아니라 "아직 없음" 입니다. 그때는 문구 전체의
     상태를 따르고, 노동자 화면은 한국어를 띄우며 "준비 중" 을 남깁니다
     (learn.js) — 조용히 숨기지 않습니다.
     ----------------------------------------------------------------- */

  var STATUS_RANK = { reviewed: 0, waiting: 1, stopped: 2 };

  function stricter(a, b) {
    var ra = STATUS_RANK[a] === undefined ? 1 : STATUS_RANK[a];
    var rb = STATUS_RANK[b] === undefined ? 1 : STATUS_RANK[b];
    return ra >= rb ? a : b;
  }

  function equipmentKind(id) { return findBy(EQUIPMENT_KINDS, 'id', id); }

  /** 설비의 종류 id — kind 가 있으면 그것, 없으면 이름으로 짐작('' = 모름). guessed 로 짐작인지 알린다 */
  function kindOf(eq) {
    if (!eq) return { id: '', guessed: false };
    if (equipmentKind(eq.kind)) return { id: eq.kind, guessed: false };
    var name = String(eq.name || '');
    for (var i = 0; i < KIND_GUESS.length; i++) if (KIND_GUESS[i][0].test(name)) return { id: KIND_GUESS[i][1], guessed: true };
    return { id: '', guessed: true };
  }

  /** 이 설비 종류에 쓸 수 있는 문구 — 분류가 그 종류이거나 「공통」인 것만. 다른 설비 문구는 섞지 않는다.
   *  🆕 2026-11-17 hazardIds(설비에 고른 위험 + AI 조사 위험)를 주면 위험 태그(p.hazards)가 겹치는 문구만.
   *  태그가 없는 문구(옛 문구·위험 무관)는 그대로 붙인다 — 태그를 안 달았다고 안전 지시가 빠지면 안 된다 */
  function phrasesFor(kindId, list, hazardIds) {
    var k = equipmentKind(kindId);
    var want = hazardIds && hazardIds.length ? hazardIds : null;
    return (list || library.load()).filter(function (p) {
      if (!(p.category === COMMON_CATEGORY || (!!k && p.category === k.label))) return false;
      if (!want || !p.hazards || !p.hazards.length) return true;
      return p.hazards.some(function (h) { return want.indexOf(h) !== -1; });
    });
  }

  function phraseStatus(phrase, lang) {
    if (!phrase) return 'stopped';

    var whole = STATUS_RANK[phrase.status] === undefined ? 'waiting' : phrase.status;
    if (!lang || lang === 'ko') return whole;

    var t = obj(phrase.translations)[lang];
    if (!t || !t.text) return whole;              // 번역이 없다 — 판정이 아니다
    if (STATUS_RANK[t.status] === undefined) return whole;

    return stricter(whole, t.status);
  }

  /* 이 언어로 안전 지시로 쓸 수 있는가.
     검수 완료가 아닌 문구는 안전 지시로 쓰지 않는다 (PRD §9.3). */
  function phraseOk(phrase, lang) {
    return phraseStatus(phrase, lang) === 'reviewed';
  }

  /* -----------------------------------------------------------------
     판정 기록 — AI 가 한 일(agent)과 사람이 한 일(judged)을 갈라 읽는다
     🆕 2026-10-31 (T6 · A02 §6.3 · FR-AD-02-09)

     ★ 두 칸은 옛 데이터에 없다. 화면이 t.agent.tries 를 직접 읽으면 그 자리에서
       터진다. 없으면 null 을 돌려주는 자리를 여기 한 곳에만 둔다.

     ★ agent 가 있는 것은 "AI 가 내놓았다" 는 뜻일 뿐 승인이 아니다.
       승인 여부는 언제나 status 로만 본다 (phraseOk).
     ----------------------------------------------------------------- */

  function translationOf(phrase, lang) {
    if (!phrase || !lang) return null;
    var t = obj(phrase.translations)[lang];
    return t && typeof t === 'object' ? t : null;
  }

  /** AI 가 이 언어에 무엇을 했나. 없으면 null (손으로 넣은 번역이거나 옛 데이터). */
  function phraseAgent(phrase, lang) {
    var t = translationOf(phrase, lang);
    var a = t && t.agent;
    if (!a || typeof a !== 'object') return null;
    return {
      tries: Number(a.tries) || 0,
      flipped: !!a.flipped,
      escalated: !!a.escalated,
      model: a.model || '',
      at: a.at || null,
      text: a.text || ''        // AI 가 내놓은 번역문 (얼려 둔 것)
    };
  }

  /** ★ 사람에게 올린 언어를 AI 번역문 그대로 승인할 수 있는가 — 없다 (FR-AD-03-14).
   *  지금 번역문이 AI 가 내놓은 것과 같으면 아직 아무도 손대지 않은 것이다.
   *  사람이 직접 고쳐 넣으면 달라지고, 그때 승인이 열린다. */
  function approvalBlocked(phrase, lang) {
    var a = phraseAgent(phrase, lang);
    if (!a || !a.escalated) return false;
    var t = translationOf(phrase, lang);
    return !!t && !!a.text && t.text === a.text;
  }

  /** 사람이 이 언어를 언제 판정했나. 없으면 null = 아직 아무도 안 봤다. */
  function phraseJudged(phrase, lang) {
    var t = translationOf(phrase, lang);
    var j = t && t.judged;
    if (!j || typeof j !== 'object' || !j.by) return null;
    return { by: j.by, at: j.at || null };
  }

  /** ★ AI 가 올렸는데 아직 사람이 안 본 것. 운영자가 먼저 볼 자리다. */
  function needsHuman(phrase, lang) {
    var a = phraseAgent(phrase, lang);
    return !!a && a.escalated && !phraseJudged(phrase, lang);
  }

  /* 이 문구가 중지된 언어들. 화면에 "무엇이 왜 빠졌는지" 를 적을 때 쓴다. */
  function stoppedLangs(phrase) {
    if (!phrase) return [];
    var t = obj(phrase.translations);
    return Object.keys(t).filter(function (code) {
      return t[code] && t[code].status === 'stopped';
    });
  }

  /* -----------------------------------------------------------------
     문항을 노동자의 언어로 읽는다 — qtext / qhas

     ★ 화면에서 q.i18n[lang] 을 직접 뒤지지 마세요. 이유가 하나 있습니다.

     answer 는 options 의 인덱스입니다. 번역 배열의 길이나 순서가 한국어와
     다르면 정답이 엉뚱한 선택지를 가리킵니다. 안전교육에서 정답이 어긋나면
     틀린 작업을 맞다고 가르치게 됩니다.

     그래서 "길이가 다르면 한국어로 되돌린다" 는 검사를 여기 한 곳에만 둡니다.
     화면마다 흩어 놓으면 언젠가 한 곳이 빠지고, 빠진 것을 눈으로 찾을 수 없습니다.

     되돌리는 규칙 — 어긋나면 그 필드만 한국어로:
       lang 이 없거나 'ko'                  → 한국어
       i18n[lang][field] 가 없음            → 한국어
       문자열이어야 하는데 아니거나 빈 값   → 한국어
       배열인데 길이가 한국어와 다름        → 한국어 배열 전체
       pairs 인데 각 줄이 두 칸이 아님      → 한국어 pairs
     ----------------------------------------------------------------- */

  var Q_ARRAY_FIELDS = { options: true, results: true, pairs: true };

  function qtext(q, lang, field) {
    var ko = q ? q[field] : undefined;
    if (!q || !lang || lang === 'ko') return ko;

    var pack = obj(q.i18n)[lang];
    if (!pack) return ko;

    var val = pack[field];
    if (val === undefined || val === null) return ko;

    if (!Q_ARRAY_FIELDS[field]) {
      // 문자열 필드 — prompt · why
      if (typeof val !== 'string' || !val.trim()) return ko;
      return val;
    }

    // 배열 필드 — options · results · pairs
    if (!Array.isArray(val) || !Array.isArray(ko)) return ko;
    if (val.length !== ko.length) return ko;          // ★ 정답 인덱스가 어긋난다

    if (field === 'pairs') {
      // pairs 는 [['작업', '보호구'], ...] 두 칸짜리 줄의 배열이다
      var shapeOk = val.every(function (row) {
        return Array.isArray(row) && row.length === 2 &&
          typeof row[0] === 'string' && typeof row[1] === 'string' &&
          row[0].trim() && row[1].trim();
      });
      return shapeOk ? val : ko;
    }

    // 한 칸이라도 비어 있으면 그 배열은 못 쓴다 — 빈 선택지가 화면에 나간다
    var allFilled = val.every(function (s) { return typeof s === 'string' && s.trim(); });
    return allFilled ? val : ko;
  }

  /* 이 문항이 그 언어로 "온전히" 나오는가.

     없으면 화면이 "내 언어 번역 준비 중" 을 띄웁니다 —
     번역이 없는 것을 조용히 숨기지 않습니다 (기능3 의 같은 원칙).

     ★ 문구만 번역되고 선택지가 한국어로 되돌아간 경우도 false 입니다.
       그 경우 노동자는 문항은 읽히는데 선택지는 못 읽는 화면을 봅니다.
       배지가 없으면 그 사실이 아무 데도 남지 않습니다.

     보는 것은 "문항을 풀기 위해 읽어야 하는" 세 필드입니다.
     results 와 why 는 답한 뒤의 설명이라 여기서 보지 않습니다 — 없으면
     한국어로 내려가고 음성은 UI.speak 이 한국어로 읽어 줍니다. */

  var Q_ASK_FIELDS = ['prompt', 'options', 'pairs'];

  function qhas(q, lang) {
    if (!q || !lang || lang === 'ko') return true;
    if (!obj(q.i18n)[lang]) return false;

    for (var i = 0; i < Q_ASK_FIELDS.length; i++) {
      var f = Q_ASK_FIELDS[i];
      if (q[f] === undefined || q[f] === null) continue;   // 이 유형에 없는 필드
      if (qtext(q, lang, f) === q[f]) return false;        // 한국어로 되돌아갔다
    }
    return true;
  }

  return {
    // 어휘
    LANGUAGES: LANGUAGES, HAZARDS: HAZARDS, ICONS: ICONS,
    HAZARD_TYPES: HAZARD_TYPES, HAZARD_GROUPS: HAZARD_GROUPS, customHazard: customHazard, kindIcon: kindIcon, equipmentReady: equipmentReady,
    EQUIPMENT_KINDS: EQUIPMENT_KINDS, COMMON_CATEGORY: COMMON_CATEGORY,
    equipmentKind: equipmentKind, kindOf: kindOf, phrasesFor: phrasesFor,
    SIZE_BANDS: SIZE_BANDS, ROLES: ROLES, PHRASE_STATUS: PHRASE_STATUS,
    language: language, hazard: hazard, role: role, findBy: findBy,

    // 문항을 노동자의 언어로 읽는 통로 (화면에서 q.i18n 을 직접 뒤지지 않는다)
    qtext: qtext, qhas: qhas,

    // 문구를 언어별로 판정하는 통로 (화면에서 p.status 를 직접 보지 않는다)
    phraseStatus: phraseStatus, phraseOk: phraseOk, stoppedLangs: stoppedLangs,
    phraseAgent: phraseAgent, phraseJudged: phraseJudged, needsHuman: needsHuman,
    approvalBlocked: approvalBlocked,

    // 저장소 8개
    accounts: accounts, session: session, setup: setup, library: library,
    courses: courses, progress: progress, reports: reports, posts: posts,
    prefs: prefs, orders: orders, FONT_SCALES: FONT_SCALES,
    env: ENV, isDev: ENV === 'dev',
    VOICE_FALLBACKS: VOICE_FALLBACKS,
    orderOpen: orderOpen, askedQuestion: askedQuestion,

    // 서버 모드 (T12) — 화면은 Sync.onChange 로 "다시 그려야 한다" 만 받는다
    sync: Sync,

    // 공통
    uid: uid, available: available,
    exportAll: exportAll, importAll: importAll, resetAll: resetAll, wipeWorkplace: wipeWorkplace
  };
})();
