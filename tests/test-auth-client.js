/* 화면 쪽 로그인 — 서버 모드와 로컬 모드 (T11 · TK-3-02).

   ★ 실제 서버를 부르지 않는다. **가짜 fetch** 를 끼운다.

   이 묶음이 지키는 것
     1. ★ 서버가 "아이디·비밀번호가 틀렸다" 고 하면 **목업으로 새지 않는다**
        (여기가 새면 목업 비밀번호로 들어가지는 뒷문이 생긴다)
     2. 서버에 닿지 못했을 때만 이 기기 계정으로 이어간다 — 그리고 그렇다고 적는다
     3. 토큰은 sessionStorage 에만, 주소가 아니라 헤더로 보낸다
     4. 탭을 닫아 토큰이 사라지면 화면 가드가 막는다 (공용 폰)
     5. 노동자 화면 6개는 서버를 부를 수단(net.js)조차 싣지 않는다

   케이스: D07 STC-E25-024 ~ STC-E25-027
   근거:   A02 §14.3·§14.5 · PRD-CM-01 · C05 원칙 2 (기존 길을 없애지 않는다) */

const { boot, ok, eq, has, report, SRC } = require('./harness');
const fs = require('fs');
const path = require('path');

/** 가짜 fetch 를 끼운다. plan 은 부를 때마다 하나씩 꺼내 쓴다. */
function fakeFetch(win, plan) {
  const calls = [];
  win.fetch = function (url, opts) {
    calls.push({ url: String(url), opts: opts || {} });
    const r = plan.shift() || { status: 200, body: {} };
    if (r.dead) return Promise.reject(new Error('닿지 못함'));
    return Promise.resolve({
      ok: r.status >= 200 && r.status < 300,
      status: r.status,
      json: () => Promise.resolve(r.body),
    });
  };
  return calls;
}

/** 로그인 화면을 띄운다. plan 이 없으면 fetch 가 없는 것처럼(로컬 모드) 둔다. */
function openLogin(plan) {
  let calls = null;
  const t = boot('index.html', {
    page: 'assets/login.js',          // shimLocation — 어디로 갔는지 t.nav 에 담긴다
    before: (win) => { if (plan) calls = fakeFetch(win, plan); },
  });
  t.calls = calls;
  return t;
}

const tick = () => new Promise((r) => setTimeout(r, 0));

/** 이 기기에만 있는 (시연이 아닌) 옛 계정 하나 — 원문 비밀번호로 저장돼 있던 것 */
function addLocal(t) {
  t.win.Store.accounts.update((list) => {
    list.push({ userId: 'W-LOCAL-01', pw: '5678', role: 'worker', name: '', title: '', siteName: '대성정밀', lang: 'km', processId: 'p-press' });
  });
}

const USER = {
  userId: 'W-4821-07', role: 'worker', name: '', title: '',
  siteName: '대성정밀', lang: 'km', processId: 'p-press',
};

(async () => {
  /* =================================================================
     1. 서버 로그인이 되면 토큰을 들고 들어간다
     ================================================================= */
  {
    const t = openLogin([{ status: 200, body: { token: 'T'.repeat(64), user: USER } }]);

    ok('서버를 부를 수 있는 자리다 (https + net.js + fetch)', t.win.Auth.canServer());

    t.$('login-id').value = 'W-4821-07';
    t.$('login-pw').value = '비밀번호';
    t.$('form-login').dispatchEvent(new t.win.Event('submit'));
    await tick();

    eq('서버를 한 번 불렀다', t.calls.length, 1);
    eq('부른 곳은 같은 출처 /api/auth/login 이다', t.calls[0].url, '/api/auth/login');
    eq('POST 로 보낸다', t.calls[0].opts.method, 'POST');

    const sent = JSON.parse(t.calls[0].opts.body);
    eq('아이디를 보낸다', sent.userId, 'W-4821-07');
    ok('★ 주소에 비밀번호·아이디가 붙지 않는다', t.calls[0].url.indexOf('W-4821') === -1);

    eq('★ 토큰은 sessionStorage 에 둔다 (탭을 닫으면 사라진다)',
      t.win.sessionStorage.getItem('safety.token.v1'), 'T'.repeat(64));
    eq('★ localStorage 에는 토큰을 두지 않는다',
      t.win.localStorage.getItem('safety.token.v1'), null);

    /* ★ 공용 폰 — 서버 로그인은 이 기기에 남는 자리에 아무것도 쓰지 않는다.
       탭을 닫으면 sessionStorage 와 함께 로그인도 사라진다. */
    eq('★ 이 기기에 남는 세션에는 아무것도 쓰지 않는다',
      t.win.Store.session.load().userId, '');

    const me = t.win.Auth.current();
    eq('지금 사람은 서버가 알려 준 사람이다', me.userId, 'W-4821-07');
    eq('사업장 이름도 서버에서 온다', me.siteName, '대성정밀');

    eq('자기 첫 화면으로 간다', t.nav[t.nav.length - 1], 'worker/home.html');
  }

  /* =================================================================
     2. ★★ 서버가 거절하면 목업으로 새지 않는다
     ================================================================= */
  {
    const t = openLogin([{ status: 401, body: { error: 'bad_login', message: '아이디 또는 비밀번호가 맞지 않습니다.' } }]);

    /* 이 기기에는 예시 계정(비밀번호 1234)이 들어 있다.
       서버가 거절했는데 여기로 새면, 서버 계정을 모르는 사람도 1234 로 들어간다. */
    ok('이 기기에는 예시 계정이 있다', t.win.Store.accounts.load().length > 0);

    t.$('login-id').value = 'W-4821-07';
    t.$('login-pw').value = '1234';
    t.$('form-login').dispatchEvent(new t.win.Event('submit'));
    await tick();

    eq('★★ 서버가 거절하면 들어가지 못한다 (목업 뒷문이 없다)', t.nav.length, 0);
    eq('서버가 한 말을 그대로 보여 준다', t.$('login-error').textContent,
      '아이디 또는 비밀번호가 맞지 않습니다.');
    eq('토큰도 생기지 않는다', t.win.sessionStorage.getItem('safety.token.v1'), null);
    ok('세션도 남지 않는다', !t.win.Store.session.load().userId);
  }

  {
    /* 잠긴 계정도 마찬가지다 — 기다리면 풀린다는 것을 알려 준다 */
    const t = openLogin([{ status: 423, body: { error: 'locked', message: '여러 번 틀려서 잠겼습니다. 잠시 뒤 다시 시도해 주세요.' } }]);
    t.$('login-id').value = 'W-4821-07';
    t.$('login-pw').value = '1234';
    t.$('form-login').dispatchEvent(new t.win.Event('submit'));
    await tick();

    eq('잠긴 동안에는 들어가지 못한다', t.nav.length, 0);
    has('기다리면 풀린다고 알려 준다', t.$('login-error').textContent, '잠시 뒤');
  }

  /* =================================================================
     3. 서버에 닿지 못하면 이 기기로 이어간다 — 그리고 그렇다고 적는다
     ================================================================= */
  {
    const t = openLogin([{ dead: true }]);

    addLocal(t);
    t.$('login-id').value = 'W-LOCAL-01';
    t.$('login-pw').value = '5678';          // 이 기기 계정 (시연 계정이 아니다 — T01)
    t.$('form-login').dispatchEvent(new t.win.Event('submit'));
    await tick();

    eq('★ 교육이 멈추지 않는다 — 이 기기 계정으로 들어간다', t.nav[t.nav.length - 1], 'worker/home.html');
    ok('★ 어느 길로 들어왔는지 숨기지 않는다', !t.$('login-mode').hidden);
    has('이 기기 계정으로 확인했다고 적는다', t.$('login-mode').textContent, '이 기기에 저장된 계정');
    eq('그때는 토큰이 없다', t.win.sessionStorage.getItem('safety.token.v1'), null);
    ok('이 기기 모드라 세션은 여기에 남는다', !!t.win.Store.session.load().userId);
  }

  {
    /* 서버 설정이 덜 된 것(500 config)도 "사람이 틀린 것" 이 아니다 → 이어갈 수 있다 */
    const t = openLogin([{ status: 500, body: { error: 'config', message: '서버 설정 오류입니다.' } }]);
    addLocal(t);
    t.$('login-id').value = 'W-LOCAL-01';
    t.$('login-pw').value = '5678';          // 이 기기 계정 (시연 계정이 아니다 — T01)
    t.$('form-login').dispatchEvent(new t.win.Event('submit'));
    await tick();
    eq('★ 서버 설정 오류일 때도 교육은 계속된다', t.nav[t.nav.length - 1], 'worker/home.html');
  }

  {
    /* DB가 잠들었거나 아픈 것(503 db)도 마찬가지다 (2026-11-01 미리보기에서 실물로 드러남) */
    const t = openLogin([{ status: 503, body: { error: 'db', message: 'DB에 닿지 못했습니다. 잠시 뒤 다시 시도해 주세요.' } }]);
    addLocal(t);
    t.$('login-id').value = 'W-LOCAL-01';
    t.$('login-pw').value = '5678';          // 이 기기 계정 (시연 계정이 아니다 — T01)
    t.$('form-login').dispatchEvent(new t.win.Event('submit'));
    await tick();
    eq('★ DB가 아플 때도 교육은 계속된다', t.nav[t.nav.length - 1], 'worker/home.html');
    has('이 기기 계정으로 확인했다고 적는다', t.$('login-mode').textContent, '이 기기에 저장된 계정');
  }


  {
    /* 🆕 2026-12-07 ★★ 배포 주소에서 서버에 닿지 못해도 시연 계정(공개 비밀번호 1234)으로는 못 들어간다 (T01 · SEC-02 · D-059) */
    const t = openLogin([{ dead: true }]);
    t.win.Store.accounts.save(t.win.Seed.ACCOUNTS);
    t.$('login-id').value = 'kim@daesung.co.kr';
    t.$('login-pw').value = '1234';
    t.$('form-login').dispatchEvent(new t.win.Event('submit'));
    await tick();
    ok('★★ 시연 관리자 계정이 뒷문이 되지 않는다', !t.nav.length, JSON.stringify(t.nav));
  }

  {
    /* 🆕 2026-12-15 (Step 5 점검) T01 전에 배포 주소에서 채운 옛 예시 계정 — demo 표시가 없어도 1234 로는 못 들어간다 */
    const t = openLogin([{ dead: true }]);
    t.win.Store.accounts.save(t.win.Seed.ACCOUNTS.map((a) => { const c = { ...a }; delete c.demo; return c; }));
    t.$('login-id').value = 'kim@daesung.co.kr';
    t.$('login-pw').value = '1234';
    t.$('form-login').dispatchEvent(new t.win.Event('submit'));
    await tick();
    ok('★★ 표시 없는 옛 시연 계정도 뒷문이 되지 않는다', !t.nav.length, JSON.stringify(t.nav));
    ok('세션이 남지 않았다 (옛 계정)', !t.win.Store.session.load().userId);
    has('시연 계정은 이 주소에서 못 쓴다고 알린다', t.$('login-error').textContent, '시연 계정');
    ok('세션이 남지 않았다', !t.win.Store.session.load().userId);
  }

  {
    /* ★ 옛 계정(원문 비밀번호)은 맞게 들어오면 해시로 바뀐다 */
    const t = openLogin([{ dead: true }]);
    addLocal(t);
    t.$('login-id').value = 'W-LOCAL-01';
    t.$('login-pw').value = '5678';
    t.$('form-login').dispatchEvent(new t.win.Event('submit'));
    await tick();
    const acc = t.win.Store.accounts.load().find((a) => a.userId === 'W-LOCAL-01');
    ok('★ 원문 비밀번호가 사라졌다', !('pw' in acc), JSON.stringify(Object.keys(acc)));
    ok('★ 소금 친 해시만 남는다', /^sha256:[0-9a-f]{16}:[0-9a-f]{64}$/.test(acc.pwHash), acc.pwHash);
  }

  /* =================================================================
     4. fetch 가 없는 브라우저 — 묻지도 않고 로컬 모드
     ================================================================= */
  {
    const t = openLogin(null);   // 가짜 fetch 를 끼우지 않는다
    ok('★ 부를 수단이 없으면 서버 모드가 아니다', !t.win.Auth.canServer());

    t.$('login-id').value = 'W-4821-07';
    t.$('login-pw').value = '1234';
    t.$('form-login').dispatchEvent(new t.win.Event('submit'));

    eq('★ 기다리지 않고 바로 들어간다 (옛 길 그대로)', t.nav[t.nav.length - 1], 'worker/home.html');
  }

  /* =================================================================
     5. 공용 폰 — 토큰이 사라지면 가드가 막는다
     ================================================================= */
  {
    const t = openLogin([{ status: 200, body: { token: 'T'.repeat(64), user: USER } }]);
    t.$('login-id').value = 'W-4821-07';
    t.$('login-pw').value = 'x';
    t.$('form-login').dispatchEvent(new t.win.Event('submit'));
    await tick();
    ok('서버로 들어와 있다', t.win.Auth.current() !== null);

    /* 다음 사람이 탭을 닫고 새로 연 상황 — sessionStorage 는 탭과 함께 사라진다 */
    t.win.sessionStorage.clear();
    eq('★ 탭을 닫으면 로그인이 사라진다 (공용 폰)', t.win.Auth.current(), null);
    eq('★ 이 기기에 남는 자리에도 자국이 없다', t.win.Store.session.load().userId, '');
  }

  {
    /* 로컬 모드 세션은 예전처럼 그대로 산다 — 옛 길을 없애지 않았다 */
    const t = boot('worker/home.html', { login: 'W-4821-07' });
    const me = t.win.Auth.current();
    ok('로컬 모드 세션은 그대로 동작한다', me && me.userId === 'W-4821-07');
  }

  /* =================================================================
     6. 로그아웃 — 서버에 알리고, 못 알려도 토큰은 버린다
     ================================================================= */
  {
    const t = openLogin([{ status: 200, body: { token: 'T'.repeat(64), user: USER } }]);
    t.$('login-id').value = 'W-4821-07';
    t.$('login-pw').value = 'x';
    t.$('form-login').dispatchEvent(new t.win.Event('submit'));
    await tick();

    t.calls.length = 0;
    t.win.Auth.logout();
    await tick();

    eq('서버에 로그아웃을 알린다', t.calls.length, 1);
    eq('부른 곳', t.calls[0].url, '/api/auth/logout');
    eq('★ 토큰은 주소가 아니라 헤더로 보낸다 (주소는 로그에 남는다)',
      t.calls[0].opts.headers.Authorization, 'Bearer ' + 'T'.repeat(64));
    ok('주소에 토큰이 붙지 않는다', t.calls[0].url.indexOf('T'.repeat(10)) === -1);

    eq('★ 이 기기의 토큰을 버린다', t.win.sessionStorage.getItem('safety.token.v1'), null);
    ok('사용자 정보도 버린다', !t.win.sessionStorage.getItem('safety.user.v1'));
    ok('세션도 비운다', !t.win.Store.session.load().userId);
    /* 로그인 화면으로 보내는 것(location.href)은 jsdom 이 흉내 내지 않는다 —
       로컬 모드 로그아웃 이동은 test-worker.js 가 본다 */
  }

  {
    /* ★ 서버가 죽어 있어도 로그아웃은 된다. 공용 폰에서 다음 사람이 그대로 쓰면 안 된다 */
    const t = openLogin([{ status: 200, body: { token: 'T'.repeat(64), user: USER } }, { dead: true }]);
    t.$('login-id').value = 'W-4821-07';
    t.$('login-pw').value = 'x';
    t.$('form-login').dispatchEvent(new t.win.Event('submit'));
    await tick();

    t.win.Auth.logout();
    await tick();

    eq('★ 서버에 못 알려도 이 기기의 토큰은 사라진다',
      t.win.sessionStorage.getItem('safety.token.v1'), null);
    ok('사용자 정보도 함께 사라진다', !t.win.sessionStorage.getItem('safety.user.v1'));
  }

  /* =================================================================
     7. 가입 화면 — 가입 코드 칸은 서버 모드에서만
     ================================================================= */
  {
    const plan = [];
    const t = boot('signup.html', { before: (win) => fakeFetch(win, plan) });
    t.run('assets/signup.js');

    ok('★ 서버 모드에서는 노동자에게 가입 코드를 묻는다', !t.$('field-code').hidden);
    has('목업이라고 적지 않는다 (서버가 암호화한다)', t.$('join-note').textContent, '서버에서 암호화');
  }

  {
    const t = boot('signup.html');      // fetch 없음 = 로컬 모드
    t.run('assets/signup.js');
    ok('★ 로컬 모드에서는 가입 코드를 묻지 않는다 (서버가 없다)', t.$('field-code').hidden);
    has('그때는 이 기기에만 저장된다고 적는다', t.$('join-note').textContent, '이 기기에만');
  }

  /* =================================================================
     8. 노동자 화면은 서버를 부를 수단조차 없다
     ================================================================= */
  {
    /* 2026-11-01 개정 (C06 D-032) — 노동자 화면도 우리 서버와 주고받는다.
       로그인에 대해 남는 보증: **로그인 화면 말고는 로그인 API 를 부르지 않는다** */
    ['home', 'learn', 'quiz', 'report', 'talk', 'my'].forEach((name) => {
      const js = fs.readFileSync(path.join(SRC, 'worker/' + name + '.js'), 'utf8');
      ok('노동자 ' + name + ': 로그인 API 를 직접 부르지 않는다', js.indexOf('/api/auth/') === -1);
      ok('노동자 ' + name + ': 화면 코드가 직접 부르지 않는다', !/\bfetch\s*\(/.test(js));
    });

    const auth = fs.readFileSync(path.join(SRC, 'assets/auth.js'), 'utf8');
    ok('★ auth.js 는 직접 부르지 않는다 (net.js 를 거친다)', !/\bfetch\s*\(/.test(auth));
    ok('net.js 가 없는 화면에서도 터지지 않는다', /typeof Net !== 'undefined'/.test(auth));
    ok('토큰은 sessionStorage 에만 둔다 (주석은 빼고 본다)',
      !/localStorage/.test(auth.replace(/\/\*[\s\S]*?\*\//g, '')));
  }

  /* =================================================================
     9. 🆕 2026-12-08 ★ 서버 모드 로그아웃·사람 바뀜 → 이 기기의 사업장 자료를 지운다 (심층분석 T04 · SEC-03 · D-060)
     ================================================================= */
  const LOGIN_OK = (u) => ({ status: 200, body: { token: 'T'.repeat(64), user: u || USER } });
  const loginNow = async (t, id) => {
    t.$('login-id').value = id || 'W-4821-07';
    t.$('login-pw').value = 'pw';
    t.$('form-login').dispatchEvent(new t.win.Event('submit'));
    await tick();
  };
  const has7 = (t) => ['setup', 'courses', 'progress', 'posts', 'orders', 'library', 'reports']
    .filter((k) => t.win.localStorage.getItem(t.win.Store[k].KEY) !== null);

  {
    /* 다 보냈으면 지운다 */
    const t = openLogin([LOGIN_OK()]);
    await loginNow(t);
    ok('서버로 들어왔다', !!t.win.Auth.token());
    t.win.Store.setup.save({ site: { name: '대성정밀' }, equipments: [] }, { fromServer: true });
    t.win.Store.reports.save([{ id: 'r1' }]);
    t.win.Store.progress.save([{ workerId: 'W-4821-07', courseId: 'c1' }], { fromServer: true });
    ok('지우기 전에는 자료가 있다', has7(t).length >= 3, JSON.stringify(has7(t)));
    const left = await t.win.Auth.endSession();
    eq('보내지 못한 것 없음', left, 0);
    eq('★★ 로그아웃하면 사업장 자료가 이 기기에서 사라진다', JSON.stringify(has7(t)), '[]');
    eq('토큰도 사라진다', t.win.Auth.token(), '');
  }

  {
    /* ★ 못 보낸 것이 있으면 지우지 않는다 — 기록을 잃지 않는다 */
    const t = openLogin([LOGIN_OK(), { dead: true }, { dead: true }, { dead: true }, { dead: true }]);
    await loginNow(t);
    t.win.Store.progress.save([{ workerId: 'W-4821-07', courseId: 'c-unsent', quiz: { passed: true } }]);
    ok('대기열에 쌓였다', t.win.Store.sync.pending().length >= 1, JSON.stringify(t.win.Store.sync.pending()));
    const left = await t.win.Auth.endSession();
    ok('★ 못 보낸 건수를 돌려준다', left >= 1, String(left));
    ok('★★ 못 보낸 기록은 지우지 않는다', t.win.Store.progress.load().some((r) => r.courseId === 'c-unsent'));
    eq('그래도 로그아웃은 된다 (토큰을 버린다)', t.win.Auth.token(), '');
  }

  {
    /* ★ 다른 사람이 서버로 들어오면 앞사람 자료와 대기열을 먼저 버린다 */
    const t = openLogin([LOGIN_OK({ ...USER, userId: 'W-OTHER-99' })]);
    t.win.Store.sync.setOwner('W-4821-07');
    t.win.Store.progress.save([{ workerId: 'W-4821-07', courseId: 'c-prev' }], { fromServer: true });
    t.win.localStorage.setItem(t.win.Store.sync.OUTBOX_KEY, JSON.stringify(['progress']));
    await loginNow(t, 'W-OTHER-99');
    ok('★★ 앞사람 자료가 사라졌다', !t.win.Store.progress.load().some((r) => r.courseId === 'c-prev'));
    eq('★★ 앞사람 대기열이 새 사람 토큰으로 올라가지 않는다', t.win.Store.sync.pending().length, 0);
    eq('이제 이 기기는 새 사람 것', t.win.Store.sync.owner(), 'W-OTHER-99');
  }

  {
    /* 같은 사람이 다시 들어오면 그대로 — 못 보낸 것을 이어서 올린다 */
    const t = openLogin([LOGIN_OK()]);
    t.win.Store.sync.setOwner('W-4821-07');
    t.win.Store.progress.save([{ workerId: 'W-4821-07', courseId: 'c-keep' }], { fromServer: true });
    await loginNow(t);
    ok('★ 같은 사람이면 남겨 둔다', t.win.Store.progress.load().some((r) => r.courseId === 'c-keep'));
  }

  {
    /* 로컬 모드(file:// 시연)는 이 기기 저장소가 원본 — 지우지 않는다 */
    const t = openLogin(null);
    t.win.Store.setup.save({ site: { name: '시연' }, equipments: [] });
    await t.win.Auth.endSession();
    eq('★ 로컬 모드 로그아웃은 시연 자료를 지우지 않는다', t.win.Store.setup.load().site.name, '시연');
  }

  report('화면 쪽 로그인 — 서버 모드와 로컬 모드 (T11)');
})();
