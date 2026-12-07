---
name: implementation-engineering
description: 기능 추가·버그 수정 코드를 쓸 때. 기존 "진행 루틴"의 구현 부분을 대신한다.
---

# SK-07 · implementation-engineering

| 항목 | 내용 |
|---|---|
| Skill ID | SK-07 |
| Version | 1.0.0 (2026-12-07) |
| Objective | 작업 브랜치에서 구현하고 테스트와 함께 PR 을 연다 |
| Trigger | SK-06 계획이 있다 |
| Preconditions | develop 최신을 받았다 |
| Quality Gate | QG-05 · QG-06 · QG-08 (`engineering/quality-gates.json`) |
| Approval | 위험도에 따른다 — `POL-12` |
| Policies | `POL-03` · `POL-07` (`engineering/policies.json`) |
| Related Skills | `SK-06` · `SK-09` · `SK-10` |
| Traceability | 결과를 `engineering/registries/` 에 반영 (SK-10) |

## Required Context
- `CLAUDE.md`
- `docs/documentations/00_개발컨벤션/C05_개발규칙.md`

## Mandatory Procedure
1. git fetch → develop 에서 작업 브랜치(feat/·fix/·chore/)를 딴다
2. 기준선 검사: npm test — 시작 전에 깨져 있으면 먼저 알린다
3. 구현한다 (코드 규칙: textContent · ES 모듈 금지 · 제3자 요청 0 · 이모지 금지 · 색만으로 구분 금지)
4. 회귀 테스트를 추가한다
5. npm test (engineering check 포함)
6. 레지스트리 갱신(SK-10) → 고친 파일만 git add → 커밋 → push → PR (base develop)

## Decision Rules · Constraints
- main·develop 에서 직접 작업하지 않는다
- --force · reset --hard · --no-verify 금지
- 머지·배포는 사용자가 한다

## Output
PR

## Failure Handling
막히면 멈추고 사용자에게 쉬운 말로 상황을 설명한다. 실행하지 못한 단계는 "미실행"으로 보고한다 (`POL-07-R5`).
