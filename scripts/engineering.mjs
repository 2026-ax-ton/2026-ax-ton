/* Engineering 도구 하나 — 레지스트리 검증·추적·Guide 생성 (Phase 0, 2026-12-07).
   의존성 0. 사용법:
     node scripts/engineering.mjs validate   필수 필드·ID 형식·중복 ID
     node scripts/engineering.mjs trace      ID 참조가 실제로 있는지 (레지스트리 + D04 US · C06 D- · D07 STC)
     node scripts/engineering.mjs check      validate + trace + 파일 존재 + 의존 순환 + Skill + Guide 최신 여부
     node scripts/engineering.mjs guide      engineering/guide/index.html 다시 만들기
   정본은 engineering/*.json · engineering/registries/*.json 이다. Guide 는 생성물이라 손으로 고치지 않는다.
   tests/test-engineering.mjs 가 check 를 run-all 에 묶는다 (QG-01·04·10·12·13). */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ID_RE = /\b(POL-\d{2}(?:-R\d+)?|L\d{2}|MOD-\d{2}|IF-\d{2}|DM-\d{2}|RSK-\d{2}|TD-\d{2}|STD-\d{2}|CTRL-\d{2}|EA-\d{2}|AGT-\d{2}|SK-\d{2}|QG-\d{2}|PH-\d|DOD-\d{2}|US-\d{2}|D-\d{3}|STC-[A-Z0-9]+(?:-\d{3})?)\b/g;
const GUIDE = 'engineering/guide/index.html';

export function load(root) {
  const read = (f) => JSON.parse(fs.readFileSync(path.join(root, f), 'utf8'));
  const schema = read('engineering/schemas.json');
  const reg = {};
  for (const [key, def] of Object.entries(schema.registries)) reg[key] = read(def.file);
  const ext = {};
  for (const [key, def] of Object.entries(schema.externalIds)) {
    if (key.startsWith('$')) continue;
    const text = fs.readFileSync(path.join(root, def.source), 'utf8');
    ext[key] = new Set([...text.matchAll(new RegExp(def.match, 'g'))].map((m) => m[1]));
  }
  const structure = read('engineering/structure.json');
  return { root, schema, reg, ext, structure };
}

function allIds(ctx) {
  const ids = new Map();
  for (const [key, r] of Object.entries(ctx.reg)) for (const it of r.items) ids.set(it.id, key);
  for (const p of ctx.reg.policies.items) for (const rule of p.rules || []) ids.set(rule.id, 'policies');
  return ids;
}

export function validate(ctx) {
  const errors = [];
  const seen = new Map();
  const { enums } = ctx.schema;
  for (const [key, def] of Object.entries(ctx.schema.registries)) {
    const re = new RegExp(def.idPattern);
    for (const it of ctx.reg[key].items) {
      if (!re.test(it.id || '')) errors.push(`${key}: ID 형식이 틀림 — ${it.id}`);
      if (seen.has(it.id)) errors.push(`중복 ID ${it.id} (${seen.get(it.id)} · ${key})`);
      seen.set(it.id, key);
      for (const f of def.required) if (it[f] === undefined || it[f] === '') errors.push(`${it.id}: 필수 필드 없음 — ${f}`);
      for (const f of ['status', 'priority', 'level', 'mode']) if (it[f] !== undefined && !enums[f].includes(it[f])) errors.push(`${it.id}: ${f} 값이 목록에 없음 — ${it[f]}`);
    }
  }
  return errors;
}

/* 레지스트리와 SKILL.md 안에 적힌 모든 ID 가 실제로 있는지 본다. 자기 id 필드는 정의라서 뺀다. */
export function trace(ctx) {
  const errors = [], warnings = [];
  const ids = allIds(ctx);
  const exists = (id) => ids.has(id)
    || (/^US-/.test(id) && ctx.ext.requirement.has(id))
    || (/^D-\d{3}$/.test(id) && ctx.ext.adr.has(id))
    || (/^STC-/.test(id) && ctx.ext.testCase.has(id));
  const scan = (where, value) => {
    const text = typeof value === 'string' ? value : JSON.stringify(value);
    for (const m of text.matchAll(ID_RE)) if (!exists(m[1])) errors.push(`${where}: 없는 ID 참조 — ${m[1]}`);
  };
  for (const [key, r] of Object.entries(ctx.reg)) for (const it of r.items) {
    const { id, ...rest } = it;
    if (it.rules) rest.rules = it.rules.map(({ id: _x, ...r2 }) => r2);
    scan(`${key}/${id}`, rest);
  }
  for (const sk of ctx.reg.skills.items) {
    const f = path.join(ctx.root, sk.path);
    if (fs.existsSync(f)) scan(sk.path, fs.readFileSync(f, 'utf8'));
  }
  // 추적 규칙 — 해결·완료 표시에는 증적이 있어야 한다
  for (const t of ctx.reg.risks.items) {
    if (t.status === 'Resolved' && !t.evidence) errors.push(`${t.id}: Resolved 인데 evidence 없음`);
    if (t.priority === 'P0' && !t.modules && !t.evidence) warnings.push(`${t.id}: P0 인데 연결된 모듈 없음`);
  }
  for (const s of ctx.reg.standards.items) {
    if (/^L[345]$/.test(s.level) && !(s.evidence || (s.tests && s.tests.length))) errors.push(`${s.id}: ${s.level} 인데 증적 없음 (POL-11-R2)`);
  }
  for (const m of ctx.reg.modules.items) if (!m.tests || !m.tests.length) warnings.push(`${m.id}: 연결된 테스트 없음`);
  errors.push(...drift(ctx.reg));
  return { errors, warnings };
}

/* 🆕 2026-12-18 (Step 5 점검 잔여) — 같은 사실을 두 곳에 적은 것이 서로 어긋나는지 본다.
   점검 때 실제로 어긋났던 것: RSK-06 Open ↔ TD-06 Resolved, POL-09 를 고치고 version 을 안 올림 */
export function drift(reg) {
  const errors = [];
  const byId = new Map(reg.risks.items.map((x) => [x.id, x]));
  const done = (x) => x && x.status === 'Resolved';
  for (const r of reg.risks.items) {
    const td = r.fixedBy && byId.get(r.fixedBy);
    if (td && done(r) !== done(td)) errors.push(`${r.id}(${r.status}) ↔ ${td.id}(${td.status}): 같은 위험인데 해결 여부가 다름`);
  }
  for (const p of reg.roadmap.plan || []) {
    if (p.status !== 'Done') continue;
    for (const id of String(p.item).match(/\b(?:TD|RSK)-\d{2}\b/g) || []) {
      if (byId.has(id) && !done(byId.get(id))) errors.push(`roadmap ${p.id}: Done 인데 ${id} 가 ${byId.get(id).status}`);
    }
  }
  for (const p of reg.policies.items) {
    const last = Array.isArray(p.history) && p.history.length ? p.history[p.history.length - 1].version : null;
    if (last && last !== p.version) errors.push(`${p.id}: version ${p.version} 인데 history 마지막은 ${last} (POL-12-R6)`);
  }
  return errors;
}

/* POL-12-R7 — Vercel Hobby 함수 한도 (C06 D-044). _ 로 시작하는 파일·폴더는 함수가 아니다 */
export const FUNCTION_LIMIT = 12;
export function apiFunctions(root) {
  const out = [];
  const walk = (dir, rel) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.name.startsWith('_') || e.name.startsWith('.')) continue;
      if (e.isDirectory()) walk(path.join(dir, e.name), rel + e.name + '/');
      else if (/\.(m?js|ts)$/.test(e.name)) out.push(rel + e.name);
    }
  };
  walk(path.join(root, 'api'), 'api/');
  return out.sort();
}

/* 지원 언어 정본 = src/assets/store.js LANGUAGES. 서버 번역 허용 목록(api/_shared.mjs LANG_NAMES)은
   그 위집합이어야 한다 — 화면에 있는 언어를 서버가 거절하면 번역이 조용히 멈춘다 */
export function languageGap(storeSrc, sharedSrc) {
  const block = /var LANGUAGES = \[([\s\S]*?)\];/.exec(storeSrc);
  const names = /export const LANG_NAMES = \{([\s\S]*?)\};/.exec(sharedSrc);
  if (!block || !names) return ['언어 목록을 찾지 못함 (store.js LANGUAGES · _shared.mjs LANG_NAMES)'];
  const ui = [...block[1].matchAll(/code: '([a-z]{2,3})'/g)].map((m) => m[1]).filter((c) => c !== 'ko');
  const api = new Set([...names[1].matchAll(/^\s*([a-z]{2,3}):/gm)].map((m) => m[1]));
  return ui.filter((c) => !api.has(c)).map((c) => `언어 ${c}: 화면(store.js)에는 있는데 서버 번역(LANG_NAMES)에는 없음`);
}

function fileRefs(ctx) {
  const refs = [];
  const add = (where, p) => { if (typeof p === 'string' && /^[\w.\-/가-힣_]+$/.test(p) && p.includes('/')) refs.push([where, p]); };
  for (const m of ctx.reg.modules.items) { m.paths.forEach((p) => add(m.id, p)); (m.tests || []).forEach((p) => add(m.id, p)); }
  for (const i of ctx.reg.interfaces.items) add(i.id, i.spec);
  for (const d of ctx.reg.dataModels.items) add(d.id, d.source);
  for (const s of ctx.reg.skills.items) add(s.id, s.path);
  for (const s of ctx.reg.standards.items) (s.tests || []).forEach((p) => add(s.id, p));
  for (const p of ctx.reg.policies.items) (p.refs || []).forEach((r) => add(p.id, r));
  for (const q of ctx.reg.qualityGates.items) add(q.id, String(q.tool).split(' ')[0]);
  for (const c of ctx.structure.current) add('structure', c.path);
  for (const m of ctx.structure.migration || []) [...m.files, ...m.protectedBy].forEach((p) => add('migration ' + m.step, p));
  return refs;
}

/* 🆕 2026-12-18 (B1 · PH-2) — 모듈 의존을 코드에서 뽑는다. 레지스트리 dependsOn 과 같아야 한다.
   브라우저(src/) = 다른 파일이 `var Name = ` 으로 만든 전역을 `Name.` 으로 부르면 의존.
   서버·스크립트(.mjs) = 상대 경로 import. 주석 안의 이름은 세지 않는다.
   ponytail: 정규식으로 본다 — 문자열 안의 'Store.' 도 센다. 틀리게 잡히면 그때 파서로 */
function moduleFiles(ctx, m) {
  return m.paths.flatMap((p) => {
    const full = path.join(ctx.root, p);
    if (!fs.existsSync(full)) return [];
    if (fs.statSync(full).isDirectory()) return fs.readdirSync(full, { recursive: true }).map((f) => path.posix.join(p, f.replace(/\\/g, '/')));
    return [p];
  }).filter((f) => /\.m?js$/.test(f));
}
export function codeDeps(ctx) {
  const owner = new Map();
  for (const m of ctx.reg.modules.items) for (const f of moduleFiles(ctx, m)) owner.set(f, m.id);
  const read = (f) => fs.readFileSync(path.join(ctx.root, f), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
  const globals = [];
  for (const f of owner.keys()) if (f.startsWith('src/')) for (const g of read(f).matchAll(/^var ([A-Z][A-Za-z0-9]+) = /gm)) globals.push([g[1], f]);
  const out = new Map();
  for (const m of ctx.reg.modules.items) {
    const deps = new Set();
    for (const f of moduleFiles(ctx, m)) {
      const s = read(f);
      if (f.startsWith('src/')) for (const [g, gf] of globals) { if (gf !== f && new RegExp('\\b' + g + '\\.').test(s)) deps.add(owner.get(gf)); }
      else for (const im of s.matchAll(/from '(\.{1,2}\/[^']+)'/g)) {
        const t = path.posix.normalize(path.posix.join(path.posix.dirname(f), im[1]));
        if (owner.has(t)) deps.add(owner.get(t));
      }
    }
    deps.delete(m.id);
    out.set(m.id, [...deps].sort());
  }
  return out;
}
export function depDrift(ctx) {
  const errors = [];
  for (const [id, code] of codeDeps(ctx)) {
    const reg = [...(ctx.reg.modules.items.find((m) => m.id === id).dependsOn || [])].sort();
    if (code.join() !== reg.join()) errors.push(`${id}: dependsOn [${reg}] 인데 코드는 [${code}] (B1 · PH-2)`);
  }
  const owned = new Set(ctx.reg.modules.items.flatMap((m) => m.tests || []));
  for (const t of fs.readdirSync(path.join(ctx.root, 'tests')).filter((f) => /^test-.*\.m?js$/.test(f))) {
    if (!owned.has('tests/' + t)) errors.push(`tests/${t}: 어느 모듈의 tests 에도 없음`);
  }
  return errors;
}

function cycles(ctx) {
  const dep = new Map(ctx.reg.modules.items.map((m) => [m.id, m.dependsOn || []]));
  const out = [];
  for (const start of dep.keys()) {
    const stack = [[start, [start]]];
    while (stack.length) {
      const [node, trail] = stack.pop();
      for (const next of dep.get(node) || []) {
        if (next === start) out.push(trail.concat(next).join(' → '));
        else if (!trail.includes(next)) stack.push([next, trail.concat(next)]);
      }
    }
  }
  return [...new Set(out)];
}

export function check(ctx) {
  const errors = validate(ctx);
  const t = trace(ctx);
  errors.push(...t.errors);
  for (const [where, p] of fileRefs(ctx)) if (!fs.existsSync(path.join(ctx.root, p))) errors.push(`${where}: 없는 파일 — ${p}`);
  /* 알려진 순환(modules.json knownCycles, 고칠 과제가 있는 것) 안에서 도는 것은 넘어간다 */
  const known = (ctx.reg.modules.knownCycles || []).map((k) => new Set(k.modules));
  for (const c of cycles(ctx)) if (!known.some((k) => c.split(' → ').every((id) => k.has(id)))) errors.push(`모듈 의존 순환 — ${c}`);
  errors.push(...depDrift(ctx));
  const fns = apiFunctions(ctx.root);
  if (fns.length > FUNCTION_LIMIT) errors.push(`api 함수 ${fns.length}개 — 한도 ${FUNCTION_LIMIT}개 초과 (POL-12-R7 · D-044): ${fns.join(' ')}`);
  errors.push(...languageGap(fs.readFileSync(path.join(ctx.root, 'src/assets/store.js'), 'utf8'), fs.readFileSync(path.join(ctx.root, 'api/_shared.mjs'), 'utf8')));
  for (const sk of ctx.reg.skills.items) {
    const f = path.join(ctx.root, sk.path);
    if (!fs.existsSync(f)) continue;
    const text = fs.readFileSync(f, 'utf8');
    if (!new RegExp(`^---\\nname: ${sk.name}\\n`).test(text.replace(/\r\n/g, '\n'))) errors.push(`${sk.id}: SKILL.md 앞머리 name 이 ${sk.name} 이 아님`);
    if (!text.includes(sk.id)) errors.push(`${sk.id}: SKILL.md 에 Skill ID 가 없음`);
  }
  const gf = path.join(ctx.root, GUIDE);
  if (!fs.existsSync(gf) || fs.readFileSync(gf, 'utf8').replace(/\r\n/g, '\n') !== renderGuide(ctx)) errors.push(`${GUIDE} 가 레지스트리와 다름 — node scripts/engineering.mjs guide`);
  return { errors, warnings: t.warnings };
}

/* ---------- Guide ---------- */
const esc = (v) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const cell = (v) => Array.isArray(v) ? v.map(esc).join('<br>') : (v && typeof v === 'object') ? esc(JSON.stringify(v)) : esc(v);
const linkIds = (html) => html.replace(ID_RE, (id) => /^(POL|L\d|MOD|IF|DM|RSK|TD|STD|CTRL|EA|AGT|SK|QG|PH|DOD)/.test(id) ? `<a href="#${id.replace(/-R\d+$/, '')}">${id}</a>` : id);
function table(items, cols) {
  if (!items || !items.length) return '<p class="undef">미정의 — 아직 데이터가 없습니다.</p>';
  const head = cols.map(([, label]) => `<th>${esc(label)}</th>`).join('');
  const rows = items.map((it) => `<tr id="${esc(it.id || '')}" data-status="${esc(it.status || it.level || it.mode || '')}">${cols.map(([k]) => `<td>${linkIds(cell(it[k]))}</td>`).join('')}</tr>`).join('\n');
  return `<table><thead><tr>${head}</tr></thead><tbody>\n${rows}\n</tbody></table>`;
}
const count = (arr, f) => arr.filter(f).length;

export function renderGuide(ctx) {
  const R = ctx.reg;
  const t = trace(ctx);
  const updated = Object.values(R).map((r) => r.updated).filter(Boolean).sort().at(-1);
  const pol = R.policies.items;
  const tdOpen = count(R.risks.items, (x) => x.status !== 'Resolved');
  const p0Open = count(R.risks.items, (x) => x.priority === 'P0' && x.status !== 'Resolved');
  const qgAuto = count(R.qualityGates.items, (q) => q.mode === 'auto');
  const dodPass = count(R.readiness.items, (d) => d.status === 'Pass');
  const sections = [
    ['overview', 'Project Overview · 프로젝트 개요', `<p><b>SAFE-LANG</b> — 이주노동자 안전교육 이해도 검증 플랫폼. 정적 HTML + 바닐라 JS(<code>src/</code>, 의존성 0) · Vercel 서버 함수(<code>api/</code>) · Neon Postgres · Vercel Blob.</p>
<div class="cards">
<div><b>${R.modules.items.length}</b>모듈</div><div><b>${R.interfaces.items.length}</b>인터페이스</div><div><b>${ctx.ext.requirement.size}</b>요구사항 (D04 US)</div><div><b>${ctx.ext.adr.size}</b>설계 결정 (C06)</div>
<div><b>${p0Open}</b>미해결 P0</div><div><b>${tdOpen}</b>미해결 위험·부채</div><div><b>${qgAuto}/${R.qualityGates.items.length}</b>자동 Quality Gate</div><div><b>${dodPass}/${R.readiness.items.length}</b>Phase 0 DoD Pass</div>
</div><p class="note">숫자는 레지스트리에서 계산합니다. 테스트 통과율 같은 지표는 분모가 레지스트리에 없어 표시하지 않습니다.</p>`],
    ['governance', 'Engineering Governance · 정책', table(pol, [['id', 'ID'], ['name', '정책'], ['purpose', '목적'], ['scope', '범위'], ['status', '상태'], ['verification', '검증'], ['version', '버전'], ['refs', '정본 문서']]) +
      pol.filter((p) => p.rules).map((p) => `<h3 id="${p.id}-rules">${esc(p.id)} ${esc(p.name)} — 규칙</h3>` + table(p.rules, [['id', 'ID'], ['text', '규칙'], ['check', '확인 방식']])).join('')],
    ['structure', 'Project Directory Structure · 폴더 구조', '<h3>현재</h3>' + table(ctx.structure.current, [['path', '폴더'], ['role', '역할']]) + '<h3>목표 (아직 옮기지 않음)</h3>' + table(ctx.structure.target, [['path', '목표'], ['from', '현재'], ['when', '시기'], ['status', '상태']]) + '<h3>이전 대응표 (PH-5)</h3>' + table((ctx.structure.migration || []).map((m) => ({ ...m, files: m.files.join(' · '), protectedBy: m.protectedBy.join(' · ') })), [['step', '걸음'], ['adr', '결정'], ['what', '무엇'], ['files', '바뀌는 파일'], ['protectedBy', '전후로 같아야 하는 검사'], ['dataShape', '데이터 모양']])],
    ['lifecycle', 'Lifecycle Management · 단계', table(R.lifecycle.items, [['id', 'ID'], ['name', '단계'], ['c04', 'C04 게이트'], ['purpose', '목적'], ['entry', '시작 조건'], ['exit', '완료 조건'], ['approval', '승인'], ['skills', 'Skill'], ['gates', 'Gate']])],
    ['requirements', 'Requirements Management · 요구사항', `<p>요구사항 정본은 <code>docs/documentations/40_캡스톤산출물/D04_프로덕트백로그.md</code> 입니다 (스토리 <b>${ctx.ext.requirement.size}</b>개). 레지스트리로 복제하지 않고 ID 존재만 확인합니다. 스토리별 승인·구현·검증 상태 필드는 <span class="undef">미정의</span> — PH-2 에서 연결합니다.</p>`],
    ['architecture', 'Architecture Overview · 구조', `<p>브라우저 화면 → <code>net.js</code>(유일한 서버 호출 창구) → <code>/api</code> 함수 → Neon(docs JSONB 중심) · Blob. 모듈 의존 관계:</p>` + table(R.modules.items.filter((m) => (m.dependsOn || []).length), [['id', '모듈'], ['name', '이름'], ['dependsOn', '의존']])],
    ['modules', 'Module Catalog · 모듈', table(R.modules.items, [['id', 'ID'], ['name', '모듈'], ['purpose', '책임'], ['paths', '경로'], ['interfaces', '인터페이스'], ['risks', '위험·부채'], ['tests', '테스트'], ['status', '상태'], ['notes', '비고']])],
    ['interfaces', 'Interface Catalog · 인터페이스', table(R.interfaces.items, [['id', 'ID'], ['name', '인터페이스'], ['kind', '종류'], ['module', '모듈'], ['auth', '인증'], ['spec', '정본'], ['status', '상태']])],
    ['data', 'Data Model · 데이터', table(R.dataModels.items, [['id', 'ID'], ['name', '이름'], ['kind', '종류'], ['source', '정본'], ['owner', '소유 모듈'], ['risks', '위험·부채'], ['status', '상태'], ['notes', '비고']])],
    ['decisions', 'Architecture Decisions · 설계 결정', `<p>정본: <code>docs/documentations/00_개발컨벤션/C06_결정기록.md</code> — 결정 <b>${ctx.ext.adr.size}</b>개 (${esc([...ctx.ext.adr].sort().at(-1) || '-')} 가 최신). 미해결 결정 목록 필드는 <span class="undef">미정의</span>.</p>`],
    ['eng-agents', 'Engineering Agent Catalog', table(R.agents.items.filter((a) => a.id.startsWith('EA')), [['id', 'ID'], ['name', 'Agent'], ['responsibility', '책임'], ['permissions', '권한'], ['input', '입력'], ['output', '출력'], ['skills', 'Skill'], ['status', '상태']])],
    ['product-agents', 'Product Agent Catalog', table(R.agents.items.filter((a) => a.id.startsWith('AGT')), [['id', 'ID'], ['name', 'Agent'], ['responsibility', '역할'], ['status', '상태'], ['impl', '현재 구현'], ['model', '모델'], ['humanApproval', '사람 승인']]) + '<h3>공통 기능 현황</h3>' + table(Object.entries(R.agents.productAgentCommon).filter(([k]) => k !== '$comment').map(([k, v]) => ({ k, v })), [['k', '영역'], ['v', '현재']])],
    ['skills', 'Engineering Skill Catalog', table(R.skills.items, [['id', 'ID'], ['name', 'Skill'], ['path', '위치'], ['lifecycle', '단계'], ['related', '관련 Skill']])],
    ['traceability', 'Traceability · 추적', `<p>검사 결과: 오류 <b>${t.errors.length}</b> · 경고 <b>${t.warnings.length}</b></p>` + (t.errors.length ? '<ul class="bad">' + t.errors.map((e) => `<li>${esc(e)}</li>`).join('') + '</ul>' : '') + (t.warnings.length ? '<ul class="warn">' + t.warnings.map((e) => `<li>${esc(e)}</li>`).join('') + '</ul>' : '') +
      '<h3>위험·부채 → 모듈 → 테스트</h3>' + table(R.risks.items.filter((x) => x.modules).map((x) => ({ id: x.id, title: x.title, modules: x.modules, tests: x.modules.flatMap((mid) => (R.modules.items.find((m) => m.id === mid) || {}).tests || []) })), [['id', 'ID'], ['title', '항목'], ['modules', '모듈'], ['tests', '관련 테스트']])],
    ['standards', 'International Standards · 국제 표준', '<p class="note">수준은 내부 관리 수준이며 인증 등급이 아닙니다. 표준 원문을 확인하지 않아 판(edition)은 모두 검증 필요입니다.</p>' + table(R.standards.items.filter((s) => s.id.startsWith('STD')), [['id', 'ID'], ['name', '표준'], ['area', '영역'], ['applicability', '적용성'], ['edition', '판'], ['level', '수준'], ['kind', '구분']])],
    ['compliance', 'Compliance Assessment · 통제', table(R.standards.items.filter((s) => s.id.startsWith('CTRL')), [['id', 'ID'], ['name', '통제'], ['standards', '관련 표준'], ['policy', '정책'], ['level', '수준'], ['tests', '증적(테스트)']])],
    ['quality', 'Quality & Test · 품질', table(R.qualityGates.items, [['id', 'ID'], ['name', 'Gate'], ['mode', '방식'], ['applies', '적용 조건'], ['tool', '도구'], ['pass', '통과 조건'], ['onFail', '실패 시']])],
    ['security', 'Security & Safety · 보안·안전', table(R.risks.items.filter((x) => x.id.startsWith('RSK')), [['id', 'ID'], ['title', '위험'], ['priority', '우선'], ['status', '상태'], ['modules', '모듈'], ['fixedBy', '해결 과제'], ['source', '출처']]) + '<p>규칙: <a href="#POL-08">POL-08</a> 보안 · <a href="#POL-09">POL-09</a> 안전.</p>'],
    ['change', 'Change Management · 변경 관리', '<p>모든 변경은 작업 브랜치 → PR → <code>run-all</code> 통과 → yesol 머지. 위험도 Level 1~5 와 승인 기준은 <a href="#POL-12">POL-12</a>, 9단계 절차는 Skill <a href="#SK-06">SK-06</a>·<a href="#SK-07">SK-07</a>, PR 템플릿은 <code>.github/pull_request_template.md</code>. 변경 요청(CR) 레지스트리는 <span class="undef">미정의</span> — GitHub PR 번호를 CR 로 씁니다.</p>'],
    ['debt', 'Technical Debt & Risk · 기술 부채', table(R.risks.items.filter((x) => x.id.startsWith('TD')), [['id', 'ID'], ['title', '과제'], ['priority', '우선'], ['status', '상태'], ['modules', '모듈'], ['roadmap', 'Phase'], ['evidence', '증적'], ['source', '출처']])],
    ['release', 'Release Management · 배포', '<p>배포 = <code>develop → main</code> PR (Vercel 자동). 규칙 <a href="#POL-13">POL-13</a>. 배포 주소 https://2026-ax-ton.vercel.app. Release(REL) 레지스트리는 <span class="undef">미정의</span> — 첫 baseline 태그부터 기록합니다.</p>'],
    ['operations', 'Operation & Maintenance · 운영', '<p>운영 책임자 yesol (C06 D-056). 규칙 <a href="#POL-14">POL-14</a>, 체크리스트 <code>docs/documentations/20_기술명세/A04_운영준비-체크리스트.md</code>. 장애(INC) 기록: <span class="undef">미정의</span> — 아직 기록된 장애가 없습니다.</p>'],
    ['onboarding', 'Developer Onboarding · 시작하기', `<ol><li><code>AGENTS.md</code> 를 읽는다 (사람·에이전트 공통 입구)</li><li><code>npm ci</code> → <code>npm test</code> (jsdom 은 devDependencies — C06 D-057)</li><li><code>src/index.html</code> 을 브라우저로 열고 「예시 데이터 채우기」</li><li>작업 유형에 맞는 Skill(<a href="#SK-01">SK-01</a>부터)을 따른다</li><li>레지스트리를 고쳤으면 <code>node scripts/engineering.mjs guide</code></li></ol>`],
    ['roadmap', 'Refactoring Roadmap · 로드맵', table(R.roadmap.items, [['id', 'ID'], ['name', 'Phase'], ['weeks', '주'], ['deepStage', '심층분석 단계'], ['purpose', '목적'], ['prerequisites', '선행'], ['exit', '완료 기준'], ['tasks', '과제'], ['status', '상태']]) + '<h3>실행 순서 (Step 6 승인 2026-12-15)</h3>' + table(R.roadmap.plan || [], [['id', 'ID'], ['group', '묶음'], ['item', '항목'], ['branch', '브랜치'], ['level', '위험도'], ['after', '선행'], ['exit', '완료 기준'], ['status', '상태']]) + '<h3>사용자 작업·결정</h3>' + table(R.roadmap.userTasks || [], [['id', 'ID'], ['task', '내용'], ['when', '언제까지'], ['status', '상태']]) + '<h3>Phase 0 Readiness (DoD)</h3>' + table(R.readiness.items, [['id', 'ID'], ['criterion', '조건'], ['status', '결과'], ['evidence', '근거']])]
  ];
  const nav = sections.map(([id, title], i) => `<a href="#s-${id}">${i + 1}. ${esc(title)}</a>`).join('\n');
  const body = sections.map(([id, title, html], i) => `<section id="s-${id}"><h2>${i + 1}. ${esc(title)}</h2>\n${html}\n</section>`).join('\n');
  return `<!DOCTYPE html>
<html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>SAFE-LANG Project Engineering Guide</title>
<style>
body{margin:0;font:14px/1.55 system-ui,-apple-system,"Segoe UI","Malgun Gothic",sans-serif;color:#1d1d1f;display:flex}
nav{position:sticky;top:0;height:100vh;overflow:auto;width:260px;flex:none;background:#f5f5f7;border-right:1px solid #ddd;padding:12px;box-sizing:border-box}
nav a{display:block;padding:3px 6px;color:#1d1d1f;text-decoration:none;font-size:13px;border-radius:4px}nav a:hover{background:#e5e5ea}
nav input{width:100%;box-sizing:border-box;padding:6px;margin:6px 0 10px;border:1px solid #ccc;border-radius:4px}
main{padding:16px 28px;max-width:1200px;min-width:0}h1{font-size:20px;margin:4px 0}h2{font-size:17px;border-bottom:2px solid #1d1d1f;padding-bottom:4px;margin-top:36px}h3{font-size:14px;margin:18px 0 6px}
table{border-collapse:collapse;width:100%;font-size:12.5px;margin:6px 0}th,td{border:1px solid #d2d2d7;padding:4px 6px;text-align:left;vertical-align:top}th{background:#f5f5f7}
code{background:#f0f0f2;padding:1px 4px;border-radius:3px}.undef{color:#8a5a00;font-weight:600}.note{color:#555;font-size:12.5px}
.cards{display:grid;grid-template-columns:repeat(4,1fr);gap:8px}.cards div{border:1px solid #d2d2d7;border-radius:6px;padding:8px;font-size:12px}.cards b{display:block;font-size:20px}
ul.bad li{color:#b00020}ul.warn li{color:#8a5a00}tr.hide{display:none}:target{background:#fff6d6}
@media (max-width:800px){body{display:block}nav{position:static;width:auto;height:auto}.cards{grid-template-columns:repeat(2,1fr)}}
@media print{nav{display:none}}
</style></head><body>
<nav><b>SAFE-LANG Engineering Guide</b><input id="q" type="search" placeholder="검색 (ID·이름·상태)" aria-label="검색">
${nav}</nav>
<main><h1>SAFE-LANG Project Engineering Guide</h1>
<p class="note">레지스트리 기준일 ${esc(updated)} · baseline ${esc(R.readiness.baseline)} · 생성: <code>node scripts/engineering.mjs guide</code> · 정본: <code>engineering/</code> (이 파일을 손으로 고치지 않습니다)</p>
${body}
</main>
<script>
document.getElementById('q').addEventListener('input',function(e){var q=e.target.value.toLowerCase();document.querySelectorAll('tbody tr').forEach(function(tr){tr.classList.toggle('hide',q&&tr.textContent.toLowerCase().indexOf(q)<0);});});
</script>
</body></html>
`;
}

/* ---------- CLI ---------- */
function main() {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const cmd = process.argv[2] || 'check';
  const ctx = load(root);
  let errors = [], warnings = [];
  if (cmd === 'validate') errors = validate(ctx);
  else if (cmd === 'trace') ({ errors, warnings } = trace(ctx));
  else if (cmd === 'check') ({ errors, warnings } = check(ctx));
  else if (cmd === 'guide') { fs.mkdirSync(path.join(root, 'engineering/guide'), { recursive: true }); fs.writeFileSync(path.join(root, GUIDE), renderGuide(ctx)); console.log(`${GUIDE} 생성`); return; }
  else { console.error('명령: validate | trace | check | guide'); process.exit(2); }
  warnings.forEach((w) => console.log('경고 ' + w));
  errors.forEach((e) => console.log('오류 ' + e));
  console.log(`${cmd}: 오류 ${errors.length} · 경고 ${warnings.length}`);
  if (errors.length) process.exitCode = 1;
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
