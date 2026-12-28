/* 특성 검사 (Characterization) — /api/store 가 지금 돌려주는 것을 통째로 얼려 둔다.

   왜: 로드맵 C2·C3(C06 D-063·D-064)이 교육·응시를 docs JSONB 에서 관계형 표로 옮긴다.
       D-063 은 「/api/store 의 GET·PUT 모양은 그대로」를 약속했다. 이 검사가 그 약속을 지킨다 —
       같은 요청 순서에 같은 응답(상태·본문)이 나와야 한다. 저장 방식은 보지 않는다.

   어떻게: 정해진 시나리오(담당자 설정 → 문구 → 교육 발급 → 노동자 응시·재응시 → 남의 행 끼워 넣기 →
       오래된 판 → 읽기)를 돌리고, 응답을 tests/characterization/store-api.json 과 견준다.
       시각 값은 '<time>' 으로 바꾸고, 객체 키 순서는 보지 않는다(표에서 다시 만든 객체는 순서가 다를 수 있다).

   바뀐 것이 **맞는 변화**일 때만: node tests/test-characterization-api.mjs --update
       (PR 본문에 왜 바뀌었는지 적는다 — 그냥 덮으면 이 검사의 뜻이 사라진다)

   DB 를 바꾸면: tests/fake-sql.mjs 에 새 질의를 더한다. 🆕 2026-12-28 같은 시나리오가 실제 Postgres(PGlite, tests/real-sql.mjs)로도
       돈다(TD-17 · C1) — 표를 바꾸는 마이그레이션은 실제 DB 쪽이 바로 잡는다. */

import { createRequire } from 'module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const { ok, report } = require('./harness');

const HERE = path.dirname(fileURLToPath(import.meta.url));
const GOLDEN = path.join(HERE, 'characterization', 'store-api.json');
const ORIGIN = 'https://2026-ax-ton.vercel.app';

Object.assign(process.env, {
  ALLOWED_ORIGIN: ORIGIN, VERCEL_URL: '', VERCEL_BRANCH_URL: '',
  VERCEL_PROJECT_PRODUCTION_URL: '', ALLOW_FILE_ORIGIN: '0',
  DATABASE_URL: 'postgresql://fake/fake',
});

const db = await import('../api/_db.mjs');
const store = await import('../api/store.mjs');
const authLib = await import('../api/_auth.mjs');
const { makeDb } = await import('./fake-sql.mjs');
const { makeRealDb } = await import('./real-sql.mjs');

/* 🆕 2026-12-28 (TD-17 · C1) 같은 시나리오를 **가짜 SQL** 과 **실제 Postgres(PGlite)** 둘 다로 돌리고
   둘 다 같은 기준 파일과 견준다. 실제 DB 는 uuid 를 쓰므로 견주기 전에 아래 이름으로 바꿔 읽는다 */
const base = { title: '', lang: null, process_id: null, name: '' };
const PEOPLE = [
  { token: 't-admin', id: 'a1', uuid: '00000000-0000-4000-8000-0000000000a1', user_id: 'kim@daesung.co.kr', role: 'admin', lang: null, wp: 'wp-a' },
  { token: 't-oper', id: 'a4', uuid: '00000000-0000-4000-8000-0000000000a4', user_id: 'oper@safety.kr', role: 'operator', lang: null, wp: null },
  { token: 't-w07', id: 'a2', uuid: '00000000-0000-4000-8000-0000000000a2', user_id: 'W-4821-07', role: 'worker', lang: 'km', wp: 'wp-a' },
  { token: 't-w11', id: 'a3', uuid: '00000000-0000-4000-8000-0000000000a3', user_id: 'W-4821-11', role: 'worker', lang: 'id', wp: 'wp-a' },
];
const WP = { 'wp-a': '00000000-0000-4000-8000-00000000aaaa' };
const [ADMIN, OPER, W07, W11] = PEOPLE.map((p) => p.token);

async function useFake() {
  const fake = makeDb();
  db.setSqlForTest(fake.sql);
  PEOPLE.forEach((p) => fake.tokens.set(authLib.tokenHash(p.token), {
    ...base, id: p.id, user_id: p.user_id, role: p.role, lang: p.lang, workplace_id: p.wp, site_name: p.wp ? '대성정밀' : null,
  }));
  return { name: '가짜 SQL', audit: async () => fake.data.audit || [], rename: {} };
}

async function useReal() {
  const real = await makeRealDb();
  const sql = real.sql;
  db.setSqlForTest(sql);
  await sql`insert into workplaces (id, name, join_code) values (${WP['wp-a']}, ${'대성정밀'}, ${'JOIN-A'})`;
  for (const p of PEOPLE) {
    await sql`insert into accounts (id, workplace_id, user_id, role, name, title, lang, pw_hash, pw_salt)
      values (${p.uuid}, ${p.wp ? WP[p.wp] : null}, ${p.user_id}, ${p.role}, ${''}, ${''}, ${p.lang}, ${'x'}, ${'x'})`;
    await sql`insert into sessions (token_hash, account_id, expires_at)
      values (${authLib.tokenHash(p.token)}, ${p.uuid}, now() + interval '1 day')`;
  }
  const rename = { [WP['wp-a']]: 'wp-a' };
  PEOPLE.forEach((p) => { rename[p.uuid] = p.id; });
  return {
    name: '실제 Postgres (PGlite)', rename,
    audit: () => sql`select workplace_id, account_id, action, target from audit order by id`,
    sql, migrations: real.migrations,
  };
}

async function call(name, method, qs, body, token) {
  const headers = { 'content-type': 'application/json', origin: ORIGIN, authorization: 'Bearer ' + token };
  const res = await store.handle(new Request('https://x/api/store' + qs, {
    method, headers, body: method === 'GET' ? undefined : JSON.stringify(body),
  }));
  let data; try { data = JSON.parse(await res.text()); } catch (e) { data = null; }
  return { step: name, status: res.status, body: data };
}

/* ── 시나리오 — 순서도 계약의 일부다. 줄을 더할 때는 끝에 더한다 ── */
const quiz = [
  { id: 'k1', type: 'choice', options: ['넣는다', '멈추고 뺀다', '모른다'], answer: 1 },
  { id: 'k2', type: 'hotspot', answer: { x: 40, y: 60, r: 10 } },
];
const course = { id: 'c-char', title: '프레스 끼임', equipmentId: 'e-press3', approved: true, phraseIds: ['ph-ok'], quiz };
const attempt = (responses, at) => ({
  workerId: 'W-4821-07', courseId: 'c-char', lang: 'km', learnedAt: '2026-12-20T00:00:00.000Z',
  quiz: { score: 0, passed: false, answers: [0, 0], asked: ['k1', 'k2'], responses, at },
});
const RIGHT = [{ pick: 1 }, { x: 41, y: 58 }];
const WRONG = [{ pick: 0 }, { x: 90, y: 5 }];

async function scenario(be) {
  const steps = [];
  steps.push(await call('setup 첫 저장', 'PUT', '?key=setup', { data: { site: { name: '대성정밀' }, equipments: [{ id: 'e-press3' }] }, baseVersion: 0 }, ADMIN));
  steps.push(await call('setup 오래된 판', 'PUT', '?key=setup', { data: { site: { name: '엉뚱' } }, baseVersion: 0 }, ADMIN));
  steps.push(await call('문구 라이브러리', 'PUT', '?key=library', { data: [{ id: 'ph-ok', ko: '롤러에 손을 넣지 마십시오.', status: 'reviewed' }] }, OPER));
  steps.push(await call('교육 발급', 'PUT', '?key=courses', { data: [course] }, ADMIN));
  steps.push(await call('교육 발급 — 검수 안 된 문구', 'PUT', '?key=courses', { data: [course, { ...course, id: 'c-bad', phraseIds: ['ph-none'] }] }, ADMIN));
  steps.push(await call('노동자 응시 — 다 맞음', 'PUT', '?key=progress', { data: [attempt(RIGHT, '2026-12-20T00:01:00.000Z')] }, W07));
  steps.push(await call('노동자 재응시 — 다 틀림', 'PUT', '?key=progress', { data: [attempt(WRONG, '2026-12-20T00:02:00.000Z')] }, W07));
  steps.push(await call('남의 행 끼워 넣기', 'PUT', '?key=progress', { data: [attempt(RIGHT, '2026-12-20T00:03:00.000Z')] }, W11));
  steps.push(await call('노동자 읽기', 'GET', '?keys=courses,progress', undefined, W07));
  steps.push(await call('담당자 읽기', 'GET', '?keys=setup,courses,progress,posts,orders,library', undefined, ADMIN));
  steps.push({ step: 'audit 표', rows: await be.audit() });

  return steps;
}

/* ── 견주기 ── */
const ISO = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/;
function norm(v, rename) {
  if (Array.isArray(v)) return v.map((x) => norm(x, rename));
  if (v && typeof v === 'object') return Object.fromEntries(Object.keys(v).sort().map((k) => [k, norm(v[k], rename)]));
  if (typeof v === 'string' && rename && rename[v]) return rename[v];
  return typeof v === 'string' && ISO.test(v) ? '<time>' : v;
}
function diff(a, b, at, out) {
  if (out.length >= 10) return out;
  if (JSON.stringify(a) === JSON.stringify(b)) return out;
  if (a && b && typeof a === 'object' && typeof b === 'object' && Array.isArray(a) === Array.isArray(b)) {
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) diff(a[k], b[k], at + '.' + k, out);
  } else out.push(at + ': 기대 ' + JSON.stringify(b) + ' / 실제 ' + JSON.stringify(a));
  return out;
}

const log = console.log;
let golden = fs.existsSync(GOLDEN) ? JSON.parse(fs.readFileSync(GOLDEN, 'utf8')) : null;
for (const make of [useFake, useReal]) {
  console.log = () => {};
  const be = await make();
  const now = norm(await scenario(be), be.rename);
  console.log = log;
  const tag = '[' + be.name + '] ';
  if (make === useFake && process.argv.includes('--update')) {
    fs.mkdirSync(path.dirname(GOLDEN), { recursive: true });
    fs.writeFileSync(GOLDEN, JSON.stringify(now, null, 2) + '\n');
    golden = now;
    console.log('기준 파일을 새로 썼다 (가짜 SQL 기준): ' + path.relative(process.cwd(), GOLDEN));
  }
  ok(tag + '기준 파일이 있다 (없으면 --update 로 만든다)', !!golden);
  if (golden) {
    ok(tag + '★★ 걸음 수가 같다', now.length === golden.length, now.length + ' / ' + golden.length);
    golden.forEach((g, i) => {
      const d = diff(now[i], g, '', []);
      ok(tag + '★ ' + g.step + ' — 응답이 그대로', d.length === 0, d.join('\n      '));
    });
  }
  /* 시나리오가 뜻 있는 것을 얼렸는지 — 기준 파일이 엉뚱한 값으로 굳는 것을 막는다 */
  const st = Object.fromEntries(now.filter((x) => x.status).map((x) => [x.step, x]));
  ok(tag + '시나리오: 발급 200 · 검수 안 된 문구 400 · 오래된 판 409',
    st['교육 발급'].status === 200 && st['교육 발급 — 검수 안 된 문구'].status === 400 && st['setup 오래된 판'].status === 409);
  const mine = st['노동자 읽기'].body.progress.data;
  ok(tag + '시나리오: 노동자는 자기 행 하나만, 서버 채점 결과', mine.length === 1 && mine[0].quiz.gradedBy === 'server', JSON.stringify(mine));

  if (be.sql) {
    /* ★ 실제 DB 에서만 볼 수 있는 것 — 조건부 쓰기(T03)가 진짜 SQL 로 도는가 */
    ok(tag + '마이그레이션이 다 돌았다', be.migrations.length >= 1, be.migrations.join(','));
    console.log = () => {};
    const row = (w, c) => ({ workerId: w, courseId: c, lang: 'km', learnedAt: '2026-12-28T00:00:00.000Z' });
    const [p1, p2] = await Promise.all([
      call('동시 1', 'PUT', '?key=progress', { data: [row('W-4821-07', 'c-x1')] }, W07),
      call('동시 2', 'PUT', '?key=progress', { data: [row('W-4821-11', 'c-x2')] }, W11),
    ]);
    const all = (await call('읽기', 'GET', '?keys=progress', undefined, ADMIN)).body.progress.data;
    const [s1, s2] = await Promise.all([
      call('setup 동시 1', 'PUT', '?key=setup', { data: { site: { name: '하나' } }, baseVersion: 1 }, ADMIN),
      call('setup 동시 2', 'PUT', '?key=setup', { data: { site: { name: '둘' } }, baseVersion: 1 }, ADMIN),
    ]);
    console.log = log;
    ok(tag + '★★ 두 기기가 동시에 저장해도 두 행 다 남는다 (CAS 재시도)',
      p1.status === 200 && p2.status === 200 && all.some((r) => r.courseId === 'c-x1') && all.some((r) => r.courseId === 'c-x2'),
      p1.status + '/' + p2.status + ' ' + all.map((r) => r.courseId).join(','));
    ok(tag + '★★ 같은 판으로 동시에 setup 을 덮으면 하나만 이긴다 (200 + 409)',
      [s1.status, s2.status].sort().join(',') === '200,409', s1.status + ',' + s2.status);
  }
}

report('특성 검사 — /api/store 응답 고정, 가짜 SQL·실제 Postgres (D-063·D-064 이전 전후 · TD-17)');
