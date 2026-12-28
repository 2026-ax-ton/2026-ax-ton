/* ===================================================================
   auth.js — 로그인 · 세션 · 화면 가드

   ★ 2026-11-01 (T11) — 길이 둘이 됐다.

     ① 서버 모드 (https + net.js 가 실려 있을 때)
        진짜 로그인이다. 비밀번호는 서버에서 scrypt 로 해시해 저장하고,
        브라우저에는 **토큰만** 온다. 토큰은 sessionStorage 에 둔다 —
        탭을 닫으면 로그아웃이다 (공용 폰 대응, A02 §14.3).

     ② 로컬 모드 (file:// · 서버에 닿지 못할 때)
        목업이다. 🆕 2026-12-07 (심층분석 T01 · SEC-02 · C06 D-059)
        · 이 기기에서 만든 계정은 비밀번호 원문 대신 **소금 친 SHA-256** 만 남긴다
        · 원문이 남는 것은 시연 계정(demo: true, 비밀번호 1234 — 화면에 적힌 공개 값)뿐이다
        · ★ 배포 주소(서버 모드)에서는 시연 계정으로 들어갈 수 없고, 이 기기 가입도 없다
        **이 길을 없애지 않는다** — 현장 시연은 제출 HTML 더블클릭이고(C08 §7),
        서버가 죽어도 교육은 계속돼야 한다 (C05 원칙 2).

   ★ 화면 가드는 두 모드에서 똑같이 동기로 돈다. 11개 화면은 고치지 않았다.

   쓰는 곳
     로그인 화면      Auth.login(userId, pw)            ← 로컬
                      Auth.loginServer(id, pw, done)    ← 서버 (net.js 필요)
     회원가입 화면    Auth.signup({...}) · Auth.signupServer({...}, done)
     나머지 모든 화면 Auth.require('worker')   ← <head> 에서 한 줄

   store.js 가 먼저 읽혀 있어야 한다. 서버 모드는 net.js 도 필요하다.
   =================================================================== */

var Auth = (function () {
  'use strict';

  /* ── 서버 모드 (T11) ──────────────────────────────────────────────

     토큰과 사용자 정보는 **sessionStorage** 에 둔다 (localStorage 가 아니다).
     공용 폰에서 탭을 닫으면 다음 사람에게 남지 않아야 한다 (A02 §14.3).
     저장 키를 Store 10개 키에 더하지 않는 이유도 같다 — 저 키들은 남는 데이터고
     이것은 **이 탭에서만 사는 값**이다. */

  var TOKEN_KEY = 'safety.token.v1';
  var USER_KEY = 'safety.user.v1';

  /** 서버를 부를 수 있는 자리인가. 셋이 다 맞아야 한다.
      ① net.js 가 실려 있다 (노동자 화면 6개에는 없다 — 요청 0건이 사실이려면)
      ② 부를 수단이 있다 (아주 오래된 인앱 브라우저에는 fetch 가 없다)
      ③ https 다 (file:// 시연은 로컬 모드다, A02 §14.5) */
  function canServer() {
    return typeof Net !== 'undefined' && Net.available()
      && typeof location !== 'undefined' && location.protocol === 'https:';
  }

  function token() {
    try { return sessionStorage.getItem(TOKEN_KEY) || ''; } catch (e) { return ''; }
  }

  function serverUser() {
    try {
      var raw = sessionStorage.getItem(USER_KEY);
      var u = raw ? JSON.parse(raw) : null;
      return (u && u.userId && u.role) ? u : null;
    } catch (e) { return null; }
  }

  /* ★ 서버로 로그인하면 **이 기기에 남는 자리(Store.session)에는 아무것도 쓰지 않는다.**
     탭을 닫으면 sessionStorage 가 사라지고, 그러면 로그인도 사라진다 —
     공용 폰에서 다음 사람이 앞 사람 화면으로 들어가지 못한다 (A02 §14.3).
     화면 가드가 이것을 보는 것은 current() 가 서버 쪽을 먼저 보기 때문이다.
     (Store.session 을 읽는 곳은 이 파일뿐이라 11개 화면은 고치지 않았다.) */
  function keepServer(tok, user) {
    try {
      sessionStorage.setItem(TOKEN_KEY, tok);
      sessionStorage.setItem(USER_KEY, JSON.stringify(user));
    } catch (e) { return false; }
    return true;
  }

  /** 🆕 2026-11-23 화면 언어 바꾸기 — 이 기기 계정과, 서버로 로그인했으면 그 사용자 정보에도.
   *  예전에는 이 기기 계정만 고쳐서 서버 로그인 중에는 언어 칸을 바꿔도 화면이 그대로였다 */
  function setLang(code) {
    var u = current();
    if (!u) return { ok: false };
    var r = Store.accounts.update(function (list) {
      for (var i = 0; i < list.length; i++) if (list[i] && list[i].userId === u.userId) list[i].lang = code;
    });
    var su = serverUser();
    if (token() && su) {
      su.lang = code;
      try { sessionStorage.setItem(USER_KEY, JSON.stringify(su)); } catch (e) { return { ok: false }; }
      return { ok: true };
    }
    return r;
  }

  function dropServer() {
    try {
      sessionStorage.removeItem(TOKEN_KEY);
      sessionStorage.removeItem(USER_KEY);
    } catch (e) { /* 저장이 막힌 브라우저 — 어차피 넣지도 못했다 */ }
  }

  /* 이 페이지가 src/ 에서 몇 칸 안에 있는지.
     worker/home.html 은 한 칸 안이라 로그인 화면이 ../index.html 이다.
     절대경로(/index.html)를 쓰면 file:// 로 열었을 때 깨진다. */
  function baseDir() {
    var path = location.pathname;
    return (/\/(worker|admin)\//.test(path)) ? '../' : '';
  }

  function current() {
    /* 서버 모드가 먼저다. 토큰이 있으면 그 사람이 로그인한 사람이다.
       ★ 동기로 돈다 — 화면 가드가 기다릴 수 없기 때문이다 (A02 §14.5). */
    var su = serverUser();
    if (token() && su) return su;

    var s = Store.session.load();
    if (!s.userId || !s.role) return null;

    /* 🆕 2026-11-23 배포 주소(서버를 부를 수 있는 곳)에서는 이 기기 로그인을 **서버에 닿지 못했을 때 들어온 것만** 믿는다.
       예전 이 기기 로그인이 남아 있으면 새 탭마다 서버 없이(동기화 꺼짐) 돌아 서버의 교육·영상이 안 보였다 (2026-11-23 겪음).
       그때는 다시 로그인하게 한다 — 로그인 화면이 서버로 들어간다 */
    if (canServer() && !s.offline) return null;

    // 세션에 남아 있어도 계정이 지워졌으면 로그인 상태가 아니다
    var acc = Store.findBy(Store.accounts.load(), 'userId', s.userId);
    if (!acc) return null;

    return {
      userId: acc.userId,
      role: acc.role,
      name: acc.name || '',
      title: acc.title || '',
      siteName: acc.siteName || '',
      lang: acc.lang || '',
      processId: acc.processId || ''
    };
  }

  /* ── 이 기기 계정의 비밀번호 (T01) ────────────────────────────────
     화면 가드가 동기라 crypto.subtle(비동기) 대신 작은 SHA-256 을 둔다.
     ponytail: 짧은 비밀번호는 기기를 손에 쥔 사람이 무차별 대입으로 풀 수 있다 —
     목적은 「원문이 그대로 보이지 않게」 까지다. 진짜 계정은 서버 scrypt (A02 §14.3). */
  function sha256(str) {
    var s = unescape(encodeURIComponent(str));
    var K = [], H = [], i, j;
    function frac(x) { return ((x - Math.floor(x)) * 4294967296) | 0; }
    for (var n = 2, c = 0; c < 64; n++) {
      var prime = true;
      for (j = 2; j * j <= n; j++) if (n % j === 0) { prime = false; break; }
      if (prime) { if (c < 8) H[c] = frac(Math.pow(n, 1 / 2)); K[c++] = frac(Math.pow(n, 1 / 3)); }
    }
    var bytes = [];
    for (i = 0; i < s.length; i++) bytes.push(s.charCodeAt(i));
    var bitLen = bytes.length * 8;
    bytes.push(0x80);
    while (bytes.length % 64 !== 56) bytes.push(0);
    for (i = 7; i >= 0; i--) bytes.push(i > 3 ? 0 : (bitLen >>> (i * 8)) & 255);
    function rotr(x, k) { return (x >>> k) | (x << (32 - k)); }
    for (i = 0; i < bytes.length; i += 64) {
      var w = [], a = H[0], b = H[1], cc = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
      for (j = 0; j < 64; j++) {
        if (j < 16) w[j] = (bytes[i + j * 4] << 24) | (bytes[i + j * 4 + 1] << 16) | (bytes[i + j * 4 + 2] << 8) | bytes[i + j * 4 + 3];
        else {
          var s0 = rotr(w[j - 15], 7) ^ rotr(w[j - 15], 18) ^ (w[j - 15] >>> 3);
          var s1 = rotr(w[j - 2], 17) ^ rotr(w[j - 2], 19) ^ (w[j - 2] >>> 10);
          w[j] = (w[j - 16] + s0 + w[j - 7] + s1) | 0;
        }
        var t1 = (h + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + K[j] + w[j]) | 0;
        var t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & cc) ^ (b & cc))) | 0;
        h = g; g = f; f = e; e = (d + t1) | 0; d = cc; cc = b; b = a; a = (t1 + t2) | 0;
      }
      H[0] = (H[0] + a) | 0; H[1] = (H[1] + b) | 0; H[2] = (H[2] + cc) | 0; H[3] = (H[3] + d) | 0;
      H[4] = (H[4] + e) | 0; H[5] = (H[5] + f) | 0; H[6] = (H[6] + g) | 0; H[7] = (H[7] + h) | 0;
    }
    return H.map(function (x) { return ('00000000' + (x >>> 0).toString(16)).slice(-8); }).join('');
  }

  function newSalt() {
    var out = '';
    var c = (typeof crypto !== 'undefined' && crypto.getRandomValues) ? crypto.getRandomValues(new Uint8Array(8)) : null;
    for (var i = 0; i < 8; i++) out += ('0' + (c ? c[i] : Math.floor(Math.random() * 256)).toString(16)).slice(-2);
    return out;
  }

  function hashPw(pw, salt) { return 'sha256:' + salt + ':' + sha256(salt + ':' + pw); }

  function pwMatches(acc, pw) {
    if (acc.pwHash) {
      var parts = String(acc.pwHash).split(':');
      return parts.length === 3 && hashPw(pw, parts[1]) === acc.pwHash;
    }
    return typeof acc.pw === 'string' && acc.pw === pw;
  }

  function signup(input) {
    var userId = (input.userId || '').trim();
    var pw = input.pw || '';
    var role = input.role || '';

    if (!userId) return { ok: false, reason: '아이디를 입력해 주세요.' };
    if (!pw) return { ok: false, reason: '비밀번호를 입력해 주세요.' };
    if (!Store.role(role)) return { ok: false, reason: '역할을 골라 주세요.' };
    /* ★ 배포 주소에서는 이 기기에만 있는 계정을 만들지 않는다 — 진짜 계정은 서버에만 (T01) */
    if (canServer()) return { ok: false, reason: '이 주소에서는 서버에만 가입할 수 있습니다. 서버에 닿을 때 다시 시도해 주세요.' };

    var list = Store.accounts.load();
    if (Store.findBy(list, 'userId', userId)) {
      return { ok: false, reason: '이미 있는 아이디입니다.' };
    }

    var account = {
      userId: userId,
      pwHash: hashPw(pw, newSalt()),   // ★ 원문은 남기지 않는다 (T01 · SEC-02)
      role: role,
      name: (input.name || '').trim(),
      title: input.title || '',
      siteName: (input.siteName || '').trim(),
      lang: input.lang || '',
      processId: input.processId || ''
    };

    list.push(account);
    if (!Store.accounts.save(list)) {
      return { ok: false, reason: '이 브라우저에 저장할 수 없습니다.' };
    }
    return { ok: true, account: account };
  }

  /* 시연 계정의 공개 비밀번호 (seed.js · CLAUDE.md 확인 방법) — 배포 주소에서는 받지 않는다 */
  var DEMO_PW = '1234';

  function login(userId, pw, opts) {
    userId = (userId || '').trim();
    var acc = Store.findBy(Store.accounts.load(), 'userId', userId);

    // 아이디가 없는 경우와 비밀번호가 틀린 경우를 구분해서 알려 주지 않는다.
    // 목업이라도 "그 아이디는 있다"를 흘리는 화면을 만들어 두면 그대로 굳는다.
    if (!acc || !pwMatches(acc, pw)) {
      return { ok: false, reason: '아이디 또는 비밀번호가 맞지 않습니다.' };
    }
    /* ★ 배포 주소에서는 시연 계정(비밀번호가 공개된 1234)으로 들어가지 못한다 (T01).
       서버에 닿지 못할 때 이 기기 계정으로 넘어가는 길이 시연 관리자 계정의 뒷문이 되지 않게.
       🆕 2026-12-15 (Step 5 점검) 공개된 시연 비밀번호(1234)도 막는다 — T01 전에 이 주소에서 채운
       예시 계정에는 demo 표시가 없다. 그 밖의 옛 계정은 서버가 아플 때 교육을 이어 가는 길이라 그대로 둔다 */
    if ((acc.demo || pw === DEMO_PW) && canServer()) {
      return { ok: false, reason: '이 주소에서는 시연 계정을 쓸 수 없습니다. 서버 계정으로 로그인해 주세요.' };
    }
    /* 옛 계정(원문 비밀번호)은 맞게 들어온 김에 해시로 바꿔 둔다. 시연 계정은 공개 값이라 그대로 */
    if (acc.pw && !acc.demo) {
      Store.accounts.update(function (list) {
        var a = Store.findBy(list, 'userId', acc.userId);
        if (a) { a.pwHash = hashPw(pw, newSalt()); delete a.pw; }
      });
    }

    var ok = Store.session.save({
      userId: acc.userId,
      role: acc.role,
      at: new Date().toISOString(),
      offline: !!(opts && opts.offline)
    });
    if (!ok) return { ok: false, reason: '이 브라우저에 로그인 상태를 저장할 수 없습니다.' };

    return { ok: true, account: acc, landing: Store.role(acc.role).landing };
  }

  /* ★ 로그아웃은 실패하면 안 된다 (공용 폰).
     서버에 알리는 것은 할 수 있으면 하고, 못 해도 이 기기의 토큰은 반드시 버린다.
     서버에 남은 세션은 만료(12시간)나 다음 로그인 때 정리된다. */
  /* 🆕 2026-12-08 ★ 서버 모드에서는 로그아웃할 때 그 사업장 업무 데이터를 이 기기에서 지운다
     (심층분석 T04 · SEC-03 · C06 D-060). 공용 폰에서 다음 사람이 앞사람 사업장 자료를 보지 않게.
       ① 보낼 대기열을 먼저 비운다 (토큰이 있을 때 — 그래서 토큰은 맨 나중에 버린다)
       ② 다 보냈으면 지운다. 못 보냈으면 지우지 않는다 — 기록을 잃지 않는다. 같은 사람이 다시 들어오면 올라간다
       ③ 다른 사람이 서버로 들어오면 그때 앞사람 것을 지운다 (finishServer)
     file:// · 로컬 모드는 이 기기 저장소가 원본이라 지우지 않는다 (시연, C08 §7).
     돌려주는 값: 이 기기에 남은 보내지 못한 건수 (Promise) */
  function endSession() {
    var tok = token();
    var server = !!(tok && canServer());
    function drop() {
      dropServer();
      Store.session.clear();
      /* 이 기기에 받아 둔 교육 그림(공장 내부 사진)도 버린다 — 다음 사람이 보지 않게 */
      if (typeof Net !== 'undefined' && Net.clearMedia) Net.clearMedia();
    }
    /* 로컬 모드는 기다릴 것이 없다 — 곧바로 (공용 폰: 다음 사람이 한 틈도 이어받지 않게) */
    if (!server || !Store.sync || !Store.sync.flush) { drop(); return Promise.resolve(0); }
    return Store.sync.flush(5000).then(function (left) {
      Net.post('/api/auth/logout', {}, { token: tok, timeoutMs: 3000 });
      drop();
      if (!left) Store.wipeWorkplace();
      return left;
    });
  }

  function logout() {
    endSession().then(function (left) {
      var go = function () { location.href = baseDir() + 'index.html'; };
      if (!left) { go(); return; }
      /* 못 보낸 것이 남았다 — 숨기지 않는다. 그 사람 언어로 (sync.offline) */
      if (typeof UI !== 'undefined' && UI.toast && typeof I18N !== 'undefined') UI.toast(I18N.t('sync.offline'));
      setTimeout(go, 1500);
    });
  }

  /* 로그인 후 역할에 맞는 화면으로 보낸다 */
  function go(role) {
    var r = Store.role(role);
    location.href = baseDir() + (r ? r.landing : 'index.html');
  }

  /* -----------------------------------------------------------------
     화면 가드 — 모든 페이지가 <head> 에서 한 번 부른다

       <script src="../assets/store.js"></script>
       <script src="../assets/auth.js"></script>
       <script>Auth.require('worker');</script>

     allowed 는 문자열 하나 또는 배열.
     세션이 없으면 로그인으로, 역할이 다르면 자기 자리로 돌려보낸다.
     ----------------------------------------------------------------- */
  /* 지금 화면의 "worker/xxx.html?..." 부분. 로그인 뒤 돌아올 자리다 (D1). */
  function wantedPath() {
    var m = /\/((?:worker|admin)\/[a-z0-9-]+\.html)$/i.exec(location.pathname || '');
    if (!m) return '';
    return m[1] + (location.search || '');
  }

  /* 로그인 화면이 받은 ?next= 를 검사한다.

     ★ 넘어온 값을 그대로 믿고 보내면 링크 하나로 아무 데나 보낼 수 있게 된다.
       우리 화면 경로 모양만 받는다. */
  function safeNext(raw) {
    var value = String(raw || '');
    if (!value) return '';
    if (value.indexOf('//') !== -1 || value.indexOf('\\') !== -1 ||
        value.indexOf('..') !== -1 || value.indexOf(':') !== -1) return '';
    if (!/^(worker|admin)\/[a-z0-9-]+\.html(\?[A-Za-z0-9=&%._-]*)?$/.test(value)) return '';
    return value;
  }

  /* 그 역할이 갈 수 있는 자리면 돌려주고, 아니면 빈 문자열.
     빈 문자열이면 부르는 쪽이 그 역할의 첫 화면으로 보낸다. */
  function nextFor(role, raw) {
    var value = safeNext(raw);
    if (!value) return '';
    var area = value.split('/')[0];
    if (role === 'worker') return area === 'worker' ? value : '';
    return area === 'admin' ? value : '';
  }

  /* 로그인이 안 돼 있을 때 갈 곳.

     ★ 어디로 가려던 것인지 함께 넘긴다 (D1).
       설비 앞 QR 을 찍은 사람은 로그인이 안 돼 있을 수 있다.
       그냥 로그인으로 보내면 어느 교육을 찍었는지가 사라지고,
       QR 은 그냥 "로그인 화면으로 가는 그림" 이 된다. */
  function loginUrl() {
    var here = wantedPath();
    return baseDir() + 'index.html' +
      (here ? '?next=' + encodeURIComponent(here) : '');
  }

  function require(allowed) {
    var user = current();

    if (!user) {
      location.replace(loginUrl());
      return null;
    }

    var list = Array.isArray(allowed) ? allowed : [allowed];
    if (list.indexOf(user.role) === -1) {
      // 로그인은 했는데 남의 화면에 들어온 경우. 로그인으로 튕기면 왜 튕겼는지 모른다.
      // 자기 역할의 첫 화면으로 보낸다.
      location.replace(baseDir() + Store.role(user.role).landing);
      return null;
    }

    return user;
  }

  /* ── 서버 모드 호출 (T11) ─────────────────────────────────────────
     done(result) 로 알린다. result 는 로컬 모드와 같은 모양이다:
       { ok: true, account, landing } · { ok: false, reason, code }
     code 가 'offline' 이면 **서버에 닿지 못한 것**이라 부르는 쪽이
     로컬 모드로 이어갈 수 있다 (C05 원칙 2 — 기존 길을 없애지 않는다). */

  function landingFor(role) {
    var r = Store.role(role);
    return r ? r.landing : 'index.html';
  }

  function finishServer(r, done) {
    if (r.failed) {
      done({ ok: false, code: 'offline', reason: '서버에 닿지 못했습니다.' });
      return;
    }
    if (!r.ok) {
      var code = (r.data && r.data.error) ? String(r.data.error) : 'error';
      /* ★ 사람이 고칠 수 없는 이유는 전부 '닿지 못함' 으로 본다 —
         서버 설정이 덜 됐거나(config) DB가 아프면(db) 사람 탓이 아니다.
         그것으로 교육을 멈추면, 설정 실수 하나가 현장 교육을 멈춘다 (C06 D-031).
         ★ 반대로 401·423(틀림·잠김)은 여기 넣지 않는다 — 넣으면 목업 뒷문이 된다. */
      var cannotFix = (code === 'config' || code === 'db');
      done({
        ok: false,
        code: cannotFix ? 'offline' : code,
        reason: (r.data && r.data.message) ? String(r.data.message) : '로그인하지 못했습니다.'
      });
      return;
    }
    var user = r.data.user;
    /* 🆕 2026-12-08 ★ 사람이 바뀌었으면 앞사람 사업장 자료와 보낼 대기열을 먼저 버린다 (T04).
       남겨 두면 앞사람의 대기열이 **새 사람 토큰으로** 올라가 다른 사업장에 섞인다 */
    if (user && Store.sync && Store.sync.owner) {
      var before = Store.sync.owner();
      if (before && before !== user.userId) Store.wipeWorkplace();
    }
    if (!user || !keepServer(r.data.token, user)) {
      done({ ok: false, code: 'offline', reason: '이 브라우저에 로그인 상태를 저장할 수 없습니다.' });
      return;
    }
    if (Store.sync && Store.sync.setOwner) Store.sync.setOwner(user.userId);
    /* 🆕 2026-12-28 이 사람이 전에 못 보내고 떼어 둔 것이 있으면 되살려 보낸다 (TD-24) */
    if (Store.sync && Store.sync.unpark) Store.sync.unpark(user.userId);
    done({ ok: true, account: user, landing: landingFor(user.role), joinCode: r.data.joinCode });
  }

  function loginServer(userId, pw, done) {
    if (!canServer()) { done({ ok: false, code: 'offline', reason: '서버를 부를 수 없습니다.' }); return; }
    Net.post('/api/auth/login', { userId: (userId || '').trim(), pw: pw || '' })
      .then(function (r) { finishServer(r, done); });
  }

  /** 노동자 가입 — 담당자에게 받은 가입 코드가 필요하다. */
  function signupServer(input, done) {
    if (!canServer()) { done({ ok: false, code: 'offline', reason: '서버를 부를 수 없습니다.' }); return; }
    Net.post('/api/auth/signup', {
      joinCode: input.joinCode, userId: input.userId, pw: input.pw,
      lang: input.lang, processId: input.processId, name: input.name
    }).then(function (r) { finishServer(r, done); });
  }

  /** 사업장 등록 — 담당자 계정이 함께 생기고 가입 코드를 받는다. */
  function signupWorkplaceServer(input, done) {
    if (!canServer()) { done({ ok: false, code: 'offline', reason: '서버를 부를 수 없습니다.' }); return; }
    Net.post('/api/auth/signup-workplace', {
      siteName: input.siteName, sizeBand: input.sizeBand,
      userId: input.userId, pw: input.pw, name: input.name, title: input.title
    }).then(function (r) { finishServer(r, done); });
  }

  return {
    current: current,
    signup: signup,
    login: login,
    canServer: canServer,
    token: token,
    setLang: setLang,
    loginServer: loginServer,
    signupServer: signupServer,
    signupWorkplaceServer: signupWorkplaceServer,
    logout: logout,
    endSession: endSession,
    go: go,
    require: require,
    baseDir: baseDir,
    nextFor: nextFor,
    safeNext: safeNext,
    wantedPath: wantedPath,
    loginUrl: loginUrl
  };
})();
