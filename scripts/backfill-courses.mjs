/* docs 의 교육(courses 키)을 courses 표로 채운다 — C06 D-063 · TD-08 · 로드맵 C2.

   하는 일: ① db/migrations/002_courses.sql 적용 ② 사업장마다 docs courses → courses 표 (api/_tables.mjs 와 같은 함수)
   ★ 여러 번 돌려도 같다 — 내용이 같은 행은 쓰지 않는다. docs 는 읽기만 한다.
   ★ 운영 DB 에 돌리는 것은 **배포 때, 사용자 확인 뒤**다. 기본은 보기만 한다:

       node scripts/backfill-courses.mjs          보기만 (몇 사업장·몇 교육인지)
       node scripts/backfill-courses.mjs --yes    실제로 적용

   연결 문자열은 저장소 루트 .env.local 의 SAFETY_DATABASE_URL (또는 DATABASE_URL). 값은 출력하지 않는다. */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { readEnvLocal, splitStatements } from './seed-demo.mjs';
import { mirrorCourses } from '../api/_tables.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MIGRATION = path.join(ROOT, 'db/migrations/002_courses.sql');

/** 표를 만들고 채운다. { workplaces, courses, written } */
export async function backfill(sql) {
  for (const stmt of splitStatements(fs.readFileSync(MIGRATION, 'utf8'))) await sql.query(stmt);
  const docs = await sql`select workplace_id, data from docs where key = ${'courses'}`;
  let courses = 0;
  let written = 0;
  for (const d of docs || []) {
    const list = Array.isArray(d.data) ? d.data : [];
    courses += list.length;
    written += await mirrorCourses(sql, d.workplace_id, list);
  }
  return { workplaces: (docs || []).length, courses, written };
}

async function main() {
  const env = { ...readEnvLocal(), ...process.env };
  const url = env.SAFETY_DATABASE_URL || env.DATABASE_URL;
  if (!url) { console.error('연결 문자열이 없습니다 (.env.local 의 SAFETY_DATABASE_URL 또는 DATABASE_URL).'); process.exit(1); }
  let host = '(읽을 수 없음)';
  try { host = new URL(url).host; } catch (e) { /* 드라이버가 판단한다 */ }
  const { neon } = await import('@neondatabase/serverless');
  const sql = neon(url);
  if (process.argv.indexOf('--yes') === -1) {
    const docs = await sql`select workplace_id, data from docs where key = ${'courses'}`;
    const n = (docs || []).reduce((a, d) => a + (Array.isArray(d.data) ? d.data.length : 0), 0);
    console.log('  넣을 곳: ' + host + ' · 사업장 ' + (docs || []).length + ' · 교육 ' + n + '건');
    console.log('  보기만 했습니다. 실제로 적용하려면 --yes 를 붙이세요.');
    return;
  }
  const r = await backfill(sql);
  console.log('  ✓ ' + host + ' · 사업장 ' + r.workplaces + ' · 교육 ' + r.courses + '건 · 새로 쓴 행 ' + r.written);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error(e.message); process.exit(1); });
}
