---
name: lifecycle-traceability
description: 변경 후 레지스트리·추적 관계·문서를 갱신할 때. 기존 "마무리 루틴"의 기록 부분을 대신한다.
---

# SK-10 · lifecycle-traceability

| 항목 | 내용 |
|---|---|
| Skill ID | SK-10 |
| Version | 1.0.0 (2026-12-07) |
| Objective | 정본 레지스트리를 갱신해 추적 관계를 유지한다 |
| Trigger | 모든 PR 의 마지막 |
| Preconditions | 구현·검증 완료 |
| Quality Gate | QG-10 · QG-13 (`engineering/quality-gates.json`) |
| Approval | 위험도에 따른다 — `POL-12` |
| Policies | `POL-05` · `POL-06` (`engineering/policies.json`) |
| Related Skills | `SK-12` |
| Traceability | 결과를 `engineering/registries/` 에 반영 (SK-10) |

## Required Context
- `engineering/registries`
- `CLAUDE.md`

## Mandatory Procedure
1. 바뀐 것에 맞춰 MOD·IF·DM·RSK/TD·STD 를 고친다 (해결한 TD 는 status Resolved + evidence)
2. 결정이 바뀌었으면 C06, 테스트 건수가 바뀌었으면 D07 (CLAUDE.md 「개발 후 문서 갱신 표」)
3. node scripts/engineering.mjs trace — 오류 0
4. 개발일지 docs/devlog/yesol.md 한 줄
5. 같은 정보를 새 md 로 복사하지 않는다

## Decision Rules · Constraints
- 과거 정보는 git 이력이 정본 — 따로 사본을 두지 않는다

## Output
레지스트리 갱신 (같은 PR)

## Failure Handling
막히면 멈추고 사용자에게 쉬운 말로 상황을 설명한다. 실행하지 못한 단계는 "미실행"으로 보고한다 (`POL-07-R5`).
