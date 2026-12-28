/* 교육 이중 기록 — docs(courses 키) 와 courses 표 (C06 D-063 · TD-08 · 로드맵 C2 첫 단계).

   실제 Postgres(PGlite, tests/real-sql.mjs)로 돈다. 보는 것:
     ① 발급하면 courses 표에 한 교육 = 한 행, 발급자·시각은 서버가 적은 값
     ② 내용이 같으면 행 판이 오르지 않고, 바뀌면 오른다
     ③ 표 쓰기가 실패해도 저장은 200 (docs 가 원본)
     ④ 백필: docs 에서 다시 채우고, 두 번 돌려도 같다
     ⑤ 다 끝나면 docs 와 표가 같은 교육을 든다 */

import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { ok, eq, report } = require('./harness');

const ORIGIN = 'https://2026-ax-ton.vercel.app';
Object.assign(process.env, {
  ALLOWED_ORIGIN: ORIGIN, VERCEL_URL: '', VERCEL_BRANCH_URL: '',
  VERCEL_PROJECT_PRODUCTION_URL: '', ALLOW_FILE_ORIGIN: '0', DATABASE_URL: 'postgresql://fake/fake',
});

const db = await import('../api/_db.mjs');
const store = await import('../api/store.mjs');
const authLib = await import('../api/_auth.mjs');
const { makeRealDb } = await import('./real-sql.mjs');
const { makeDb } = await import('./fake-sql.mjs');
const { backfill } = await import('../scripts/backfill-courses.mjs');

const WP = '00000000-0000-4000-8000-00000000aaaa';
const real = await makeRealDb();
const sql = real.sql;
db.setSqlForTest(sql);
await sql`insert into workplaces (id, name, join_code) values (${WP}, ${'대성정밀'}, ${'JOIN-A'})`;
await sql`insert into accounts (id, workplace_id, user_id, role, name, title, lang, pw_hash, pw_salt)
  values (${'00000000-0000-4000-8000-0000000000a1'}, ${WP}, ${'kim@daesung.co.kr'}, ${'admin'}, ${''}, ${''}, ${null}, ${'x'}, ${'x'})`;
await sql`insert into sessions (token_hash, account_id, expires_at)
  values (${authLib.tokenHash('t-admin')}, ${'00000000-0000-4000-8000-0000000000a1'}, now() + interval '1 day')`;

async function put(key, data, baseVersion) {
  const res = await store.handle(new Request('https://x/api/store?key=' + key, {
    method: 'PUT', headers: { 'content-type': 'application/json', origin: ORIGIN, authorization: 'Bearer t-admin' },
    body: JSON.stringify(baseVersion === undefined ? { data } : { data, baseVersion }),
  }));
  return res.status;
}
const table = () => sql`select id, status, approved_by, approved_at, body, position, version from courses order by id`;
const docCourses = async () => ((await sql`select data from docs where key = ${'courses'}`)[0] || {}).data || [];

const log = console.log; console.log = () => {};
await put('setup', { site: { name: '대성정밀' }, equipments: [{ id: 'e-press3' }] }, 0);
const draft = { id: 'c-1', title: '프레스 끼임', equipmentId: 'e-press3', approved: false, phraseIds: [] };
const issued = { id: 'c-2', title: '지게차', equipmentId: 'e-press3', approved: true, phraseIds: [], approvedBy: '기기가 적은 값' };
const s1 = await put('courses', [draft, issued]);
console.log = log;

/* ① */
let rows = await table();
eq('발급 저장 200', s1, 200);
eq('★ 목록 순서를 position 에 남긴다', rows.map((r) => r.position).join(','), '0,1');
eq('★ 교육 2건 → 표 2행', rows.map((r) => r.id).join(','), 'c-1,c-2');
eq('미발급은 draft · 발급은 issued', rows.map((r) => r.status).join(','), 'draft,issued');
eq('★ 발급자는 서버가 적은 값 (토큰의 사람, D-061)', rows[1].approved_by, 'kim@daesung.co.kr');
ok('발급 시각이 있다 · 미발급은 비어 있다', rows[1].approved_at instanceof Date && rows[0].approved_at === null);
eq('★ body 는 docs 의 교육 그대로', JSON.stringify(rows[1].body), JSON.stringify((await docCourses())[1]));

/* ② */
console.log = () => {};
await put('courses', [draft]);
const v1 = (await table()).find((r) => r.id === 'c-1').version;
await put('courses', [{ ...draft, title: '프레스 끼임 (개정)' }]);
console.log = log;
rows = await table();
eq('★ 같은 내용을 다시 보내면 행 판이 그대로', v1, 1);
eq('★ 내용이 바뀌면 행 판이 오른다', rows.find((r) => r.id === 'c-1').version, 2);
eq('바뀐 제목이 표에도', rows.find((r) => r.id === 'c-1').body.title, '프레스 끼임 (개정)');

/* ③ 가짜 DB 로 표 쓰기만 실패시킨다 */
const fake = makeDb();
fake.tokens.set(authLib.tokenHash('t-admin'), { id: 'a1', user_id: 'kim@daesung.co.kr', role: 'admin', workplace_id: 'wp-a', site_name: '', title: '', lang: null, process_id: null, name: '' });
fake.data.coursesFail = true;
db.setSqlForTest(fake.sql);
const lines = []; console.log = (s) => lines.push(String(s));
const s3 = await put('courses', [draft]);
console.log = log;
eq('★ 표 쓰기가 실패해도 저장은 200 (docs 가 원본)', s3, 200);
ok('docs 에는 들어갔다', fake.data.docs.some((r) => r.key === 'courses'));
ok('실패는 로그에 센다 (store/mirror)', lines.some((l) => l.indexOf('store/mirror') !== -1), lines.join(' | '));
db.setSqlForTest(sql);

/* ④ 백필 — 표를 비우고 docs 에서 다시 */
await sql`delete from courses`;
const b1 = await backfill(sql);
const b2 = await backfill(sql);
eq('★ 백필이 docs 의 교육을 다 채운다', b1.written, 2);
eq('★ 두 번 돌려도 같다 (새로 쓴 행 0)', b2.written, 0);
eq('백필은 사업장·교육 수를 센다', b1.workplaces + '/' + b1.courses, '1/2');

/* ⑤ */
const docs = await docCourses();
rows = await table();
ok('★ docs 와 표가 같은 교육을 든다',
  docs.length === rows.length && docs.every((c) => JSON.stringify(rows.find((r) => r.id === c.id).body) === JSON.stringify(c)));

/* ⑥ 🆕 읽기 전환 (C2 3단계) — 교육은 표에서 읽고, 표가 docs 와 다르면 docs 를 돌려주고 로그에 센다 */
async function get() {
  const lines = []; console.log = (x) => lines.push(String(x));
  const res = await store.handle(new Request('https://x/api/store?keys=courses', {
    method: 'GET', headers: { origin: ORIGIN, authorization: 'Bearer t-admin' } }));
  console.log = log;
  const body = JSON.parse(await res.text());
  return { status: res.status, list: body.courses.data, version: body.courses.version, fell: lines.filter((l) => l.indexOf('store/read-courses') !== -1) };
}
const docVer = (await sql`select version from docs where key = ${'courses'}`)[0].version;
let g = await get();
ok('★ 표와 docs 가 같으면 표에서 읽는다 (되돌림 로그 0)', g.status === 200 && g.fell.length === 0, g.fell.join(' | '));
eq('★ 화면 순서 그대로 (position)', g.list.map((c) => c.id).join(','), docs.map((c) => c.id).join(','));
eq('판은 아직 docs 행의 것 (기기의 「내가 본 판」이 안 바뀐다)', g.version, docVer);

await sql`update courses set body = jsonb_set(body, '{title}', '"표만 틀림"') where id = ${'c-1'}`;
g = await get();
ok('★ 표 내용이 다르면 docs 를 돌려주고 로그에 센다', g.list.find((c) => c.id === 'c-1').title !== '표만 틀림' && g.fell.length === 1, g.fell.join(' | '));

await sql`delete from courses where id = ${'c-2'}`;
g = await get();
ok('★ 표에 빠진 행이 있으면 docs (count)', g.list.length === 2 && /count 1\/2/.test(g.fell.join('')), g.fell.join(' | '));

await sql`drop table courses`;
g = await get();
ok('★ 표가 없어도(운영 백필 전 배포) 200 · docs 그대로', g.status === 200 && g.list.length === 2 && /table_error/.test(g.fell.join('')), g.fell.join(' | '));

report('교육 이중 기록·읽기 전환 — docs ↔ courses 표 (D-063 · C2)');
