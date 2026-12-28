/* docs JSONB → 관계형 표 이중 기록 (C06 D-063 · TD-08 · 로드맵 C2).

   밑줄로 시작하는 파일은 Vercel 이 경로로 잡지 않는다.

   ★ 지금은 **이중 기록** 단계다. 정답 원본은 docs 표이고, 읽기도 아직 docs 에서 한다.
     그래서 여기서 실패해도 저장(200)은 그대로 둔다 — 부르는 쪽이 로그에 세고,
     scripts/backfill-courses.mjs 가 docs 에서 다시 채운다 (여러 번 돌려도 같다).
   ★ 내용·순서가 같으면 쓰지 않는다(`is distinct from`) — 행 판(version)은 내용이 바뀔 때만 오른다.
   ponytail: 교육마다 질의 하나. 사업장 교육 수십 건이면 충분하다. 수백 건이 되면 바뀐 행만 고르거나 한 질의로 묶는다. */

/** 교육 1건 → 표 1행에 들어갈 값 */
export function courseRow(c) {
  return {
    id: String(c.id),
    status: c.approved === true ? 'issued' : 'draft',
    approvedBy: c.approved === true && c.approvedBy ? String(c.approvedBy) : null,
    approvedAt: c.approved === true && c.approvedAt ? String(c.approvedAt) : null,
    body: JSON.stringify(c),
  };
}

/** 한 사업장의 교육 목록을 courses 표에 맞춘다. 쓴 행 수를 돌려준다.
    docs 의 courses 는 합치기만 하고 지우지 않으므로(_merge.mjs mergeList) 여기서도 지우지 않는다. */
export async function mirrorCourses(sql, workplaceId, list) {
  let written = 0;
  const all = Array.isArray(list) ? list : [];
  for (let i = 0; i < all.length; i++) {
    const c = all[i];
    if (!c || c.id === undefined || c.id === null) continue;
    const r = courseRow(c);
    const rows = await sql`
      insert into courses (workplace_id, id, status, approved_by, approved_at, body, position, version, updated_at)
      values (${workplaceId}, ${r.id}, ${r.status}, ${r.approvedBy}, ${r.approvedAt}, ${r.body}, ${i}, 1, now())
      on conflict (workplace_id, id) do update set
        status = excluded.status, approved_by = excluded.approved_by, approved_at = excluded.approved_at,
        body = excluded.body, position = excluded.position, version = courses.version + 1, updated_at = now()
        where courses.body is distinct from excluded.body or courses.position is distinct from excluded.position
      returning version`;
    if (rows && rows.length) written += 1;
  }
  return written;
}

/* 🆕 2026-12-28 읽기 전환 (C2 3단계) — 교육은 courses 표에서 읽는다.
   ★ 지켜보는 기간(D-063 「한 주」)에는 docs 도 아직 쓰고 있으므로 둘을 견준다.
     표가 docs 와 다르면(빠진 행 · 내용이 다름 · 표가 없음) **docs 를 돌려주고** 로그에 센다 —
     화면은 틀린 교육을 보지 않고, 로그 `store/read-courses` 가 0 이면 docs 쓰기를 멈춰도 된다.
   돌려주는 값: { list, from: 'table' | 'docs', why } */
export async function readCourses(sql, workplaceId, docsList) {
  const want = Array.isArray(docsList) ? docsList : [];
  let rows;
  try {
    rows = await sql`select id, body from courses where workplace_id = ${workplaceId} order by position, id`;
  } catch (err) {
    return { list: want, from: 'docs', why: 'table_error' };
  }
  const list = (rows || []).map((r) => (typeof r.body === 'string' ? JSON.parse(r.body) : r.body));
  if (list.length !== want.length) return { list: want, from: 'docs', why: 'count ' + list.length + '/' + want.length };
  for (let i = 0; i < want.length; i++) {
    if (JSON.stringify(list[i]) !== JSON.stringify(want[i])) return { list: want, from: 'docs', why: 'differs ' + i };
  }
  return { list, from: 'table', why: '' };
}
