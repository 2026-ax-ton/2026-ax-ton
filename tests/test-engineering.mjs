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

report('Engineering 레지스트리 (Phase 0 관리 기준)');
