/* 실제 Postgres 로 /api 를 돌리는 검사용 DB (TD-17 · 로드맵 C1 · C06 D-068).

   PGlite — Postgres 엔진을 WebAssembly 로 돌린다. 설치·서비스·계정이 없고 CI 에서도 그대로 돈다.
   db/migrations/*.sql 을 순서대로 실행해 운영과 같은 표를 만든다.

   ★ 운영 드라이버(@neondatabase/serverless 의 sql`…`)와 같은 모양으로 감싼다:
       sql`… ${v}` → 매개변수 $1… 질의, 행 배열을 돌려준다. 문자열을 이어 붙이지 않는다 (A02 §14.3).
   ponytail: 연결 하나 — 동시 요청은 질의 단위로 번갈아 들어간다(읽기↔쓰기 사이 끼어들기는 생긴다).
             여러 연결의 진짜 병렬은 Neon 개발 브랜치로 (사용자가 정하면 C1 에 더한다). */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const MIGRATIONS = path.join(ROOT, 'db', 'migrations');

export async function makeRealDb() {
  const { PGlite } = await import('@electric-sql/pglite');
  const { pgcrypto } = await import('@electric-sql/pglite/contrib/pgcrypto');
  const db = await PGlite.create({ extensions: { pgcrypto } });
  const files = fs.readdirSync(MIGRATIONS).filter((f) => /^\d+_.+\.sql$/.test(f)).sort();
  for (const f of files) await db.exec(fs.readFileSync(path.join(MIGRATIONS, f), 'utf8'));

  function sql(strings, ...vals) {
    let text = strings[0];
    for (let i = 0; i < vals.length; i++) text += '$' + (i + 1) + strings[i + 1];
    return db.query(text, vals).then((r) => r.rows);
  }
  sql.query = (text, params) => db.query(text, params || []).then((r) => r.rows);

  return { sql, db, migrations: files };
}
