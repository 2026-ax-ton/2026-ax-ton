/* 승인 기록 — 사람이 내린 검수·발급 결정을 audit 표에 남긴다 (심층분석 T06 · SEC-06 · C06 D-062 · POL-09-R5).

   남기는 것 (사람의 결정만)
     course.issue        담당자가 교육을 발급했다 (미발급 → 발급)   target = 교육 id
     course.revoke       발급을 거뒀거나 발급된 교육을 지웠다       target = 교육 id
     phrase.status       운영자가 문구 전체 판정을 바꿨다      target = 문구id:판정
     phrase.lang         운영자가 언어별 번역 판정을 바꿨다    target = 문구id:언어:판정

   남기지 않는 것
     · 익명 신고 — 누가 했는지 남기면 익명이 깨진다 (CLAUDE.md 코드 규칙)
     · 노동자의 응시 — 결과는 progress 에 이미 있다 (gradedAt, D-058)

   ★ 기록이 실패해도 저장은 막지 않는다 — 교육이 멈추면 안 된다 (C05 원칙 2). 실패는 로그에 센다.
   표는 db/migrations/001_init.sql 의 audit (마이그레이션 없음). */

import { log } from './_shared.mjs';

const MAX_TARGET = 200;

/** 문구 목록 전후를 비교해 판정이 바뀐 것만 */
export function phraseEvents(before, after) {
  const old = new Map((Array.isArray(before) ? before : []).filter((p) => p && p.id).map((p) => [p.id, p]));
  const out = [];
  for (const p of Array.isArray(after) ? after : []) {
    if (!p || !p.id) continue;
    const o = old.get(p.id) || {};
    if (p.status && p.status !== o.status) out.push({ action: 'phrase.status', target: p.id + ':' + p.status });
    const tr = p.translations && typeof p.translations === 'object' ? p.translations : {};
    const otr = o.translations && typeof o.translations === 'object' ? o.translations : {};
    Object.keys(tr).forEach((lang) => {
      const s = tr[lang] && tr[lang].status;
      if (s && s !== (otr[lang] && otr[lang].status)) out.push({ action: 'phrase.lang', target: p.id + ':' + lang + ':' + s });
    });
  }
  return out;
}

/** 교육 목록 전후 — 발급 전환·발급 취소 (🆕 2026-12-15 새 id 가 아니라 상태 전환으로 본다) */
export function issueEvents(before, after) {
  const issued = (list) => new Set((Array.isArray(list) ? list : []).filter((c) => c && c.id && c.approved === true).map((c) => c.id));
  const was = issued(before);
  const now = issued(after);
  const out = [];
  now.forEach((id) => { if (!was.has(id)) out.push({ action: 'course.issue', target: String(id) }); });
  was.forEach((id) => { if (!now.has(id)) out.push({ action: 'course.revoke', target: String(id) }); });
  return out;
}

export async function writeAudit(sql, account, events) {
  for (const e of events || []) {
    try {
      await sql`
        insert into audit (workplace_id, account_id, action, target)
        values (${account.workplace_id || null}, ${account.id || null}, ${e.action}, ${String(e.target).slice(0, MAX_TARGET)})`;
    } catch (err) {
      log({ route: 'audit', status: 500, err: String(err && err.message || err).slice(0, 120) });
    }
  }
}
