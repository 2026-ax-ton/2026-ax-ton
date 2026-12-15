/* 서버 채점 — 이해도 검증 결과를 기기 말만 믿고 남기지 않는다 (심층분석 T02 · SEC-01 · TD-02).

   기기는 노동자가 **실제로 고른 것**(quiz.responses)을 보낸다. 점수·통과·문항별 맞음은
   서버가 교육의 정답으로 다시 매긴다. 기기가 보낸 score·passed·answers 는 덮어쓴다.

   응답 모양 (src/worker/quiz.js 와 짝)
     hotspot        { x, y }            정답 원 안이면 맞음
     orbit-hotspot  { x, y, view }      그 장면의 정답 원 안이면 맞음
     choice         { pick }            pick === answer
     match          { links: {왼쪽: 오른쪽} }  모든 왼쪽 i 가 오른쪽 i 에

   ★ 응답이 없거나 낸 문항이 교육과 안 맞으면 **통과로 남기지 않는다** (unverified, passed:false).
     노동자 화면은 미통과로 보이고 다시 풀면 된다 — 미이수를 숨기는 것보다 낫다.
   통과 기준은 src/worker/quiz.js PASS_SCORE 와 같아야 한다 (100점, 전부 맞혀야 통과). */

export const PASS_SCORE = 100;

/** src/assets/diagrams.js inAnswer 와 같은 셈 */
function inAnswer(answer, x, y) {
  if (!answer || typeof answer.x !== 'number' || typeof x !== 'number' || typeof y !== 'number') return false;
  const dx = x - answer.x;
  const dy = y - answer.y;
  return Math.sqrt(dx * dx + dy * dy) <= (answer.r || 12);
}

/** 문항 하나 — 맞으면 true */
export function isRight(q, res) {
  if (!q || !res || typeof res !== 'object') return false;
  if (q.type === 'hotspot') return inAnswer(q.answer, res.x, res.y);
  if (q.type === 'orbit-hotspot') {
    const ans = Array.isArray(q.answers) && Number.isInteger(res.view) ? q.answers[res.view] : null;
    return inAnswer(ans, res.x, res.y);
  }
  if (q.type === 'choice') return Number.isInteger(res.pick) && res.pick === q.answer;
  if (q.type === 'match') {
    const n = Array.isArray(q.pairs) ? q.pairs.length : 0;
    const links = res.links && typeof res.links === 'object' ? res.links : {};
    if (!n) return false;
    for (let i = 0; i < n; i++) if (Number(links[i]) !== i) return false;
    return true;
  }
  return false;
}

/** 지금 낼 수 있는 문항 — src/worker/quiz.js questionsOf 와 같은 걸러내기 (내린 문항 빼기) */
function activeIds(course) {
  return (Array.isArray(course.quiz) ? course.quiz : [])
    .filter((q) => q && q.id && !q.retired && ['hotspot', 'orbit-hotspot', 'choice', 'match'].indexOf(q.type) !== -1)
    .map((q) => q.id);
}

/**
 * 기록 한 줄의 quiz 를 서버가 다시 매긴다. 새 quiz 객체를 돌려준다 (입력은 건드리지 않는다).
 * @param quiz    기기가 보낸 row.quiz
 * @param course  사업장 courses 의 그 교육 (없으면 null)
 * @param now     서버 시각 ISO 문자열
 */
export function gradeQuiz(quiz, course, now) {
  const out = { ...quiz, gradedBy: 'server', gradedAt: now };
  const fail = (why) => ({ ...out, score: 0, passed: false, unverified: why });

  if (!course) return fail('no_course');
  const asked = Array.isArray(quiz.asked) ? quiz.asked : null;
  const responses = Array.isArray(quiz.responses) ? quiz.responses : null;
  if (!asked || !asked.length) return fail('no_asked');
  if (!responses || responses.length !== asked.length) return fail('no_responses');

  const byId = {};
  (course.quiz || []).forEach((q) => { if (q && q.id) byId[q.id] = q; });
  /* 낸 문항은 전부 그 교육의 문항이고, 지금 낼 문항을 하나도 빼먹지 않았어야 한다
     (쉬운 문항 하나만 냈다고 우기는 것을 막는다) */
  if (asked.some((id) => !byId[id])) return fail('asked_mismatch');
  if (new Set(asked).size !== asked.length) return fail('asked_mismatch');
  if (activeIds(course).some((id) => asked.indexOf(id) === -1)) return fail('asked_mismatch');

  const answers = asked.map((id, i) => (isRight(byId[id], responses[i]) ? 1 : 0));
  const right = answers.filter((a) => a === 1).length;
  const score = Math.round((right / asked.length) * 100);
  const graded = { ...out, answers, score, passed: score >= PASS_SCORE };
  delete graded.unverified;
  return graded;
}

/**
 * 노동자가 보낸 progress 목록에서 **바뀐 quiz 만** 다시 매긴다.
 * 이미 서버에 같은 quiz 가 있으면(= 전에 매긴 것, 또는 옛 기록) 그대로 둔다.
 */
export function gradeIncoming(incoming, base, courses, now) {
  if (!Array.isArray(incoming)) return incoming;
  const keyOf = (r) => r && r.workerId + '|' + r.courseId;
  const prevQuiz = {};
  (Array.isArray(base) ? base : []).forEach((r) => { if (r && r.quiz) prevQuiz[keyOf(r)] = r.quiz; });
  const courseById = {};
  (Array.isArray(courses) ? courses : []).forEach((c) => { if (c && c.id) courseById[c.id] = c; });
  /* 🆕 2026-12-15 (Step 5 점검) 기기 시각은 서버 시각을 넘지 못한다 — 미래 시각으로 병합을 이기는 것을 막는다 */
  const clamp = (v) => (v && Date.parse(v) > Date.parse(now) ? now : v);

  return incoming.map((row) => {
    if (!row) return row;
    const prev = prevQuiz[keyOf(row)];
    const fixed = row.learnedAt ? { ...row, learnedAt: clamp(row.learnedAt) } : row;
    /* 🆕 quiz:null 로 서버의 응시 결과(미통과 포함)를 지우지 못한다 */
    if (!row.quiz || typeof row.quiz !== 'object') return prev && 'quiz' in row ? { ...fixed, quiz: prev } : fixed;
    if (prev && JSON.stringify(prev) === JSON.stringify(row.quiz)) return fixed;
    const graded = gradeQuiz(row.quiz, courseById[row.courseId] || null, now);
    if (graded.at) graded.at = clamp(graded.at);
    /* 🆕 몇 번째 응시·첫 응시 통과는 서버가 앞 기록으로 센다 (대시보드 「최초 통과율」 조작 차단) */
    graded.attempt = prev ? (prev.attempt || 1) + 1 : 1;
    graded.firstPassed = prev ? (prev.firstPassed !== undefined ? prev.firstPassed : !!prev.passed) : graded.passed;
    return { ...fixed, quiz: graded };
  });
}
