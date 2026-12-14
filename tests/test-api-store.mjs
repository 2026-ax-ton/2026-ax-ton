/* /api/store — 동기화와 합치기 (T12 · TK-3-03).

   ★ 실제 DB를 부르지 않는다. **가짜 `sql`** 을 끼운다 (A02 §14.8).

   이 묶음이 지키는 것
     1. ★ 합칠 때 **행이 사라지지 않는다** — 두 기기가 동시에 저장해도 둘 다 남는다
        (미이수가 사라지는 것은 증빙이 사라지는 것이다, C05 P-4)
     2. ★ 노동자는 **자기 `progress` 행만** 쓴다. 남의 행은 서버가 조용히 버린다
     3. ★ 노동자가 읽으면 **자기 것만** 나간다 (남의 기록이 폰에 내려가지 않는다)
     4. 역할·사업장은 토큰에서만. 본문·쿼리에 적어 보내도 안 먹는다
     5. 한 덩어리(setup)는 판으로 막는다 — 오래된 판이면 409
     6. 사람이 승인한 번역을 AI 결과가 덮지 않는다

   케이스: D07 STC-E25-005·006·007 · STC-E25-029~032
   근거:   A02 §14.4 (표 14-3) · §14.5 · C05 P-4 */

import { createRequire } from 'module';
import fs from 'node:fs';
const require = createRequire(import.meta.url);
const { ok, eq, report } = require('./harness');

const db = await import('../api/_db.mjs');
const store = await import('../api/store.mjs');
const merge = await import('../api/_merge.mjs');

const ORIGIN = 'https://2026-ax-ton.vercel.app';
const WP_A = 'wp-a';
const WP_B = 'wp-b';

Object.assign(process.env, {
  ALLOWED_ORIGIN: ORIGIN, VERCEL_URL: '', VERCEL_BRANCH_URL: '',
  VERCEL_PROJECT_PRODUCTION_URL: '', ALLOW_FILE_ORIGIN: '0',
  DATABASE_URL: 'postgresql://fake/fake',
});

/* ── 가짜 DB ───────────────────────────────────────────────────────── */

function makeDb() {
  const data = {
    docs: [],        // { workplace_id, key, data, version }
    library: [],     // { id, data, version }
    sessions: [{ token_hash: null, account_id: null }],
    accounts: [],
  };
  const tokens = new Map();   // token → account row

  function sql(strings, ...vals) {
    const q = strings.join(' ? ').replace(/\s+/g, ' ').trim().toLowerCase();

    if (q.startsWith('select a.id, a.user_id, a.role')) {
      return Promise.resolve(tokens.has(vals[0]) ? [tokens.get(vals[0])] : []);
    }
    if (q.startsWith('select key, data, version from docs where workplace_id =')) {
      return Promise.resolve(data.docs.filter((r) => r.workplace_id === vals[0])
        .map((r) => ({ key: r.key, data: r.data, version: r.version })));
    }
    if (q.startsWith('select data, version from docs where workplace_id =')) {
      return Promise.resolve(data.docs.filter((r) => r.workplace_id === vals[0] && r.key === vals[1])
        .map((r) => ({ data: r.data, version: r.version })));
    }
    if (q.startsWith('select id, data, version from library')) {
      return Promise.resolve(data.library.map((r) => ({ ...r })));
    }
    if (q.startsWith('insert into docs')) {
      /* 🆕 T03 — 읽기와 쓰기 사이에 다른 기기가 끼어든 것처럼 만든다 (한 번) */
      if (data.race) { const f = data.race; data.race = null; f(); }
      const [wp, key, raw, expected] = vals;
      const parsed = JSON.parse(raw);
      const row = data.docs.find((r) => r.workplace_id === wp && r.key === key);
      /* 조건부 쓰기 — 읽은 판과 다르면 0행 (on conflict … where docs.version = ?) */
      if (row && row.version !== expected) return Promise.resolve([]);
      if (row) { row.data = parsed; row.version += 1; }
      else data.docs.push({ workplace_id: wp, key, data: parsed, version: 1 });
      const now = data.docs.find((r) => r.workplace_id === wp && r.key === key);
      return Promise.resolve([{ data: now.data, version: now.version }]);
    }
    if (q.startsWith('insert into library')) {
      if (data.race) { const f = data.race; data.race = null; f(); }
      const [id, raw, expected] = vals;
      const parsed = JSON.parse(raw);
      const row = data.library.find((r) => r.id === id);
      if (row && row.version !== expected) return Promise.resolve([]);
      if (row) { row.data = parsed; row.version += 1; }
      else data.library.push({ id, data: parsed, version: 1 });
      return Promise.resolve([{ version: data.library.find((r) => r.id === id).version }]);
    }
    if (q.startsWith('insert into audit')) {
      /* 🆕 T06 — 기록이 실패해도 저장은 된다: data.auditFails 면 던진다 */
      if (data.auditFails) return Promise.reject(new Error('audit down'));
      const [workplace_id, account_id, action, target] = vals;
      (data.audit = data.audit || []).push({ workplace_id, account_id, action, target });
      return Promise.resolve([]);
    }
    throw new Error('가짜 DB가 모르는 질의: ' + q);
  }
  sql.query = () => Promise.resolve([]);

  return { sql, data, tokens };
}

const authLib = await import('../api/_auth.mjs');

const fake = makeDb();
db.setSqlForTest(fake.sql);

/** 토큰 하나를 만들어 그 계정으로 쓰게 한다 */
function login(token, row) {
  fake.tokens.set(authLib.tokenHash(token), row);
  return token;
}

const ADMIN = login('tok-admin', {
  id: 'a1', user_id: 'kim@daesung.co.kr', role: 'admin', name: '김현수',
  title: '', lang: null, process_id: null, workplace_id: WP_A, site_name: '대성정밀',
});
const W07 = login('tok-w07', {
  id: 'a2', user_id: 'W-4821-07', role: 'worker', name: '', title: '',
  lang: 'km', process_id: 'p-press', workplace_id: WP_A, site_name: '대성정밀',
});
const W11 = login('tok-w11', {
  id: 'a3', user_id: 'W-4821-11', role: 'worker', name: '', title: '',
  lang: 'id', process_id: 'p-paint', workplace_id: WP_A, site_name: '대성정밀',
});
const OPER = login('tok-oper', {
  id: 'a4', user_id: 'oper@safety.kr', role: 'operator', name: '이수진',
  title: '', lang: null, process_id: null, workplace_id: null, site_name: null,
});
const OTHER = login('tok-other', {
  id: 'a5', user_id: 'park@other.co.kr', role: 'admin', name: '박',
  title: '', lang: null, process_id: null, workplace_id: WP_B, site_name: '다른곳',
});

/* ── 부르기 ────────────────────────────────────────────────────────── */

function req(method, qs, body, token) {
  const headers = { 'content-type': 'application/json', origin: ORIGIN };
  if (token) headers.authorization = 'Bearer ' + token;
  return new Request('https://x/api/store' + qs, {
    method, headers,
    body: method === 'GET' ? undefined : JSON.stringify(body === undefined ? {} : body),
  });
}
async function call(method, qs, body, token) {
  const res = await store.handle(req(method, qs, body, token));
  let data; try { data = JSON.parse(await res.text()); } catch (e) { data = null; }
  return { status: res.status, data };
}
const put = (key, body, token) => call('PUT', '?key=' + key, body, token);
const get = (keys, token) => call('GET', '?keys=' + keys, undefined, token);

const realLog = console.log;
console.log = () => {};

/* ===================================================================
   1. 토큰이 없으면 아무것도 안 된다
   =================================================================== */
{
  eq('토큰 없이 읽으면 401', (await get('setup')).status, 401);
  eq('토큰 없이 쓰면 401', (await put('courses', { data: [] })).status, 401);
  /* ★ 토큰은 헤더로 간다 — 헤더 값은 ASCII 만 된다 (2차에서 겪은 것) */
  eq('모르는 토큰도 401', (await get('setup', 'tok-nobody')).status, 401);
}

/* ===================================================================
   2. 역할 — 서버가 다시 본다 (화면 가드가 있어도)
   =================================================================== */
{
  eq('노동자는 교육을 못 고친다', (await put('courses', { data: [] }, W07)).status, 403);
  eq('노동자는 사업장 설정을 못 고친다', (await put('setup', { data: {} }, W07)).status, 403);
  eq('담당자는 문구 라이브러리를 못 고친다 (운영자만)', (await put('library', { data: [] }, ADMIN)).status, 403);
  eq('담당자는 수강 기록을 못 쓴다 (노동자가 쓴다)', (await put('progress', { data: [] }, ADMIN)).status, 403);
  eq('모르는 키는 400', (await put('reports', { data: [] }, ADMIN)).status, 400);
  eq('★ 신고는 이 경로로 다니지 않는다 (익명, 별도 경로)',
    (await put('reports', { data: [] }, W07)).status, 400);
}

/* ===================================================================
   3. ★ 두 기기가 동시에 저장해도 행이 사라지지 않는다 (STC-E25-006)
   =================================================================== */
{
  const row07 = {
    workerId: 'W-4821-07', courseId: 'c-press', lang: 'km',
    learnedAt: '2026-11-01T01:00:00.000Z',
    quiz: { score: 100, passed: true, answers: [1, 1, 1], at: '2026-11-01T01:10:00.000Z' },
  };
  const row11 = {
    workerId: 'W-4821-11', courseId: 'c-paint', lang: 'id',
    learnedAt: '2026-11-01T02:00:00.000Z',
    quiz: { score: 50, passed: false, answers: [0, 1], at: '2026-11-01T02:10:00.000Z' },
  };

  /* 두 폰 모두 "서버에 아무것도 없다" 고 알고 각자 보낸다 (baseVersion 0) */
  const a = await put('progress', { data: [row07], baseVersion: 0 }, W07);
  const b = await put('progress', { data: [row11], baseVersion: 0 }, W11);

  eq('첫 폰 저장 200', a.status, 200);
  eq('둘째 폰 저장 200', b.status, 200);

  const all = await get('progress', ADMIN);
  const ids = all.data.progress.data.map((r) => r.workerId + '|' + r.courseId).sort();
  eq('★★ 두 기록이 모두 남았다 (덮어쓰지 않았다)', ids.join(','), 'W-4821-07|c-press,W-4821-11|c-paint');
  ok('판이 올라갔다', all.data.progress.version >= 2);
}

{
  /* 같은 사람이 다시 풀면 최신 결과가 남는다 — 단, 옛 기록이 늦게 올라와도 덮지 않는다 */
  const again = {
    workerId: 'W-4821-07', courseId: 'c-press', lang: 'km',
    learnedAt: '2026-11-01T03:00:00.000Z',
    quiz: { score: 100, passed: true, answers: [1, 1, 1], at: '2026-11-01T03:30:00.000Z', attempt: 2 },
  };
  await put('progress', { data: [again], baseVersion: 0 }, W07);

  const stale = {
    workerId: 'W-4821-07', courseId: 'c-press', lang: 'km',
    learnedAt: '2026-10-01T00:00:00.000Z',
    quiz: { score: 30, passed: false, answers: [0], at: '2026-10-01T00:10:00.000Z' },
  };
  await put('progress', { data: [stale], baseVersion: 0 }, W07);

  const all = await get('progress', ADMIN);
  const mine = all.data.progress.data.find((r) => r.workerId === 'W-4821-07');
  eq('다시 푼 최신 결과가 남는다', mine.quiz.attempt, 2);
  /* (2026-12-07 T02 — 점수·통과는 서버가 매기므로 여기서는 「어느 기록이 남았나」만 본다) */
  eq('★ 느린 기기가 올린 옛 기록이 새 기록을 지우지 않는다', mine.quiz.at, '2026-11-01T03:30:00.000Z');
}

/* ===================================================================
   4. ★ 노동자는 자기 행만 (STC-E25-005)
   =================================================================== */
{
  const forged = {
    workerId: 'W-4821-11', courseId: 'c-press', lang: 'id',
    learnedAt: '2026-11-01T05:00:00.000Z',
    quiz: { score: 100, passed: true, answers: [1, 1, 1], at: '2026-11-01T05:10:00.000Z' },
  };
  const before = (await get('progress', ADMIN)).data.progress.data.length;
  const res = await put('progress', { data: [forged], baseVersion: 0 }, W07);
  const after = (await get('progress', ADMIN)).data.progress.data;

  eq('남의 행을 끼워 보내도 200 이다 (조용히 버린다)', res.status, 200);
  eq('★★ 남의 행은 들어가지 않았다', after.length, before);
  ok('★ 남의 통과 기록을 만들어 줄 수 없다',
    !after.some((r) => r.workerId === 'W-4821-11' && r.courseId === 'c-press'));
}

/* ===================================================================
   5. ★ 노동자가 읽으면 자기 것만 (A02 §14.4)
   =================================================================== */
{
  const asAdmin = (await get('progress', ADMIN)).data.progress.data;
  const asWorker = (await get('progress', W07)).data.progress.data;

  ok('담당자는 전체를 본다', asAdmin.length >= 2);
  ok('★★ 노동자에게는 자기 것만 내려간다',
    asWorker.length > 0 && asWorker.every((r) => r.workerId === 'W-4821-07'), JSON.stringify(asWorker));
}

/* ===================================================================
   6. 사업장 분리 (STC-E25-004 의 일부)
   =================================================================== */
{
  const first = await put('courses', { data: [{ id: 'c-press', title: '프레스', equipmentId: 'e-press3' }], baseVersion: 0 }, ADMIN);
  eq('교육 저장 200', first.status, 200);
  const other = await get('courses', OTHER);
  eq('★ 다른 사업장 담당자에게는 우리 교육이 안 보인다', other.data.courses.data.length, 0);

  /* 본문에 남의 사업장을 적어 보내도 자기 사업장에만 들어간다 */
  await put('courses', { data: [{ id: 'c-x', title: '남의것', equipmentId: 'e-z' }], baseVersion: 0, workplaceId: WP_A }, OTHER);
  const mine = await get('courses', ADMIN);
  ok('★ 본문에 적은 사업장 값은 보지 않는다',
    !mine.data.courses.data.some((c) => c.id === 'c-x'));
}

/* ===================================================================
   7. 한 덩어리(setup)는 판으로 막는다 (STC-E25-007)
   =================================================================== */
{
  const first = await put('setup', { data: { site: { name: '대성정밀' } }, baseVersion: 0 }, ADMIN);
  eq('처음 저장은 된다', first.status, 200);
  const v = first.data.version;

  const stale = await put('setup', { data: { site: { name: '엉뚱한곳' } }, baseVersion: 0 }, ADMIN);
  eq('★ 오래된 판으로 저장하면 409', stale.status, 409);
  eq('그때 서버의 지금 값을 함께 준다', stale.data.data.site.name, '대성정밀');
  eq('지금 판도 알려 준다 (받아서 다시 보낸다)', stale.data.version, v);

  const retry = await put('setup', { data: { site: { name: '대성정밀2' } }, baseVersion: stale.data.version }, ADMIN);
  eq('당겨온 판으로 다시 보내면 들어간다', retry.status, 200);
  eq('값이 바뀌었다', retry.data.data.site.name, '대성정밀2');
}

/* ===================================================================
   8. 문구 — 사람이 승인한 것을 AI 가 덮지 않는다
   =================================================================== */
{
  const judged = {
    id: 'ph-1', ko: '프레스에 손을 넣지 마십시오',
    translations: { km: { text: '사람이 승인한 것', status: 'reviewed', judged: { by: 'oper@safety.kr', at: '2026-11-01T10:00:00.000Z' } } },
  };
  await put('library', { data: [judged], baseVersion: 0 }, OPER);

  const older = {
    id: 'ph-1', ko: '프레스에 손을 넣지 마십시오',
    translations: { km: { text: 'AI 가 나중에 만든 것', status: 'waiting', agent: { at: '2026-10-01T00:00:00.000Z', tries: 1 } } },
  };
  const res = await put('library', { data: [older], baseVersion: 0 }, OPER);

  eq('★ 사람이 나중에 본 판정이 이긴다',
    res.data.data.find((p) => p.id === 'ph-1').translations.km.text, '사람이 승인한 것');

  const everyone = await get('library', W07);
  eq('문구는 전원이 읽는다 (노동자도)', everyone.data.library.data.length, 1);
}

/* ===================================================================
   9. 글·댓글 — 합집합이다 (한쪽에만 있는 댓글이 사라지지 않는다)
   =================================================================== */
{
  const mine = {
    id: 'po-1', title: '교대 시간', body: '', author: 'W-4821-07', anonymous: false,
    createdAt: '2026-11-01T00:00:00.000Z',
    comments: [{ author: 'kim@daesung.co.kr', body: '맞습니다', createdAt: '2026-11-01T01:00:00.000Z' }],
  };
  await put('posts', { data: [mine], baseVersion: 0 }, W07);

  const theirs = {
    ...mine,
    comments: [{ author: 'W-4821-11', body: '저도 들었어요', createdAt: '2026-11-01T02:00:00.000Z' }],
  };
  const res = await put('posts', { data: [theirs], baseVersion: 0 }, W11);

  const post = res.data.data.find((p) => p.id === 'po-1');
  eq('★ 댓글 둘이 모두 남았다', post.comments.length, 2);
  eq('시간 순으로 선다', post.comments[0].author, 'kim@daesung.co.kr');

  /* 같은 댓글을 두 번 보내도 두 개가 되지 않는다 */
  const again = await put('posts', { data: [theirs], baseVersion: 0 }, W11);
  eq('같은 댓글이 겹치지 않는다', again.data.data.find((p) => p.id === 'po-1').comments.length, 2);
}

/* ===================================================================
   10. 들어오는 길
   =================================================================== */
{
  eq('무엇을 불러올지 안 적으면 400', (await get('', ADMIN)).status, 400);
  eq('POST 는 받지 않는다 (GET·PUT 만)', (await call('POST', '?key=courses', {}, ADMIN)).status, 405);
  eq('서버에 없는 키도 모양을 맞춰 준다', (await get('orders', ADMIN)).data.orders.data.length, 0);
  eq('그때 판은 0 이다', (await get('orders', ADMIN)).data.orders.version, 0);

  const other = await store.handle(new Request('https://x/api/store?keys=setup', {
    method: 'GET', headers: { origin: 'https://evil.example', authorization: 'Bearer ' + ADMIN },
  }));
  eq('다른 출처는 403', other.status, 403);

  /* 🆕 2026-11-23 브라우저는 같은 출처 GET 에 Origin 을 안 붙인다 — 배포 주소에서 받기가 403 이었다 */
  const same = await store.handle(new Request('https://x/api/store?keys=setup', {
    method: 'GET', headers: { 'sec-fetch-site': 'same-origin', authorization: 'Bearer ' + ADMIN },
  }));
  eq('★★ Origin 없는 같은 출처 GET (Sec-Fetch-Site) 은 받는다', same.status, 200);
  const bare = await store.handle(new Request('https://x/api/store?keys=setup', { method: 'GET', headers: { authorization: 'Bearer ' + ADMIN } }));
  eq('★ Origin 도 Sec-Fetch-Site 도 없으면 그대로 403', bare.status, 403);
  const cross = await store.handle(new Request('https://x/api/store?keys=setup', {
    method: 'GET', headers: { 'sec-fetch-site': 'cross-site', authorization: 'Bearer ' + ADMIN },
  }));
  eq('★ 다른 사이트에서 온 GET 은 403', cross.status, 403);
  const put = await store.handle(new Request('https://x/api/store?key=courses', {
    method: 'PUT', headers: { 'sec-fetch-site': 'same-origin', 'content-type': 'application/json', authorization: 'Bearer ' + ADMIN }, body: '{"data":[]}',
  }));
  eq('★ 쓰기(PUT)는 여전히 Origin 이 있어야 한다', put.status, 403);
}

/* ===================================================================
   11. 합치기 규칙 자체 (순수 계산)
   =================================================================== */
{
  const r = merge.mergeList('courses', [{ id: 'a' }], [{ id: 'b' }], null);
  eq('없던 행은 더해진다', r.list.length, 2);

  const r2 = merge.mergeList('courses', [{ id: 'a', t: 1 }], [{ id: 'a', t: 2 }], null);
  eq('같은 id 는 들어온 것이 이긴다', r2.list[0].t, 2);

  const r3 = merge.mergeList('progress', [], [{ workerId: 'x' }], null);
  eq('★ 모양이 깨진 행(courseId 없음)은 버린다', r3.list.length, 0);

  const r4 = merge.mergeList('progress', [], [{ workerId: 'x', courseId: 'c' }], (row) => row.workerId === 'y');
  eq('허락되지 않은 행은 버린다', r4.list.length, 0);
  eq('버린 수를 센다', r4.dropped, 1);

  ok('같은 판이면 덮어쓸 수 있다', merge.canReplaceDoc(3, 3));
  ok('오래된 판이면 못 덮어쓴다', !merge.canReplaceDoc(3, 2));
}

/* ===================================================================
   9. 🆕 2026-11-11 교육 ↔ 설비·위험요소 — 서버가 다시 본다 (_courses.mjs)
   =================================================================== */
{
  const C = await import('../api/_courses.mjs');
  await put('setup', { data: { site: { name: 'A' }, equipments: [{ id: 'e-press3' }, { id: 'e-booth1' }] }, baseVersion: 0 }, ADMIN);
  const cur = (await get('courses', ADMIN)).data.courses.data;
  const hz = [{ id: 'o1', equipmentId: 'e-press3' }, { id: 'r1', equipmentId: 'e-press3' }];
  const good = { id: 'c-ai', title: 'AI 프레스', equipmentId: 'e-press3', hazards: hz, quiz: [{ id: 'q1', hazardId: 'o1' }, { id: 'q2' }] };
  eq('★ 맞게 이어진 AI 교육은 저장된다', (await put('courses', { data: cur.concat(good) }, ADMIN)).status, 200);

  const r1 = await put('courses', { data: cur.concat({ ...good, id: 'c-bad1', equipmentId: 'e-없음' }) }, ADMIN);
  eq('★★ 사업장에 없는 설비 → 400 equipment_mismatch', r1.status + '|' + r1.data.error, '400|equipment_mismatch');
  const r2 = await put('courses', { data: cur.concat({ ...good, id: 'c-bad2', hazards: [hz[0], { id: 'p1', equipmentId: 'e-booth1' }] }) }, ADMIN);
  eq('★★ 다른 설비(도장)의 위험요소가 섞이면 400', r2.status, 400);
  const r3 = await put('courses', { data: cur.concat({ ...good, id: 'c-bad3', quiz: [{ id: 'q1', hazardId: 'x9' }] }) }, ADMIN);
  eq('★★ 문항이 없는 위험요소를 가리키면 400', r3.status, 400);
  const r4 = await put('courses', { data: cur.concat({ ...good, id: 'c-bad4', hazards: undefined }) }, ADMIN);
  eq('★ 위험 연결 문항인데 위험 목록이 없으면 400', r4.status, 400);
  ok('거절된 교육은 저장되지 않았다', !(await get('courses', ADMIN)).data.courses.data.some((c) => /c-bad/.test(c.id)));

  /* 이미 저장된 옛 교육은 다시 보지 않는다 — 설비를 나중에 지워도 교육 저장이 통째로 막히지 않는다 */
  eq('★ 바뀌지 않은 옛 교육은 검사하지 않는다', C.firstCourseProblem([{ id: 'old', equipmentId: 'gone' }], [{ id: 'old', equipmentId: 'gone' }], ['e1']), null);
  eq('옛 수동 교육(위험 연결 없음)은 통과', C.courseProblem({ id: 'm', equipmentId: 'e1', quiz: [{ id: 'q1', type: 'choice' }] }, ['e1']), '');
}

/* ===================================================================
   10. 🆕 2026-12-07 ★ 읽기와 쓰기 사이에 끼어들어도 잃지 않는다 (심층분석 T03 · TD-03)
   =================================================================== */
{
  const src = fs.readFileSync(new URL('../api/store.mjs', import.meta.url), 'utf8');
  ok('★ docs 쓰기는 읽은 판일 때만 (where docs.version =)', src.includes('where docs.version = ${serverVersion}'));
  ok('★ library 쓰기도 문구마다 판을 본다', src.includes('where library.version = '));

  /* 노동자 07 이 보내는 사이, 같은 사업장 노동자 11 의 기록이 먼저 들어간다 */
  const before = (fake.data.docs.find((r) => r.workplace_id === WP_A && r.key === 'progress') || {}).version || 0;
  const mine = { workerId: 'W-4821-07', courseId: 'c-race', lang: 'km', learnedAt: '2026-12-07T01:00:00.000Z' };
  const theirs = { workerId: 'W-4821-11', courseId: 'c-race', lang: 'id', learnedAt: '2026-12-07T01:00:01.000Z' };
  fake.data.race = () => {
    const row = fake.data.docs.find((r) => r.workplace_id === WP_A && r.key === 'progress');
    row.data = row.data.concat(theirs); row.version += 1;
  };
  const r = await put('progress', { data: [mine], baseVersion: before }, W07);
  eq('끼어들어도 200 (다시 읽어 합쳤다)', r.status, 200);
  const row = fake.data.docs.find((x) => x.workplace_id === WP_A && x.key === 'progress');
  ok('★★ 내 기록이 남았다', row.data.some((x) => x.workerId === 'W-4821-07' && x.courseId === 'c-race'));
  ok('★★ 끼어든 남의 기록도 남았다 (덮어쓰지 않았다)', row.data.some((x) => x.workerId === 'W-4821-11' && x.courseId === 'c-race'));
  eq('판은 두 번 올랐다 (끼어든 것 + 내 것)', row.version, before + 2);

  /* 한 덩어리(setup)는 끼어들면 409 — 기기가 당겨와 다시 보낸다 */
  const sv = fake.data.docs.find((x) => x.workplace_id === WP_A && x.key === 'setup').version;
  fake.data.race = () => { const s = fake.data.docs.find((x) => x.workplace_id === WP_A && x.key === 'setup'); s.data = { site: { name: '먼저' } }; s.version += 1; };
  const r2 = await put('setup', { data: { site: { name: '나중' } }, baseVersion: sv }, ADMIN);
  eq('★ setup 은 끼어들면 409 stale', r2.status + '|' + (r2.data && r2.data.error), '409|stale');
  eq('먼저 들어간 setup 이 그대로다', fake.data.docs.find((x) => x.workplace_id === WP_A && x.key === 'setup').data.site.name, '먼저');

  /* 문구 라이브러리 — 같은 문구를 운영자 둘이 */
  await put('library', { data: [{ id: 'ph-race', ko: '처음', status: 'draft' }] }, OPER);
  fake.data.race = () => { const l = fake.data.library.find((x) => x.id === 'ph-race'); l.version += 1; };
  eq('★ 문구가 끼어들어도 다시 읽어 저장한다', (await put('library', { data: [{ id: 'ph-race', ko: '고침', status: 'draft' }] }, OPER)).status, 200);

  /* 계속 지면 503 — 기기는 버리지 않고 다시 보낸다 */
  let n = 0;
  const forever = () => { n++; const p = fake.data.docs.find((x) => x.workplace_id === WP_A && x.key === 'progress'); p.version += 1; fake.data.race = forever; };
  fake.data.race = forever;
  const r3 = await put('progress', { data: [mine] }, W07);
  fake.data.race = null;
  eq('★ 계속 지면 503 busy (409 아님 — 409 면 기기가 아직 안 보낸 행을 서버 것으로 덮는다)', r3.status + '|' + (r3.data && r3.data.error), '503|busy');
  eq('재시도는 상한까지만 (5번)', n, 5);

  const client = fs.readFileSync(new URL('../src/assets/store.js', import.meta.url), 'utf8');
  ok('★ 기기는 5xx 를 버리지 않고 쌓아 둔다', client.includes("if (r.status >= 500) { if (setState('offline')) fire([]); return; }"));
}

/* ===================================================================
   11. 🆕 2026-12-07 ★ 점수·통과는 서버가 매긴다 (심층분석 T02 · SEC-01 · TD-02)
   =================================================================== */
{
  const G = await import('../api/_grade.mjs');
  const quiz = [
    { id: 'g1', type: 'choice', options: ['a', 'b', 'c'], answer: 2 },
    { id: 'g2', type: 'hotspot', answer: { x: 50, y: 50, r: 10 } },
    { id: 'g3', type: 'match', pairs: [['손', '장갑'], ['눈', '보안경']] },
    { id: 'g4', type: 'orbit-hotspot', frames: ['a', 'b'], answers: [null, { x: 20, y: 20, r: 8 }] },
    { id: 'g0', type: 'choice', options: ['a', 'b'], answer: 0, retired: true },
  ];
  const cur = (await get('courses', ADMIN)).data.courses.data;
  eq('채점용 교육 저장', (await put('courses', { data: cur.concat({ id: 'c-grade', title: '채점', equipmentId: 'e-press3', quiz }) }, ADMIN)).status, 200);

  const asked = ['g1', 'g2', 'g3', 'g4'];
  const right = [{ pick: 2 }, { x: 52, y: 47 }, { links: { 0: 0, 1: 1 } }, { x: 21, y: 19, view: 1 }];
  const row = (q) => ({ workerId: 'W-4821-07', courseId: 'c-grade', lang: 'km', learnedAt: '2026-12-07T00:00:00.000Z', quiz: q });
  const mineOf = async () => (await get('progress', W07)).data.progress.data.find((r) => r.courseId === 'c-grade');

  /* 1) 전부 맞힌 응답 — 기기가 0점이라 적어 보내도 서버가 100점으로 */
  await put('progress', { data: [row({ score: 0, passed: false, answers: [0, 0, 0, 0], responses: right, asked, at: '2026-12-07T00:01:00.000Z' })] }, W07);
  let m = await mineOf();
  eq('★ 맞힌 응답이면 서버가 통과로 매긴다', m.quiz.score + '|' + m.quiz.passed, '100|true');
  eq('문항별 맞음도 서버가 다시', m.quiz.answers.join(''), '1111');
  eq('누가 매겼나 남는다', m.quiz.gradedBy, 'server');
  ok('매긴 시각은 서버 시각', typeof m.quiz.gradedAt === 'string' && m.quiz.gradedAt !== m.quiz.at);

  /* 2) ★★ 조작 — 틀린 응답에 「100점 통과」 를 적어 보낸다 */
  const wrong = [{ pick: 0 }, { x: 90, y: 90 }, { links: { 0: 1, 1: 0 } }, { x: 21, y: 19, view: 0 }];
  await put('progress', { data: [row({ score: 100, passed: true, answers: [1, 1, 1, 1], responses: wrong, asked, at: '2026-12-07T00:02:00.000Z' })] }, W07);
  m = await mineOf();
  eq('★★ 기기가 100점이라 우겨도 틀린 응답이면 0점 미통과', m.quiz.score + '|' + m.quiz.passed + '|' + m.quiz.answers.join(''), '0|false|0000');

  /* 3) ★★ 응답 없이 통과만 */
  await put('progress', { data: [row({ score: 100, passed: true, answers: [1, 1, 1, 1], asked, at: '2026-12-07T00:03:00.000Z' })] }, W07);
  m = await mineOf();
  eq('★★ 응답 없는 통과는 남기지 않는다', m.quiz.passed + '|' + m.quiz.unverified, 'false|no_responses');

  /* 4) ★★ 쉬운 문항 하나만 냈다고 우긴다 */
  await put('progress', { data: [row({ score: 100, passed: true, answers: [1], responses: [{ pick: 2 }], asked: ['g1'], at: '2026-12-07T00:04:00.000Z' })] }, W07);
  m = await mineOf();
  eq('★★ 낸 문항을 빼먹으면 미통과', m.quiz.passed + '|' + m.quiz.unverified, 'false|asked_mismatch');

  /* 5) 같은 기록을 다시 보내면 (대기열 재전송) 그대로 — 서버가 매긴 것을 다시 매기지 않는다 */
  await put('progress', { data: [row({ score: 0, passed: false, answers: [], responses: right, asked, at: '2026-12-07T00:05:00.000Z' })] }, W07);
  const graded = await mineOf();
  await put('progress', { data: [graded] }, W07);
  eq('★ 서버가 매긴 기록을 그대로 다시 보내면 그대로', JSON.stringify((await mineOf()).quiz), JSON.stringify(graded.quiz));

  /* 단위 — 유형별 */
  eq('내린 문항은 안 냈어도 된다', G.gradeQuiz({ asked, responses: right }, { quiz }, 'now').passed, true);
  eq('없는 교육이면 미통과', G.gradeQuiz({ asked, responses: right }, null, 'now').unverified, 'no_course');
  eq('orbit — 정답이 안 보이는 장면은 틀림', G.isRight(quiz[3], { x: 20, y: 20, view: 0 }), false);
  eq('통과 기준은 화면과 같다 (100)', G.PASS_SCORE, 100);
  const qsrc = fs.readFileSync(new URL('../src/worker/quiz.js', import.meta.url), 'utf8');
  ok('★ 화면 PASS_SCORE 도 100 — 둘이 어긋나면 이 검사가 잡는다', qsrc.includes('var PASS_SCORE = 100;'));
  ok('★ 화면은 실제로 고른 것을 보낸다 (responses)', qsrc.includes('responses: run.responses.slice()'));
}

/* ===================================================================
   12. 🆕 2026-12-09 ★ 발급 승인을 서버가 다시 본다 (심층분석 T05 · C06 D-061)
   =================================================================== */
{
  await put('library', { data: [
    { id: 'ph-ok', ko: '롤러에 손을 넣지 마십시오.', status: 'reviewed' },
    { id: 'ph-wait', ko: '아직 검수 전', status: 'waiting' },
  ] }, OPER);
  const cur = () => get('courses', ADMIN).then((r) => r.data.courses.data);
  const base = { title: '승인', equipmentId: 'e-press3', approved: true, phraseIds: ['ph-ok'],
    quiz: [{ id: 'a1', type: 'choice', options: ['x', 'y'], answer: 0 }] };
  const send = async (row) => put('courses', { data: (await cur()).concat(row) }, ADMIN);

  const r1 = await send({ ...base, id: 'c-ap1', phraseIds: ['ph-ok', 'ph-wait'] });
  eq('★★ 검수 안 된 문구가 안전 지시로 들어가면 400 not_approved', r1.status + '|' + r1.data.error, '400|not_approved');

  const aiQ = { id: 'a2', type: 'choice', options: ['x', 'y'], answer: 1, aiWritten: true };
  const r2 = await send({ ...base, id: 'c-ap2', quiz: base.quiz.concat(aiQ), aiDraft: { aiWritten: 1 } });
  eq('★★ AI 작성 문항을 검토 표시 없이 발급하면 400', r2.status + '|' + r2.data.error, '400|not_approved');

  const hz = { id: 'h1', equipmentId: 'e-press3', part: '롤러', status: 'check' };
  const r3 = await send({ ...base, id: 'c-ap3', hazards: [hz] });
  eq('★★ 「확인 필요」 위험요소를 판정 없이 발급하면 400', r3.status + '|' + r3.data.error, '400|not_approved');
  ok('거절된 교육은 저장되지 않았다', !(await cur()).some((c) => /^c-ap[123]$/.test(c.id)));

  /* 다 갖추면 발급된다 — 누가·언제는 서버가 적는다 (기기가 적어 보낸 것은 덮는다) */
  const good = { ...base, id: 'c-ap4', quiz: base.quiz.concat(aiQ), aiDraft: { aiWritten: 1, aiReviewed: true },
    hazards: [{ ...hz, judged: 'right' }, { id: 'h2', equipmentId: 'e-press3', status: 'manager' }],
    approvedBy: 'someone-else', approvedAt: '2000-01-01T00:00:00.000Z' };
  eq('★ 검토·판정을 다 갖추면 발급된다', (await send(good)).status, 200);
  const saved = (await cur()).find((c) => c.id === 'c-ap4');
  eq('★★ 발급자는 토큰의 사람 (기기가 적은 값이 아니다)', saved.approvedBy, 'kim@daesung.co.kr');
  ok('★ 발급 시각은 서버 시각', saved.approvedAt && saved.approvedAt !== '2000-01-01T00:00:00.000Z', saved.approvedAt);

  /* ★ 옛 교육(검토 표시 칸이 없던 때 발급)의 문항을 내리는 수정은 막지 않는다 — 새로 들어간 것만 본다 */
  const legacy = { ...base, id: 'c-old', quiz: [{ ...aiQ, id: 'o1' }], phraseIds: ['ph-ok'] };
  fake.data.docs.find((x) => x.workplace_id === WP_A && x.key === 'courses').data.push(legacy);
  const edited = (await cur()).map((c) => c.id === 'c-old' ? { ...c, quiz: [{ ...c.quiz[0], retired: true }] } : c);
  eq('★ 옛 교육의 문항 내리기는 그대로 된다', (await put('courses', { data: edited }, ADMIN)).status, 200);
  const sneaky = (await cur()).map((c) => c.id === 'c-old' ? { ...c, quiz: c.quiz.concat({ ...aiQ, id: 'o2' }) } : c);
  eq('★★ 옛 교육에 AI 문항을 몰래 더하면 400', (await put('courses', { data: sneaky }, ADMIN)).status, 400);
  eq('★ 발급 전(approved 아님)은 보지 않는다',
    (await send({ ...base, id: 'c-draft', approved: false, phraseIds: ['ph-wait'] })).status, 200);
}

/* ===================================================================
   13. 🆕 2026-12-14 ★ 사람의 승인은 audit 에 남는다 (심층분석 T06 · SEC-06 · C06 D-062)
   =================================================================== */
{
  const A = await import('../api/_audit.mjs');
  const audit = () => fake.data.audit || [];
  const n0 = audit().length;

  /* 교육 발급 */
  const cur = (await get('courses', ADMIN)).data.courses.data;
  await put('courses', { data: cur.concat({ id: 'c-aud', title: '기록', equipmentId: 'e-press3', approved: true, phraseIds: ['ph-ok'], quiz: [] }) }, ADMIN);
  const issue = audit().find((e) => e.action === 'course.issue' && e.target === 'c-aud');
  ok('★★ 교육 발급이 audit 에 남는다', !!issue, JSON.stringify(audit().slice(n0)));
  eq('누가 — 토큰의 계정', issue && issue.account_id, 'a1');
  eq('어느 사업장', issue && issue.workplace_id, WP_A);
  const n1 = audit().length;
  await put('courses', { data: (await get('courses', ADMIN)).data.courses.data }, ADMIN);
  eq('같은 목록을 다시 보내면 새로 남지 않는다', audit().length, n1);

  /* 문구 판정 */
  await put('library', { data: [{ id: 'ph-aud', ko: '기록 문구', status: 'waiting', translations: { km: { text: 'x', status: 'waiting' } } }] }, OPER);
  await put('library', { data: [{ id: 'ph-aud', ko: '기록 문구', status: 'reviewed', translations: { km: { text: 'x', status: 'reviewed' } } }] }, OPER);
  ok('★★ 문구 판정이 audit 에 남는다', audit().some((e) => e.action === 'phrase.status' && e.target === 'ph-aud:reviewed' && e.account_id === 'a4'));
  ok('★ 언어별 판정도 남는다', audit().some((e) => e.action === 'phrase.lang' && e.target === 'ph-aud:km:reviewed'));

  /* 기록이 실패해도 저장은 된다 */
  fake.data.auditFails = true;
  const r = await put('courses', { data: (await get('courses', ADMIN)).data.courses.data.concat({ id: 'c-aud2', title: '기록2', equipmentId: 'e-press3', approved: true, quiz: [] }) }, ADMIN);
  fake.data.auditFails = false;
  eq('★ audit 이 아파도 발급은 된다 (교육이 멈추지 않는다)', r.status, 200);

  /* 단위 */
  eq('판정이 그대로면 사건 없음', A.phraseEvents([{ id: 'p', status: 'reviewed' }], [{ id: 'p', status: 'reviewed' }]).length, 0);
  eq('발급 전 교육은 사건 아님', A.issueEvents([], [{ id: 'x', approved: false }]).length, 0);

  /* ★ 익명 신고는 audit 을 부르지 않는다 */
  const rep = fs.readFileSync(new URL('../api/reports.mjs', import.meta.url), 'utf8');
  ok('★★ 익명 신고 경로는 audit 을 쓰지 않는다 (익명이 깨진다)', !/_audit|insert into audit/.test(rep));
}

/* ===================================================================
   14. 🆕 2026-12-15 ★ Step 5 독립 점검이 찾은 우회 (C06 D-061·D-062·D-058 보완)
   =================================================================== */
{
  const C = await import('../api/_courses.mjs');
  const G = await import('../api/_grade.mjs');
  const A = await import('../api/_audit.mjs');
  const audit = () => fake.data.audit || [];
  const bad = { id: 'c-flip', title: '뒤집기', equipmentId: 'e-press3', phraseIds: ['ph-BAD'], quiz: [] };

  /* 초안을 먼저 저장하고 발급으로 뒤집기 */
  const cur = (await get('courses', ADMIN)).data.courses.data;
  eq('초안(approved:false) 저장은 된다', (await put('courses', { data: cur.concat({ ...bad, approved: false }) }, ADMIN)).status, 200);
  const cur2 = (await get('courses', ADMIN)).data.courses.data;
  const flip = await put('courses', { data: cur2.map((c) => (c.id === 'c-flip' ? { ...c, approved: true } : c)) }, ADMIN);
  eq('★★ 초안을 발급으로 뒤집어도 검수 안 된 문구는 막힌다', flip.status, 400);
  eq('거절 사유', flip.data.error, 'not_approved');

  /* approved: 1 */
  const one = await put('courses', { data: cur2.concat({ ...bad, id: 'c-one', phraseIds: [], approved: 1 }) }, ADMIN);
  eq('★★ approved 가 true·false 가 아니면 거절', one.status, 400);

  /* 깨끗한 초안 → 발급: 그때 발급자·audit */
  const clean = { id: 'c-flip2', title: '정상', equipmentId: 'e-press3', phraseIds: ['ph-ok'], quiz: [] };
  await put('courses', { data: cur2.concat({ ...clean, approved: false }) }, ADMIN);
  const cur3 = (await get('courses', ADMIN)).data.courses.data;
  eq('검사 통과 후 발급', (await put('courses', { data: cur3.map((c) => (c.id === 'c-flip2' ? { ...c, approved: true } : c)) }, ADMIN)).status, 200);
  const row = (await get('courses', ADMIN)).data.courses.data.find((c) => c.id === 'c-flip2');
  eq('★ 뒤집어 발급해도 발급자가 찍힌다', row && row.approvedBy, 'kim@daesung.co.kr');
  ok('★ 뒤집어 발급해도 audit 에 남는다', audit().some((e) => e.action === 'course.issue' && e.target === 'c-flip2'));

  /* 발급자 위조 */
  const forged = C.stampApproval([{ id: 'x', approved: true, approvedBy: 'mallory', approvedAt: '2000-01-01' }],
    [{ id: 'x', approved: true, approvedBy: 'kim', approvedAt: '2026-12-01' }], 'u', 'now')[0];
  eq('★ 이미 발급된 교육의 발급자는 기기가 못 바꾼다', forged.approvedBy, 'kim');
  eq('발급 시각도', forged.approvedAt, '2026-12-01');
  eq('발급 전 교육에 기기가 적은 발급자는 버린다', C.stampApproval([{ id: 'y', approved: false, approvedBy: 'm' }], [], 'u', 'n')[0].approvedBy, undefined);

  /* 발급 취소 */
  eq('★ 발급 취소도 audit 사건', JSON.stringify(A.issueEvents([{ id: 'z', approved: true }], [{ id: 'z', approved: false }])), JSON.stringify([{ action: 'course.revoke', target: 'z' }]));
  eq('발급된 교육을 지워도 취소 사건', A.issueEvents([{ id: 'z', approved: true }], []).length, 1);

  /* 채점 우회 */
  const course = { id: 'cx', quiz: [{ id: 'a', type: 'choice', answer: 1 }] };
  const NOW = '2026-12-15T00:00:00.000Z';
  const base = [{ workerId: 'w', courseId: 'cx', learnedAt: '2026-12-01', quiz: { passed: false, score: 0, at: '2026-12-02', attempt: 1, firstPassed: false } }];
  const wiped = G.gradeIncoming([{ workerId: 'w', courseId: 'cx', learnedAt: '2099-01-01', quiz: null }], base, [course], NOW)[0];
  ok('★★ quiz:null 로 서버의 미통과 기록을 지우지 못한다', wiped.quiz && wiped.quiz.passed === false, JSON.stringify(wiped));
  eq('★ 미래 learnedAt 은 서버 시각으로 깎인다', wiped.learnedAt, NOW);
  const retake = G.gradeIncoming([{ workerId: 'w', courseId: 'cx', quiz: { asked: ['a'], responses: [{ pick: 1 }], at: '2099-01-01', attempt: 1, firstPassed: true } }], base, [course], NOW)[0].quiz;
  eq('다시 풀어 맞으면 통과', retake.passed, true);
  eq('★★ 첫 응시 통과는 서버의 앞 기록으로 — 기기가 true 라고 해도', retake.firstPassed, false);
  eq('★ 몇 번째 응시도 서버가 센다', retake.attempt, 2);
  eq('★ 미래 응시 시각은 서버 시각으로', retake.at, NOW);
  const first = G.gradeIncoming([{ workerId: 'n', courseId: 'cx', quiz: { asked: ['a'], responses: [{ pick: 0 }], firstPassed: true, attempt: 9 } }], [], [course], NOW)[0].quiz;
  ok('첫 응시는 그 결과가 첫 통과 여부', first.firstPassed === false && first.attempt === 1, JSON.stringify(first));
  eq('새 행 quiz:null 은 그대로 (아직 안 풂)', G.gradeIncoming([{ workerId: 'n2', courseId: 'cx', quiz: null }], [], [course], NOW)[0].quiz, null);

  /* 문구 판정 audit — 다시 시도해도 빠지지 않는다 */
  await put('library', { data: [{ id: 'ph-ra', ko: '가', status: 'waiting' }, { id: 'ph-rb', ko: '나', status: 'waiting' }] }, OPER);
  /* 첫 문구는 써지고 둘째 문구에서 남이 끼어들어 다시 시도 → 다시 읽은 판에는 첫 문구가 이미 reviewed */
  fake.data.race = () => { fake.data.library.find((x) => x.id === 'ph-rb').version += 1; };
  await put('library', { data: [{ id: 'ph-ra', ko: '가', status: 'reviewed' }, { id: 'ph-rb', ko: '나', status: 'reviewed' }] }, OPER);
  ok('★ 동시 저장으로 다시 시도해도 문구 판정 audit 이 남는다', audit().some((e) => e.action === 'phrase.status' && e.target === 'ph-ra:reviewed'));
}

db.setSqlForTest(null);
console.log = realLog;
report('/api/store — 동기화와 합치기 (T12)');
