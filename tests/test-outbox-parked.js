/* 못 보낸 기록을 잃지 않는다 — 사람이 바뀌어도, 화면을 다시 열어도 (TD-24 · 로드맵 C4).

   ★ 실제 서버를 부르지 않는다. 주소로 답을 고르는 가짜 fetch 를 끼운다.

   이 묶음이 지키는 것
     1. ★ 보낼 대기열에 있는 키는 당겨오기(pull)가 덮지 않는다 — 덮으면 이 기기에서만 한
        응시가 서버 사본으로 바뀌고, 그 사본이 다시 올라가 기록이 사라진다
     2. ★ 당겨오기 전에 대기열을 먼저 보내 본다 — 화면을 다시 열었을 때 쌓인 것이 올라간다
     3. ★ 다른 사람이 서버로 들어와 앞사람 자료를 지울 때(D-060), 앞사람이 못 보낸 것만
        `safety.parked.v1` 에 그 사람 id 로 떼어 둔다 (2026-12-28 사용자 확인)
     4. 떼어 둔 것은 Store 의 어느 키도 내주지 않는다 — 다음 사람 화면에 안 보인다
     5. ★ 그 사람이 다시 들어오면 되살려 대기열에 넣고 보낸다. 보냈으면 떼어 둔 것을 지운다
     6. 로그인 흐름이 떼어 두기 → 지우기 → 주인 바꾸기 → 되살리기 순서로 부른다

   근거: C06 D-060 · risks TD-24 · A02 §14.5 */

const fs = require('fs');
const path = require('path');
const { boot, ok, eq, report, SRC } = require('./harness');

const TOKEN = 'T'.repeat(64);
const tick = (n) => new Promise((r) => setTimeout(r, n || 0));

/** 서버 모드 담당자 화면. answer(method, url, body) 가 { status, body } 또는 'dead' */
function open(answer) {
  const calls = [];
  const t = boot('admin/dashboard.html', {
    login: 'kim@daesung.co.kr', role: 'admin',
    before: (win) => {
      win.fetch = function (url, o) {
        const method = (o && o.method) || 'GET';
        const body = o && o.body ? JSON.parse(o.body) : null;
        calls.push({ method, url: String(url), body });
        const r = answer(method, String(url), body) || { status: 200, body: {} };
        if (r === 'dead') return Promise.reject(new Error('닿지 못함'));
        return Promise.resolve({ ok: r.status >= 200 && r.status < 300, status: r.status, json: () => Promise.resolve(r.body) });
      };
      win.sessionStorage.setItem('safety.token.v1', TOKEN);
      win.sessionStorage.setItem('safety.user.v1', JSON.stringify({ userId: 'kim@daesung.co.kr', role: 'admin' }));
    },
  });
  t.calls = calls;
  return t;
}

const ROW = { workerId: 'W-A', courseId: 'c-1', quiz: { responses: [{ pick: 1 }], at: '2026-12-28T01:00:00.000Z' } };

(async () => {
  /* =================================================================
     1·2. 대기열에 있는 키는 당겨오기가 덮지 않는다
     ================================================================= */
  {
    let online = false;
    let server = [];          // 서버가 가진 progress — 보낸 것을 합쳐 둔다
    const t = open((m, url, body) => {
      if (!online) return 'dead';
      if (m === 'GET') return { status: 200, body: { progress: { data: server.slice(), version: 5 } } };
      server = server.concat(body.data);
      return { status: 200, body: { data: server.slice(), version: 6 } };
    });
    await tick(5);
    t.win.Store.progress.save([ROW]);           // 끊긴 채 저장 — 대기열에 남는다
    await tick(5);
    eq('끊겨서 대기열에 남았다', t.win.Store.sync.pending().join(','), 'progress');

    online = true;
    t.calls.length = 0;
    /* 서버는 아직 이 행을 모른다 — 먼저 보내지 않고 당겨오면 빈 목록이 이 기기의 행을 덮는다 */
    const putFirst = new Promise((r) => setTimeout(r, 0));
    await t.win.Store.sync.pull(['progress']);
    await putFirst; await tick(5);
    ok('★★ 당겨와도 못 보낸 행이 남는다', t.win.Store.progress.load().some((r) => r.workerId === 'W-A'),
      JSON.stringify(t.win.Store.progress.load()));
    ok('★ 당겨오기 전에 먼저 보냈다 (PUT 이 GET 보다 앞)',
      t.calls.length >= 2 && t.calls[0].method === 'PUT', t.calls.map((c) => c.method).join(','));
    eq('보내고 나면 대기열이 빈다', t.win.Store.sync.pending().length, 0);
  }

  /* =================================================================
     3·4·5. 사람이 바뀌면 떼어 두고, 돌아오면 되살린다
     ================================================================= */
  {
    let online = false;
    const t = open((m) => {
      if (!online) return 'dead';
      if (m === 'PUT') return { status: 200, body: { data: [ROW], version: 9 } };
      return { status: 200, body: {} };
    });
    await tick(5);
    const S = t.win.Store;
    S.sync.setOwner('W-A');
    S.progress.save([ROW]);
    await tick(5);
    eq('앞사람(W-A)이 못 보낸 것이 있다', S.sync.pending().join(','), 'progress');

    S.wipeWorkplace();                           // 다른 사람이 서버로 들어온 자리 (auth.js)
    const parked = JSON.parse(t.win.localStorage.getItem('safety.parked.v1') || '{}');
    ok('★★ 지우기 전에 W-A 것만 떼어 뒀다', parked['W-A'] && parked['W-A'].keys.progress
      && parked['W-A'].keys.progress.data[0].workerId === 'W-A', JSON.stringify(parked));
    ok('떼어 둔 시각이 있다', parked['W-A'] && typeof parked['W-A'].savedAt === 'string');
    eq('★ 다음 사람 화면에는 안 보인다 (캐시는 비었다)', S.progress.load().length, 0);
    eq('대기열도 비었다 (다음 사람 토큰으로 올라가지 않는다)', S.sync.pending().length, 0);
    ok('★ Store 가 떼어 둔 것을 내주는 키가 없다', !Object.keys(S).some((k) => S[k] && S[k].load
      && JSON.stringify(S[k].load()).indexOf('"W-A"') !== -1));

    S.sync.setOwner('W-B');
    S.wipeWorkplace();                           // 대기열이 비어 있으면 떼어 둘 것이 없다
    const still = JSON.parse(t.win.localStorage.getItem('safety.parked.v1') || '{}');
    ok('★ 빈 대기열은 떼어 두지 않고, 앞서 떼어 둔 것은 그대로', !still['W-B'] && !!still['W-A'], JSON.stringify(Object.keys(still)));

    online = true;
    t.calls.length = 0;
    S.sync.setOwner('W-A');
    S.sync.unpark('W-A');                        // W-A 가 다시 들어온 자리
    await tick(10);
    const put = t.calls.find((c) => c.method === 'PUT');
    ok('★★ 돌아오면 떼어 둔 것을 보낸다', put && /key=progress/.test(put.url) && put.body.data[0].workerId === 'W-A',
      JSON.stringify(t.calls.map((c) => c.method + ' ' + c.url)));
    eq('보낸 뒤 대기열이 빈다', S.sync.pending().length, 0);
    const after = JSON.parse(t.win.localStorage.getItem('safety.parked.v1') || '{}');
    ok('★ 되살린 것은 떼어 둔 자리에서 지운다', !after['W-A'], JSON.stringify(after));

    S.sync.unpark('W-Z');
    ok('떼어 둔 것이 없는 사람은 아무 일도 없다', S.sync.pending().length === 0);
  }

  /* =================================================================
     6. 로그인 흐름의 순서 (auth.js)
     ================================================================= */
  {
    const auth = fs.readFileSync(path.join(SRC, 'assets/auth.js'), 'utf8');
    const store = fs.readFileSync(path.join(SRC, 'assets/store.js'), 'utf8');
    const iWipe = auth.indexOf('Store.wipeWorkplace();', auth.indexOf('var before = Store.sync.owner()'));
    const iOwner = auth.indexOf('Store.sync.setOwner(user.userId)');
    const iUnpark = auth.indexOf('Store.sync.unpark(user.userId)');
    ok('★ 사람이 바뀌면 지운다(그 안에서 떼어 둔다) → 주인 바꾸기 → 되살리기',
      iWipe > 0 && iOwner > iWipe && iUnpark > iOwner, [iWipe, iOwner, iUnpark].join(','));
    ok('★ 지우기가 떼어 두기를 먼저 부른다', /function wipeWorkplace\(\) \{\s*Sync\.park\(Sync\.owner\(\)\);/.test(store));
  }

  report('못 보낸 기록 — 떼어 두기·되살리기·당겨오기가 덮지 않기 (TD-24)');
})();
