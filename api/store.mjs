/* 동기화 — 기기와 서버가 데이터를 주고받는 한 자리 (T12 · TK-3-03).

   GET  /api/store?keys=setup,courses,…   → { setup: {data, version}, … }
   PUT  /api/store?key=progress           ← { data, baseVersion } → { data, version }

   ★ 경로에 `:key` 를 쓰지 않고 `?key=` 로 받는다 (A02 §14.3 과 다른 점).
     동적 경로 파일(`[key].mjs`)을 쓰면 플랫폼이 어떻게 부르는지가 하나 더 늘어난다.
     2차에서 `export default` 하나로 함수가 통째로 안 뜬 적이 있어, **플랫폼에
     맡기는 부분을 늘리지 않는다.** 하는 일은 같다.

   넘지 않는 선 (A02 §14.4·§14.6)
     · 역할과 사업장은 **토큰에서만** 꺼낸다. 본문·쿼리의 사업장 값은 보지 않는다
     · 노동자는 **자기 `progress` 행만** 쓸 수 있다. 남의 행은 서버가 조용히 버린다
     · 노동자가 `progress` 를 읽으면 **자기 것만** 나간다
     · 합치기는 행 단위다 — 덩어리째 덮어써서 남의 기록을 지우지 않는다 (C05 P-4)
     · `reports`(익명 신고)는 여기로 다니지 않는다. 별도 경로다 (T13)

   근거: A02 §14.3·§14.4·§14.5·§14.6 · D06 §3.1 [8] */

import { json, fail, log, guardBasic, parseJson } from './_shared.mjs';
import { getSql, authed, withDb } from './_db.mjs';
import { mergeList, canReplaceDoc, LIST_KEYS, DOC_KEYS } from './_merge.mjs';
import { firstCourseProblem, firstApprovalProblem, stampApproval } from './_courses.mjs';
import { gradeIncoming } from './_grade.mjs';
import { phraseEvents, issueEvents, writeAudit } from './_audit.mjs';
import { mirrorCourses, readCourses } from './_tables.mjs';

export const config = { maxDuration: 30 };

/* 한 사업장이 보내는 한 덩어리의 상한. 교육·기록이 쌓여도 넘지 않는 크기다 */
const MAX_SYNC_BYTES = 512 * 1024;

/* 🆕 2026-12-07 동시 저장 (심층분석 T03 · TD-03). 읽기→합치기→쓰기 사이에 다른 기기가
   먼저 쓰면 조건부 쓰기(`where version = 읽은 판`)가 0행을 돌려준다. 그때 다시 읽어 합친다.
   한 사업장 안에서 이 횟수를 연달아 지는 일은 드물다 — 다 지면 503 으로 돌려보내고 기기가 다시 보낸다 */
const MAX_CAS_RETRY = 5;

/* 사업장별 저장 키(docs 표)와 공용 키(library 표)를 가른다 */
const WORKPLACE_KEYS = ['setup', 'courses', 'progress', 'posts', 'orders'];
const SHARED_KEYS = ['library'];
const ALL_KEYS = [...WORKPLACE_KEYS, ...SHARED_KEYS];

/* 누가 쓸 수 있나 (A02 §14.4 표 14-3) */
const WRITERS = {
  setup: ['admin'],
  courses: ['admin'],
  orders: ['admin'],
  posts: ['worker', 'admin'],
  progress: ['worker'],
  library: ['operator'],
};

function emptyFor(key) {
  return key === 'setup' ? {} : [];
}

/** 노동자에게는 자기 기록만 보여 준다 (A02 §14.4) */
function readFilter(key, account, data) {
  if (key === 'progress' && account.role === 'worker') {
    return (Array.isArray(data) ? data : []).filter((r) => r && r.workerId === account.user_id);
  }
  return data;
}

/* ── 읽기 ──────────────────────────────────────────────────────────── */

async function pull(sql, account, keys, cors) {
  const out = {};

  const wanted = keys.filter((k) => ALL_KEYS.indexOf(k) !== -1);
  const mine = wanted.filter((k) => WORKPLACE_KEYS.indexOf(k) !== -1);
  const shared = wanted.filter((k) => SHARED_KEYS.indexOf(k) !== -1);

  if (mine.length && account.workplace_id) {
    /* 한 사업장의 저장 키는 많아야 5줄이다. 배열을 질의에 넘기는 대신
       다 가져와서 고른다 — 드라이버가 배열을 어떤 타입으로 보내는지에
       기대지 않는다 (플랫폼에 맡기는 부분을 늘리지 않는다). */
    const rows = await sql`
      select key, data, version from docs where workplace_id = ${account.workplace_id}`;
    (rows || []).forEach((r) => {
      if (mine.indexOf(r.key) === -1) return;
      out[r.key] = { data: readFilter(r.key, account, r.data), version: r.version };
    });
    /* 🆕 2026-12-28 교육은 courses 표에서 읽는다 — 다르면 docs 그대로 + 로그 (C06 D-063 · C2 3단계). 판은 아직 docs 행의 것 */
    if (out.courses) {
      const r = await readCourses(sql, account.workplace_id, out.courses.data);
      if (r.from === 'docs') log({ route: 'store/read-courses', key: 'courses', status: 200, err: r.why });
      out.courses.data = readFilter('courses', account, r.list);
    }
  }

  if (shared.length) {
    const rows = await sql`select id, data, version from library order by id`;
    /* 문구는 행마다 판이 따로다. 기기에는 **가장 큰 판**을 알려 준다 —
       그래야 다음에 보낼 때 "내가 본 판" 을 하나로 말할 수 있다. */
    let version = 0;
    const list = (rows || []).map((r) => {
      if (r.version > version) version = r.version;
      return r.data;
    });
    out.library = { data: list, version };
  }

  /* 서버에 아직 없는 키도 모양을 맞춰 돌려준다. 화면이 분기하지 않게 한다 */
  wanted.forEach((k) => {
    if (!out[k]) out[k] = { data: emptyFor(k), version: 0 };
  });

  return json(200, out, cors);
}

/* ── 쓰기 ──────────────────────────────────────────────────────────── */

async function push(sql, account, key, body, cors) {
  if (ALL_KEYS.indexOf(key) === -1) {
    return fail(400, 'bad_request', '모르는 저장 키입니다.', cors);
  }
  if ((WRITERS[key] || []).indexOf(account.role) === -1) {
    /* ★ 화면 가드가 있어도 서버가 다시 본다. 주소를 직접 쳐도 막힌다 */
    return fail(403, 'forbidden', '이 자료를 고칠 수 있는 역할이 아닙니다.', cors);
  }
  if (WORKPLACE_KEYS.indexOf(key) !== -1 && !account.workplace_id) {
    return fail(403, 'forbidden', '사업장에 속한 계정만 고칠 수 있습니다.', cors);
  }

  const incoming = body.data;
  const baseVersion = Number(body.baseVersion) || 0;

  /* 공용 문구 라이브러리 — 행마다 판이 따로다 */
  if (key === 'library') return pushLibrary(sql, account, incoming, cors);

  for (let attempt = 0; attempt < MAX_CAS_RETRY; attempt++) {
    const r = await pushOnce(sql, account, key, incoming, baseVersion, cors);
    if (r !== CAS_MISS) return r;
  }
  log({ route: 'store/push', key, status: 503, err: 'cas_retry_exhausted' });
  return fail(503, 'busy', '같은 자료를 여러 기기가 한꺼번에 저장하고 있습니다. 잠시 뒤 다시 보냅니다.', cors);
}

/* 조건부 쓰기가 졌다는 표시 — 응답이 아니다 */
const CAS_MISS = Symbol('cas_miss');

/** 한 번 읽고 합쳐서 쓴다. 그 사이 판이 바뀌었으면 CAS_MISS */
async function pushOnce(sql, account, key, incoming, baseVersion, cors) {
  const rows = await sql`
    select data, version from docs
     where workplace_id = ${account.workplace_id} and key = ${key}`;
  const current = rows && rows[0];
  const serverVersion = current ? current.version : 0;
  const base = current ? current.data : emptyFor(key);

  let merged;
  let dropped = 0;

  if (DOC_KEYS.indexOf(key) !== -1) {
    /* 한 덩어리 — 오래된 판이면 받지 않는다. 화면이 당겨와 다시 보낸다 */
    if (serverVersion !== 0 && !canReplaceDoc(serverVersion, baseVersion)) {
      return json(409, {
        error: 'stale', message: '다른 기기에서 먼저 바뀌었습니다. 불러온 뒤 다시 저장합니다.',
        data: base, version: serverVersion,
      }, cors);
    }
    merged = (incoming && typeof incoming === 'object') ? incoming : base;
  } else if (LIST_KEYS.indexOf(key) !== -1) {
    /* 🆕 2026-11-11 교육 ↔ 설비·위험요소 — 화면이 막아도 서버가 다시 본다 (_courses.mjs) */
    if (key === 'courses') {
      const st = await sql`
        select data, version from docs
         where workplace_id = ${account.workplace_id} and key = ${'setup'}`;
      const setupDoc = st && st[0] && st[0].data;
      const ids = setupDoc && Array.isArray(setupDoc.equipments) ? setupDoc.equipments.map((e) => e && e.id) : null;
      const bad = firstCourseProblem(incoming, base, ids);
      if (bad) {
        return fail(400, 'equipment_mismatch', '「' + bad.title + '」 — ' + bad.why + '. 설비를 다시 고르고 만들어 주세요.', cors);
      }
      /* 🆕 2026-12-09 ★ 발급 승인을 서버가 다시 본다 (심층분석 T05 · _courses.mjs approvalProblem) */
      const lib = await sql`select id, data, version from library`;
      const reviewed = new Set((lib || []).filter((r) => r && r.data && r.data.status === 'reviewed').map((r) => r.id));
      const unapproved = firstApprovalProblem(incoming, base, reviewed);
      if (unapproved) {
        return fail(400, 'not_approved', '「' + unapproved.title + '」 — ' + unapproved.why + '. 검토를 마친 뒤 발급해 주세요.', cors);
      }
    }
    /* ★ 노동자는 자기 행만. 남의 행은 조용히 버린다 (A02 §14.4) */
    const allow = (key === 'progress' && account.role === 'worker')
      ? (row) => row && row.workerId === account.user_id
      : null;
    /* 🆕 2026-12-07 ★ 점수·통과는 서버가 교육 정답으로 다시 매긴다 (심층분석 T02 · SEC-01, _grade.mjs) */
    let toMerge = incoming;
    if (key === 'courses') toMerge = stampApproval(incoming, base, account.user_id, new Date().toISOString());
    if (key === 'progress') {
      const cs = await sql`
        select data, version from docs
         where workplace_id = ${account.workplace_id} and key = ${'courses'}`;
      toMerge = gradeIncoming(incoming, base, cs && cs[0] && cs[0].data, new Date().toISOString());
    }
    const r = mergeList(key, base, toMerge, allow);
    merged = r.list;
    dropped = r.dropped;
  } else {
    return fail(400, 'bad_request', '모르는 저장 키입니다.', cors);
  }

  /* ★ 읽은 판 그대로일 때만 덮는다 (T03). 처음 만드는 행끼리 부딪혀도 0 은 없는 판이라 진다 */
  const saved = await sql`
    insert into docs (workplace_id, key, data, version, updated_at)
    values (${account.workplace_id}, ${key}, ${JSON.stringify(merged)}, 1, now())
    on conflict (workplace_id, key) do update set
      data = excluded.data, version = docs.version + 1, updated_at = now()
      where docs.version = ${serverVersion}
    returning data, version`;
  if (!saved || !saved.length) return CAS_MISS;

  if (dropped) {
    /* 버린 것이 있으면 로그에 센다. 누구 것인지는 남기지 않는다 */
    log({ route: 'store/push', key, dropped, status: 200, err: '' });
  }

  /* 🆕 2026-12-14 발급은 audit 에 남긴다 — 저장이 된 뒤에만 (심층분석 T06 · _audit.mjs) */
  if (key === 'courses') await writeAudit(sql, account, issueEvents(base, merged));

  /* 🆕 2026-12-28 교육을 courses 표에도 쓴다 — 이중 기록 (C06 D-063 · C2). docs 가 원본이라 실패해도 저장은 그대로 */
  if (key === 'courses') {
    try { await mirrorCourses(sql, account.workplace_id, merged); }
    catch (err) { log({ route: 'store/mirror', key, status: 500, err: String(err && err.message || err).slice(0, 120) }); }
  }

  return json(200, {
    data: readFilter(key, account, saved[0].data), version: saved[0].version,
  }, cors);
}

/** 문구 라이브러리 — 전 사업장 공용이라 행(문구 id)마다 따로 저장한다 */
async function pushLibrary(sql, account, incoming, cors) {
  /* 🆕 2026-12-15 첫 시도에 읽은 판을 audit 의 「전」으로 쓴다 — 다시 시도하면 앞서 쓴 문구가 「전」에 이미 들어 있어 판정 기록이 빠졌다 */
  const ctx = { before: null };
  for (let attempt = 0; attempt < MAX_CAS_RETRY; attempt++) {
    const r = await pushLibraryOnce(sql, account, incoming, cors, ctx);
    if (r !== CAS_MISS) return r;
  }
  log({ route: 'store/push', key: 'library', status: 503, err: 'cas_retry_exhausted' });
  return fail(503, 'busy', '같은 문구를 여러 기기가 한꺼번에 저장하고 있습니다. 잠시 뒤 다시 보냅니다.', cors);
}

async function pushLibraryOnce(sql, account, incoming, cors, ctx) {
  const list = Array.isArray(incoming) ? incoming : [];
  const rows = await sql`select id, data, version from library`;
  const base = (rows || []).map((r) => r.data);
  if (ctx && !ctx.before) ctx.before = base;
  const known = {};
  (rows || []).forEach((r) => { known[r.id] = r.version; });

  const r = mergeList('library', base, list, null);
  let version = 0;

  for (const phrase of r.list) {
    if (!phrase || !phrase.id) continue;
    const saved = await sql`
      insert into library (id, data, version, updated_at)
      values (${phrase.id}, ${JSON.stringify(phrase)}, 1, now())
      on conflict (id) do update set
        data = excluded.data, version = library.version + 1, updated_at = now()
        where library.version = ${known[phrase.id] || 0}
      returning version`;
    /* 이 문구만 남이 먼저 바꿨다 — 앞서 쓴 문구는 합친 결과라 다시 써도 같다 */
    if (!saved || !saved.length) return CAS_MISS;
    if (saved[0].version > version) version = saved[0].version;
  }

  /* 🆕 2026-12-14 문구·번역 판정이 바뀐 것은 audit 에 남긴다 — 누가 승인했는지 (T06 · SEC-06) */
  await writeAudit(sql, account, phraseEvents((ctx && ctx.before) || base, r.list));

  return json(200, { data: r.list, version }, cors);
}

/* ── 들어오는 길 ───────────────────────────────────────────────────── */

async function run(request) {
  const started = Date.now();
  const g = await guardBasic(request, { methods: ['GET', 'PUT'], maxBytes: MAX_SYNC_BYTES });
  if (g.done) return g.done;
  const { cors, text } = g;

  const sql = await getSql();
  if (!sql) return fail(500, 'config', '서버 설정 오류입니다.', cors);

  /* ★ 누구인지는 토큰으로만 안다 (A02 §14.6) */
  const account = await authed(sql, request);
  if (!account) return fail(401, 'unauthorized', '다시 로그인해 주세요.', cors);

  const url = new URL(request.url);

  if (request.method === 'GET') {
    const keys = (url.searchParams.get('keys') || '').split(',')
      .map((k) => k.trim()).filter(Boolean);
    if (!keys.length) return fail(400, 'bad_request', '무엇을 불러올지 적어 주세요.', cors);
    const res = await pull(sql, account, keys, cors);
    log({ route: 'store/pull', role: account.role, n: keys.length, ms: Date.now() - started, status: 200, err: '' });
    return res;
  }

  const key = (url.searchParams.get('key') || '').trim();
  const body = parseJson(text);
  if (!body) return fail(400, 'bad_request', '보낸 내용을 읽을 수 없습니다.', cors);

  const res = await push(sql, account, key, body, cors);
  log({ route: 'store/push', role: account.role, key, ms: Date.now() - started, status: res.status, err: '' });
  return res;
}

export const handle = withDb('store', run);

/* default 를 내보내지 않는다 — Vercel 이 옛 Node 방식으로 불러 터진다 (2차에서 겪음) */
export const GET = handle;
export const POST = handle;
export const PUT = handle;
export const PATCH = handle;
export const DELETE = handle;
export const HEAD = handle;
export const OPTIONS = handle;
