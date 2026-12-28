---
name: engineering-guide-management
description: HTML Engineering Guide 를 다시 만들거나 메뉴·화면을 고칠 때.
---

# SK-12 · engineering-guide-management

| 항목 | 내용 |
|---|---|
| Skill ID | SK-12 |
| Version | 1.0.0 (2026-12-07) |
| Objective | 레지스트리에서 Guide 를 생성하고 정본과 일치시킨다 |
| Trigger | 레지스트리가 바뀐 PR · Guide 화면 개선 |
| Preconditions | - |
| Quality Gate | QG-13 (`engineering/quality-gates.json`) |
| Approval | 위험도에 따른다 — `POL-12` |
| Policies | `POL-05` (`engineering/policies.json`) |
| Related Skills | `SK-10` |
| Traceability | 결과를 `engineering/registries/` 에 반영 (SK-10) |

## Required Context
- `engineering/guide/index.html`
- `scripts/engineering.mjs`

## Mandatory Procedure
1. node scripts/engineering.mjs guide 로 다시 만든다 (손으로 고치지 않는다)
2. 데이터가 없는 메뉴는 "미정의"로 둔다 — 예시 값을 채우지 않는다
3. 분모가 없는 지표를 퍼센트로 표시하지 않는다
4. 브라우저(file://)로 열어 24개 메뉴를 확인한다
5. check 가 저장본과 생성 결과 일치를 본다

## Decision Rules · Constraints
- 외부 CDN·웹폰트 금지 (오프라인 조회)

## Output
engineering/guide/index.html

## Failure Handling
막히면 멈추고 사용자에게 쉬운 말로 상황을 설명한다. 실행하지 못한 단계는 "미실행"으로 보고한다 (`POL-07-R5`).
