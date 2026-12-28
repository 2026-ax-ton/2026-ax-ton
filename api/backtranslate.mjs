/* POST /api/backtranslate — 번역문을 한국어로 되돌린다 (역번역 대조용).

   요청  { text: 1~600자, lang: km|id|vi|ne|th }
   응답  { back, model }            ← status(승인 상태)는 절대 넣지 않는다

   ★ 역번역 쪽에는 원래 한국어 문장을 주지 않는다. 주면 모델이 원문에 맞춰
     "고쳐서" 대조가 무의미해진다 (A02 §5.4).
   ★ 번역과 다른 모델을 쓴다 — 같은 오류를 같이 놓치지 않게 (R-03, A01 질문 3).

   근거: A02 §5.2·§5.4 · SPEC-BE §2.1 */

import {
  LANG_NAMES, MAX_TEXT,
  guardBasic, parseJson, isAllowedLang, readConfig, takeDailyCall,
  callModel, json, fail, log, modelFail,
} from './_shared.mjs';
import { getSql, requireOperator, withDb } from './_db.mjs';

export const config = { maxDuration: 30 }; // A02 §5.2

/** ★ 내보내는 이유는 하나다 — 제출본 빌드(`scripts/build-submission.mjs`)가
 *  이 함수를 그대로 불러 지시문을 **뽑아 간다** (C06 D-034 ②).
 *  두 곳에 손으로 베끼면 서버와 제출본의 AI 가 서로 다른 말을 하게 된다.
 *  Vercel 이 특별히 보는 것은 메서드 이름(GET·POST…)뿐이라 이 이름은 안전하다. */
export function systemText(langName) {
  return `다음 ${langName} 문장을 한국어로 직역한다. 원문을 추측해 고치지 말고 쓰인 그대로 옮긴다. `
    + '부정은 부정으로, 긍정은 긍정으로 옮긴다. 한국어 문장 하나만 출력한다.';
}

async function run(request) {
  const started = Date.now();
  const g = await guardBasic(request);
  if (g.done) return g.done;
  const { cors, text: raw } = g;

  /* ★ 누가 부르는지는 로그인 토큰으로만 안다 — 운영자 계정만 (TD-14 · SEC-04, 2026-12-17).
     예전의 공용 통과 문구는 아는 사람 누구나 쓸 수 있었고, 누가 썼는지도 남지 않았다 */
  const sql = await getSql();
  if (!sql) return fail(500, 'config', '서버 설정 오류입니다.', cors);
  const who = await requireOperator(sql, request, cors);
  if (who.done) return who.done;

  const body = parseJson(raw);
  const text = body && typeof body.text === 'string' ? body.text.trim() : '';
  const lang = body ? body.lang : undefined;

  if (!body || text.length < 1 || text.length > MAX_TEXT || !isAllowedLang(lang)) {
    return fail(400, 'bad_request', '보낸 내용을 읽을 수 없습니다.', cors);
  }

  const cfg = readConfig('AI_MODEL_BACK');
  if (!cfg) {
    log({ route: 'backtranslate', lang, attempt: 0, ms: Date.now() - started, status: 500, err: 'config' });
    return fail(500, 'config', '서버 설정 오류입니다.', cors);
  }

  if (!(await takeDailyCall(cfg.dailyLimit))) {
    log({ route: 'backtranslate', lang, attempt: 0, ms: Date.now() - started, status: 429, err: 'limit' });
    return fail(429, 'limit', '오늘 AI 사용 한도를 넘었습니다.', cors);
  }

  const r = await callModel(cfg, systemText(LANG_NAMES[lang]), text);
  if (r.error) {
    const f = modelFail(r, cors);
    log({ route: 'backtranslate', lang, attempt: 0, ms: Date.now() - started, status: f.status, err: r.error, why: r.why || '' });
    return f.response;
  }

  log({ route: 'backtranslate', lang, attempt: 0, ms: Date.now() - started, status: 200, err: '' });
  return json(200, { back: r.text, model: cfg.model }, cors);
}

/* ★ Vercel 은 이름 있는 메서드 내보내기가 있으면 Web 시그니처(Request → Response)로
   부르고, `default` 가 있으면 옛 Node 방식(req, res)으로 부른다. 둘을 같이 내보내면
   default 가 이겨서 `request.headers.get` 이 없다며 터진다 (2026-10-31 미리보기에서
   FUNCTION_INVOCATION_FAILED 로 확인). **default 를 내보내지 않는다.**

   POST 밖의 메서드도 받아서 우리 405 JSON 을 돌려준다 — 플랫폼이 내는 405 에는
   `{error:'method'}` 가 없다 (A02 §5.2). */
export const handle = withDb('backtranslate', run);

export const GET = handle;
export const POST = handle;
export const PUT = handle;
export const PATCH = handle;
export const DELETE = handle;
export const HEAD = handle;
export const OPTIONS = handle;
