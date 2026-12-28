/* 교육(courses) ↔ 설비·위험요소 연결 검사 — 서버가 다시 본다 (2026-11-11 요청 「백엔드에서도 설비와 콘텐츠의 일치 여부를 검증」).

   밑줄로 시작하는 파일은 Vercel 이 경로로 잡지 않는다. 바깥을 부르지 않는 순수 계산만 둔다.

   ★ 새로 들어오거나 바뀐 교육만 본다. 이미 저장된 옛 교육(설비를 나중에 지운 것 등)이 있다고
     교육 저장 전체가 막히면 안 된다.
   ★ 사업장 설정(setup)이 서버에 아직 없으면 설비 id 는 못 본다 — 위험요소 연결만 본다. */

/* ── 교육 1건의 크기 상한 (C06 D-048) ────────────────────────────────

   ★ 이 숫자들은 `src/assets/limits.js` 와 **같은 값이어야 한다.**
     `src/` 는 ES 모듈이 아니라(C05 T-2, `file://` 에서 열린다) 한 파일을
     같이 쓸 수 없어 두 벌이다. 어긋나지 않는지는 `tests/test-course-size.js`
     가 두 파일을 같이 읽어 지킨다. **한쪽만 고치지 않는다.**

   왜 서버도 보나 — 화면(`admin/autogen`)이 발급 전에 막지만, 동기화 경로로
   들어오는 길이 따로 있다. 상한을 넘는 교육이 하나 들어오면 그 사업장은
   덩어리 전체(512KB)가 막혀 **다른 교육까지 못 올린다**. */
const MAX_COURSE_BYTES = 125 * 1024;
const MAX_PICS = 12;
const PIC_MAX_BYTES = 7 * 1024;
const PHOTO_MAX_BYTES = 28 * 1024;

function bytesOf(value) {
  const s = typeof value === 'string' ? value : JSON.stringify(value === undefined ? null : value);
  return Buffer.byteLength(s, 'utf8');
}

function kb(bytes) {
  return Math.round(bytes / 1024) + 'KB';
}

function picsOf(row) {
  const out = [];
  const quiz = row && Array.isArray(row.quiz) ? row.quiz : [];
  quiz.forEach((q, qi) => {
    const pics = q && Array.isArray(q.pics) ? q.pics : [];
    pics.forEach((pic) => { if (typeof pic === 'string' && pic.startsWith('data:image/')) out.push({ qi, pic }); });
  });
  return out;
}

/** 교육 한 건의 크기 문제 — 없으면 '' (limits.js 의 같은 함수와 문장까지 같다) */
export function courseSizeProblem(row) {
  if (!row || typeof row !== 'object') return '';
  const pics = picsOf(row);
  if (pics.length > MAX_PICS) {
    return `보기 그림이 ${pics.length}장입니다. ${MAX_PICS}장까지 넣을 수 있습니다`;
  }
  for (const p of pics) {
    const n = bytesOf(p.pic);
    if (n > PIC_MAX_BYTES) {
      return `${p.qi + 1}번째 문항의 보기 그림이 ${kb(n)} 입니다. 한 장은 ${kb(PIC_MAX_BYTES)} 까지입니다`;
    }
  }
  if (typeof row.photo === 'string' && row.photo.startsWith('data:image/')) {
    const pb = bytesOf(row.photo);
    if (pb > PHOTO_MAX_BYTES) return `설비 사진이 ${kb(pb)} 입니다. ${kb(PHOTO_MAX_BYTES)} 까지입니다`;
  }
  const total = bytesOf(row);
  if (total > MAX_COURSE_BYTES) {
    return `교육 1건이 ${kb(total)} 입니다. ${kb(MAX_COURSE_BYTES)} 까지입니다`;
  }
  return '';
}

/** 한 교육의 문제 — 없으면 '' */
export function courseProblem(row, equipmentIds) {
  if (!row || typeof row !== 'object') return '';
  const tooBig = courseSizeProblem(row);
  if (tooBig) return tooBig;
  const eqId = row.equipmentId;
  if (typeof eqId !== 'string' || !eqId) return '설비가 정해지지 않았습니다';
  if (equipmentIds && equipmentIds.indexOf(eqId) === -1) return '사업장에 없는 설비입니다';
  const quiz = Array.isArray(row.quiz) ? row.quiz : [];
  const linked = quiz.filter((q) => q && q.hazardId !== undefined);
  if (!Array.isArray(row.hazards)) return linked.length ? '문항이 가리키는 위험요소 목록이 없습니다' : '';
  if (row.hazards.some((h) => !h || h.equipmentId !== eqId)) return '다른 설비의 위험요소가 섞였습니다';
  const ids = new Set(row.hazards.map((h) => h.id));
  if (linked.some((q) => !ids.has(q.hazardId))) return '문항이 이 교육에 없는 위험요소를 가리킵니다';
  return '';
}

/* 🆕 2026-12-09 ★ 발급(approved:true) 승인을 서버가 다시 본다 (심층분석 T05 · C06 D-061).
   화면(autogen.js steps)이 막아도 요청을 직접 보내면 지나갔다. 그래서 **이번에 새로 들어간 것만** 본다 —
   옛 교육(이 칸들이 없던 때 발급된 것)의 문항 하나를 내리는 수정까지 막지 않게.
     ① 안전 지시 문구(phraseIds)는 검수 완료(library status 'reviewed')만 — 검수 안 된 문구가 오역 그대로 사고가 된다
     ② AI 가 쓴 문항(aiWritten)이 있으면 담당자 검토 표시(aiDraft.aiReviewed)가 있어야 한다
     ③ 「확인 필요」 위험요소(status 가 ok·manager 가 아님)는 담당자 판정(judged: right·edit)이 있어야 한다 */
export function approvalProblem(row, old, reviewedIds) {
  if (!row) return '';
  /* 🆕 2026-12-15 (Step 5 점검) — approved: 1 같은 참 값은 서버 검사를 빠져나가는데 노동자 화면은 발급으로 봤다 */
  if (row.approved !== undefined && typeof row.approved !== 'boolean') return '발급 표시(approved)는 true·false 만 받습니다';
  if (row.approved !== true) return '';
  /* 🆕 2026-12-15 미발급 → 발급으로 바뀌는 순간에는 **전부** 본다 (초안을 먼저 저장하고 뒤집는 우회 차단) */
  const prev = old && old.approved === true ? old : {};
  const had = (list, key) => new Set((Array.isArray(list) ? list : []).map((x) => (key ? x && x[key] : x)));
  const oldPhrases = had(prev.phraseIds);
  const newPhrases = (Array.isArray(row.phraseIds) ? row.phraseIds : []).filter((id) => !oldPhrases.has(id));
  if (reviewedIds && newPhrases.some((id) => !reviewedIds.has(id))) return '검수가 끝나지 않은 문구가 안전 지시로 들어갔습니다';
  const oldQ = had(prev.quiz, 'id');
  const addedAi = (Array.isArray(row.quiz) ? row.quiz : []).filter((q) => q && q.aiWritten && !oldQ.has(q.id));
  if (addedAi.length && !(row.aiDraft && row.aiDraft.aiReviewed === true)) return 'AI 가 쓴 문항을 담당자가 검토했다는 표시가 없습니다';
  const oldH = had(prev.hazards, 'id');
  const unjudged = (Array.isArray(row.hazards) ? row.hazards : []).filter((h) => h && !oldH.has(h.id)
    && h.status !== undefined && h.status !== 'ok' && h.status !== 'manager'
    && h.judged !== 'right' && h.judged !== 'edit');
  if (unjudged.length) return '「확인 필요」 위험요소를 담당자가 판정하지 않았습니다 (' + unjudged.length + '개)';
  return '';
}

/** 들어온 목록 중 새로 오거나 바뀐 교육의 첫 승인 문제 — { id, title, why } 또는 null */
export function firstApprovalProblem(incoming, current, reviewedIds) {
  const before = new Map((Array.isArray(current) ? current : []).filter((r) => r && r.id).map((r) => [r.id, r]));
  for (const row of Array.isArray(incoming) ? incoming : []) {
    if (!row || !row.id) continue;
    const old = before.get(row.id);
    if (old && JSON.stringify(old) === JSON.stringify(row)) continue;
    const why = approvalProblem(row, old || null, reviewedIds);
    if (why) return { id: String(row.id), title: String(row.title || ''), why };
  }
  return null;
}

/** 발급자·발급 시각은 서버만 적는다 (기기 시각·기기 말을 믿지 않는다).
    🆕 2026-12-15 미발급 → 발급 전환에 찍고, 이미 발급된 교육은 서버에 있던 값을 지킨다 (기기가 보낸 값은 버린다) */
export function stampApproval(incoming, current, userId, now) {
  const before = new Map((Array.isArray(current) ? current : []).filter((r) => r && r.id).map((r) => [r.id, r]));
  return (Array.isArray(incoming) ? incoming : []).map((row) => {
    if (!row || !row.id) return row;
    const old = before.get(row.id);
    const { approvedBy, approvedAt, ...rest } = row;
    if (row.approved !== true) return rest;
    if (old && old.approved === true) {
      return old.approvedBy ? { ...rest, approvedBy: old.approvedBy, approvedAt: old.approvedAt } : rest;
    }
    return { ...rest, approvedBy: userId, approvedAt: now };
  });
}

/** 들어온 목록 중 새로 오거나 바뀐 교육의 첫 문제 — { id, title, why } 또는 null */
export function firstCourseProblem(incoming, current, equipmentIds) {
  const before = new Map((Array.isArray(current) ? current : []).filter((r) => r && r.id).map((r) => [r.id, JSON.stringify(r)]));
  for (const row of Array.isArray(incoming) ? incoming : []) {
    if (!row || !row.id || before.get(row.id) === JSON.stringify(row)) continue;
    const why = courseProblem(row, equipmentIds);
    if (why) return { id: String(row.id), title: String(row.title || ''), why };
  }
  return null;
}
