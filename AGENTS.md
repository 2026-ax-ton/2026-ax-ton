# AGENTS.md — SAFE-LANG 공통 입구

사람 개발자와 코딩 에이전트(Claude Code · Codex 등)가 **작업 전에 먼저 읽는 파일**입니다.
짧게 둡니다. 상세 규칙은 아래가 가리키는 정본에 있습니다. (2026-12-07 Phase 0, 위험도 Level 1)

## 1. 프로젝트 목적
이주노동자가 글자를 읽지 않고도 안전교육을 **이해했는지** 확인하고, 그 기록을 교육 증빙으로 남기는 플랫폼.
정적 HTML + 바닐라 JS(`src/`, 의존성 0) · Vercel 서버 함수(`api/`) · Neon Postgres · Vercel Blob. 배포 https://2026-ax-ton.vercel.app

## 2. Engineering Governance 적용 의무
모든 변경은 `engineering/` 의 정책·레지스트리를 따릅니다. 한눈에 보기: `engineering/guide/index.html` (브라우저로 열기).
정책 14종 `engineering/policies.json` — 새 정책 6개(Agent Governance·Safety·Compliance·Configuration·Release·Operations) + 기존 C 문서 참조 8개.

## 3. Project Context Loading — 작업 전에 확인할 것
1. 이 파일 → 2. 작업 유형에 맞는 Skill(아래 5) → 3. 관련 모듈 `engineering/registries/modules.json` →
4. 관련 요구 `D04`(US-nn) · 결정 `C06`(D-nnn) · 위험 `engineering/registries/risks.json` → 5. `git status` 와 현재 브랜치

## 4. 필수 적용 Skill
모든 작업은 **SK-01 project-governance** 로 시작해 **SK-10 lifecycle-traceability** 로 끝납니다. Skill 정본: `.claude/skills/<이름>/SKILL.md`.

## 5. 작업 유형별 Skill
| 작업 | Skill | 파일 (Codex 등은 이 경로를 직접 연다) |
|---|---|---|
| 시작·분류·위험도 | SK-01 project-governance | `.claude/skills/project-governance/SKILL.md` |
| 새 저장소 | SK-02 project-initialization | `.claude/skills/project-initialization/SKILL.md` |
| 구조 파악·기준선 | SK-03 repository-analysis | `.claude/skills/repository-analysis/SKILL.md` |
| 새 기능·요구 변경 | SK-04 requirements-engineering | `.claude/skills/requirements-engineering/SKILL.md` |
| API·데이터·구조 결정 (Level 4+) | SK-05 architecture-design | `.claude/skills/architecture-design/SKILL.md` |
| 고치기 전 영향 분석 | SK-06 change-impact-analysis | `.claude/skills/change-impact-analysis/SKILL.md` |
| 구현·버그 수정 | SK-07 implementation-engineering | `.claude/skills/implementation-engineering/SKILL.md` |
| 기능 보존 구조 개선 | SK-08 safe-refactoring | `.claude/skills/safe-refactoring/SKILL.md` |
| 검증·리뷰·배포 전 | SK-09 verification-quality | `.claude/skills/verification-quality/SKILL.md` |
| 기록·추적 갱신 | SK-10 lifecycle-traceability | `.claude/skills/lifecycle-traceability/SKILL.md` |
| 표준·법규 | SK-11 standards-compliance | `.claude/skills/standards-compliance/SKILL.md` |
| Guide 재생성 | SK-12 engineering-guide-management | `.claude/skills/engineering-guide-management/SKILL.md` |

## 6. 기존 코드 분석 의무
새로 만들기 전에 같은·비슷한 기능을 찾습니다 (grep + 호출 관계). 대안 순서: 기존 재사용 → 기존 모듈 확장 → 공통 추출 → 리팩터링 → 새 모듈.

## 7. 신규 파일·모듈 생성 기준
기존 구조에 둘 수 있는지 먼저 봅니다. 새 파일은 PR 에 만든 이유를 적습니다 (QG-02). `src/` 에 새 파일을 만들면 `src/sw.js` 목록과 VERSION 을 고칩니다.

## 8. Architecture 준수
`src/` 의존성 0 · ES 모듈 금지 · `file://` 동작 · 제3자 요청 0(같은 출처 `/api` 만, `net.js` 경유) · `localStorage` 대신 `Store`. 상세: `CLAUDE.md` 「코드 규칙」, `C05`.

## 9. 요구사항·설계 결정 준수
요구 정본 `docs/documentations/40_캡스톤산출물/D04_프로덕트백로그.md`, 결정 정본 `docs/documentations/00_개발컨벤션/C06_결정기록.md`. 결정을 바꾸면 새 D-번호, 옛 것은 「대체됨」.

## 10. 테스트·Quality Gate
`npm test` 가 전부 통과해야 머지됩니다 (CI 필수 검사, engineering check 포함). Gate 18개: `engineering/quality-gates.json`.
처음 한 번 `npm ci` (검사 도구 jsdom·PGlite 는 `devDependencies`, C06 D-057·D-068).

## 11. 국제 표준·보안·안전
AI 결과는 `waiting`, 승인은 사람만 · 검수된 문구만 안전 지시 · 신고는 익명 · "면책" 표현 금지 (POL-09).
표준은 내부 관리 수준 L0~L5 이며 **준수·인증을 주장하지 않습니다** (POL-11).

## 12. 문서 정본 관리
같은 정보는 한 곳에만 씁니다 (C03 §3). 작업 결과를 새 md 로 남기지 않고 정본·레지스트리를 고칩니다. 과거 정보는 git 이력.

## 13. Engineering Guide 갱신
레지스트리를 고쳤으면 `node scripts/engineering.mjs guide` (손으로 고치지 않음). `check` 가 낡은 Guide 를 잡습니다.

## 14. Git 작업·기존 변경 보호
`develop` 에서 작업 브랜치(`feat/` `fix/` `chore/`) → PR. `main`·`develop` 직접 작업 금지 · `--force` · `reset --hard` · `--no-verify` 금지 · 남의 커밋 안 된 변경을 덮어쓰지 않음.

## 15. 변경 위험도·승인 (POL-12)
Level 1 문서 · 2 제한적 오류 수정 · 3 신규 기능·내부 구조 · 4 공통 모듈·외부 API·아키텍처 · 5 안전·보안·개인정보·운영 데이터.
**Level 4·5, DB 마이그레이션, 데이터 모양 변경, 배포는 yesol 승인 후.** 에이전트는 자기 변경을 승인하지 않습니다.

## 16. 작업 완료 조건
테스트 추가 · `npm test` 통과 · 레지스트리·Guide 갱신 · PR 본문(템플릿) 작성. 머지·배포는 사람이 합니다.

## 17. 검증 불가·오류 시
실행하지 못한 검사는 "미실행 — 이유"로 적습니다. 확인하지 않은 것을 확인했다고 쓰지 않습니다. 막히면 멈추고 쉬운 말로 설명합니다.

---
운영 책임자: yesol (2026-12-07 운영 인수). 키·비밀번호 값은 읽어 출력하지 않고, 계정·설정 작업은 사용자에게 요청합니다.
