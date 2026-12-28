/* /api/store 검사가 같이 쓰는 가짜 DB — test-api-store.mjs · test-characterization-api.mjs.

   ★ 질의 글자로 갈라 답한다. 그래서 DB 모양(D-063·D-064)을 바꾸면 여기에 새 질의를 더하거나
     실제 Postgres 시험(TD-17 · 로드맵 C1)으로 바꾼다. 검사가 보는 것은 HTTP 응답이지 이 파일이 아니다. */

/* ───────────────────────────────────────────────────────── */

export function makeDb() {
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
    if (q.startsWith('select id, body from courses where workplace_id =')) {
      return Promise.resolve((data.courses || []).filter((r) => r.workplace_id === vals[0])
        .sort((a, b) => a.position - b.position || (a.id < b.id ? -1 : 1)).map((r) => ({ id: r.id, body: r.body })));
    }
    if (q.startsWith('insert into courses')) {
      /* 🆕 C2 이중 기록 (D-063) — data.coursesFail 이면 던진다 (저장은 그대로여야 한다) */
      if (data.coursesFail) return Promise.reject(new Error('courses down'));
      const [workplace_id, id, status, approved_by, approved_at, body, position] = vals;
      const all = (data.courses = data.courses || []);
      const row = all.find((r) => r.workplace_id === workplace_id && r.id === id);
      if (row && row.body === body && row.position === position) return Promise.resolve([]);
      if (row) Object.assign(row, { status, approved_by, approved_at, body, position, version: row.version + 1 });
      else all.push({ workplace_id, id, status, approved_by, approved_at, body, position, version: 1 });
      return Promise.resolve([{ version: 1 }]);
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
