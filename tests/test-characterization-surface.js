/* 특성 검사 (Characterization) — 브라우저 공용 전역 객체의 겉모양을 얼려 둔다.

   왜: 로드맵 C5(C06 D-065)가 store.js·auth.js·ui.js·seed.js 를 층에 맞춰 나누고, 위층을 부르는
       세 군데(Store→Auth.token · Auth→UI.toast · Seed→UI.voiceSilent)를 끊는다. 화면 11개는
       전역 이름(Store.courses.load …)으로 이 파일들을 부르므로, 나누는 동안 이름 하나가 사라지거나
       종류가 바뀌면 화면이 조용히 깨진다. 이 검사는 이름·종류(function/object/…)만 본다 — 값은 보지 않는다.
       동작은 기존 검사(test-sync-client·test-auth-*·test-demo·test-smoke …)가 본다.

   바뀐 것이 **맞는 변화**일 때만(이름을 일부러 더하거나 뺐을 때): node tests/test-characterization-surface.js --update
       더하는 것은 안전하고 빼는 것은 부르는 화면을 다 확인한다 (CLAUDE.md 「공용 파일을 고칠 때」). */

const fs = require('fs');
const path = require('path');
const { boot, ok, report } = require('./harness');

const GOLDEN = path.join(__dirname, 'characterization', 'browser-surface.json');
/* D-065 의 층에 드는 전역 — Store(MOD-01) · Auth(MOD-02) · UI·I18N·Icons(MOD-04) · Seed·Limits(MOD-06) · Net(MOD-03) */
const NAMES = ['Store', 'Auth', 'UI', 'I18N', 'Icons', 'Seed', 'Limits', 'Net'];

function shape(v, depth) {
  if (v === null) return 'null';
  if (Array.isArray(v)) return 'array';
  if (typeof v !== 'object') return typeof v;
  if (depth === 0) return 'object';
  const out = {};
  Object.keys(v).sort().forEach((k) => { out[k] = shape(v[k], depth - 1); });
  return out;
}

const { win, errors } = boot('index.html');
const now = {};
NAMES.forEach((n) => { now[n] = win[n] === undefined ? 'missing' : shape(win[n], 2); });

if (process.argv.includes('--update')) {
  fs.mkdirSync(path.dirname(GOLDEN), { recursive: true });
  fs.writeFileSync(GOLDEN, JSON.stringify(now, null, 2) + '\n');
  console.log('기준 파일을 새로 썼다: ' + path.relative(process.cwd(), GOLDEN));
}
const golden = fs.existsSync(GOLDEN) ? JSON.parse(fs.readFileSync(GOLDEN, 'utf8')) : null;
ok('기준 파일이 있다 (없으면 --update 로 만든다)', !!golden);
ok('화면 스크립트 오류 0', errors.length === 0, errors.join(' | '));

function walk(g, c, at, out) {
  if (typeof g === 'string' || typeof c === 'string') {
    if (g !== c) out.push(at + ': 기대 ' + JSON.stringify(g) + ' / 실제 ' + JSON.stringify(c));
    return out;
  }
  Object.keys(g).forEach((k) => { if (!(k in c)) out.push(at + '.' + k + ': ★ 사라짐'); else walk(g[k], c[k], at + '.' + k, out); });
  Object.keys(c).forEach((k) => { if (!(k in g)) out.push(at + '.' + k + ': 새로 생김 (맞으면 --update)'); });
  return out;
}
if (golden) {
  NAMES.forEach((n) => {
    const d = golden[n] === undefined ? ['기준 파일에 없음'] : walk(golden[n], now[n], n, []);
    ok('★ ' + n + ' — 이름·종류가 그대로', d.length === 0, d.slice(0, 10).join('\n      '));
  });
}
ok('뜻 있는 것을 얼렸다: Store.courses.load · Auth.current · UI.el 이 함수',
  now.Store.courses && now.Store.courses.load === 'function' && now.Auth.current === 'function' && now.UI.el === 'function');

report('특성 검사 — 브라우저 전역 겉모양 고정 (D-065 층 정리 전후)');
