/* Engineering 레지스트리 — Phase 0 관리 기준이 코드와 어긋나지 않는가 (QG-01·04·10·12·13).
   ① 지금 저장소에서 check 오류 0  ② 일부러 망가뜨린 레지스트리를 도구가 잡아내는가.
   레지스트리를 고친 뒤 깨지면: node scripts/engineering.mjs check 로 원인을 보고, guide 를 다시 만든다. */
import { createRequire } from 'module';
import path from 'path';
import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url);
const { ok, eq, report } = require('./harness');
const E = await import('../scripts/engineering.mjs');

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ctx = E.load(root);
const res = E.check(ctx);
eq('★★ 지금 저장소: engineering check 오류 0', res.errors.join('\n'), '');

eq('정책 14종', ctx.reg.policies.items.length, 14);
eq('Lifecycle L00~L10', ctx.reg.lifecycle.items.map((l) => l.id).join(), 'L00,L01,L02,L03,L04,L05,L06,L07,L08,L09,L10');
eq('Skill 12개', ctx.reg.skills.items.length, 12);
eq('Engineering Agent 16 · Product Agent 11', [ctx.reg.agents.items.filter((a) => a.id.startsWith('EA')).length, ctx.reg.agents.items.filter((a) => a.id.startsWith('AGT')).length].join(), '16,11');
eq('Quality Gate 18개', ctx.reg.qualityGates.items.length, 18);
eq('국제 표준 22개', ctx.reg.standards.items.filter((s) => s.id.startsWith('STD')).length, 22);
ok('★ 표준은 증적 없이 L3 이상이 없다 (POL-11-R2)', ctx.reg.standards.items.every((s) => !/^L[345]$/.test(s.level) || (s.tests && s.tests.length) || s.evidence));
ok('D04 요구사항 ID 를 읽었다', ctx.ext.requirement.size > 50);
ok('C06 결정 ID 를 읽었다', ctx.ext.adr.size > 30);
const html = E.renderGuide(ctx);
eq('Guide 메뉴 24개', (html.match(/<section id="s-/g) || []).length, 24);
ok('Guide 에 외부 주소가 없다 (오프라인 조회)', !/(src|href)="https?:/.test(html));

/* 망가뜨려 보기 — 복사본에서 */
const broken = (mutate) => { const c = { ...ctx, reg: JSON.parse(JSON.stringify(ctx.reg)) }; mutate(c.reg); return c; };
const has = (errs, word) => errs.some((e) => e.includes(word));
ok('중복 ID 를 잡는다', has(E.validate(broken((r) => r.modules.items.push({ ...r.modules.items[0] }))), '중복 ID'));
ok('필수 필드 누락을 잡는다', has(E.validate(broken((r) => { delete r.risks.items[0].priority; })), '필수 필드'));
ok('★ 없는 ID 참조를 잡는다', has(E.trace(broken((r) => { r.modules.items[0].risks = ['TD-99']; })).errors, 'TD-99'));
ok('없는 결정(C06) 참조를 잡는다', has(E.trace(broken((r) => { r.modules.items[0].decisions = ['D-999']; })).errors, 'D-999'));
ok('★ 증적 없는 Resolved 를 잡는다', has(E.trace(broken((r) => { r.risks.items[0].status = 'Resolved'; delete r.risks.items[0].evidence; })).errors, 'evidence'));
ok('★ 증적 없는 L3 표준을 잡는다', has(E.trace(broken((r) => { r.standards.items[0].level = 'L3'; })).errors, 'POL-11-R2'));
ok('없는 파일 참조를 잡는다', has(E.check(broken((r) => { r.modules.items[0].paths = ['src/nope.js']; })).errors, 'src/nope.js'));
ok('모듈 의존 순환을 잡는다', has(E.check(broken((r) => { r.modules.items.find((m) => m.id === 'MOD-03').dependsOn = ['MOD-01']; })).errors, '순환'));
ok('Guide 가 낡으면 잡는다', has(E.check(broken((r) => { r.modules.items[0].name += ' (바뀜)'; })).errors, 'guide'));

/* 🆕 2026-12-18 (Step 5 점검 잔여, A5) — 두 곳에 적은 사실이 어긋나는 것 */
ok('★ RSK 와 해결 TD 의 해결 여부가 다르면 잡는다', has(E.drift(broken((r) => { r.risks.items.find((x) => x.id === 'TD-02').status = 'Open'; }).reg), 'RSK-01'));
ok('★ 로드맵 Done 인데 과제가 안 끝났으면 잡는다', has(E.drift(broken((r) => { r.risks.items.find((x) => x.id === 'TD-23').status = 'Open'; }).reg), 'A1'));
ok('★ 정책 version 이 history 와 다르면 잡는다 (POL-12-R6)', has(E.drift(broken((r) => { r.policies.items.find((x) => x.id === 'POL-12').version = '9.9.9'; }).reg), 'POL-12-R6'));
const fns = E.apiFunctions(root);
ok('★ api 함수는 12개 한도 안 (POL-12-R7 · D-044)', fns.length <= E.FUNCTION_LIMIT, fns.length + '개: ' + fns.join(' '));
ok('_ 로 시작하는 공용 파일은 함수로 세지 않는다', !fns.some((f) => /\/_/.test(f)) && fns.includes('api/auth/[op].mjs'));
const fs2 = require('fs');
const storeSrc = fs2.readFileSync(path.join(root, 'src/assets/store.js'), 'utf8');
const sharedSrc = fs2.readFileSync(path.join(root, 'api/_shared.mjs'), 'utf8');
eq('★ 화면 언어는 전부 서버 번역 목록에 있다', E.languageGap(storeSrc, sharedSrc).join(), '');
/* 🆕 2026-12-18 (B1 · PH-2) — dependsOn 이 코드와 같은가, 테스트 파일마다 주인 모듈이 있는가 */
eq('★ 지금 dependsOn 은 코드에서 뽑은 것과 같다', E.depDrift(ctx).join('\n'), '');
ok('★ 코드에 있는 의존을 빼면 잡는다', has(E.depDrift(broken((r) => { r.modules.items.find((x) => x.id === 'MOD-13').dependsOn = []; })), 'MOD-13'));
ok('★ 주인 없는 테스트 파일을 잡는다', has(E.depDrift(broken((r) => { r.modules.items.find((x) => x.id === 'MOD-23').tests = []; })), 'test-backup.mjs'));
ok('알려진 순환(TD-10) 밖의 새 순환은 오류', has(E.check(broken((r) => { r.modules.items.find((x) => x.id === 'MOD-14').dependsOn = ['MOD-13']; })).errors, '순환'));
ok('서버 모듈 사이에는 순환이 없다 (공용 MOD-22 분리 뒤)', [...E.codeDeps(ctx)].every(([id, d]) => !d.includes(id)) && !(E.codeDeps(ctx).get('MOD-22') || []).length);
ok('★ 서버 목록에서 언어가 빠지면 잡는다', has(E.languageGap(storeSrc, sharedSrc.replace(/^\s*th: .*$/m, '')), 'th'));

report('Engineering 레지스트리 (Phase 0 관리 기준)');
