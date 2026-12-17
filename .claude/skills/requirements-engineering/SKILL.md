---
name: requirements-engineering
description: 새 기능·요구사항 변경을 스토리(US)로 정리할 때.
---

# SK-04 · requirements-engineering

| 항목 | 내용 |
|---|---|
| Skill ID | SK-04 |
| Version | 1.0.0 (2026-12-07) |
| Objective | 요청을 D04 스토리(US-nn)와 수용 기준으로 바꾼다 |
| Trigger | 신규 기능 · 요구사항 변경 |
| Preconditions | SK-01 분류 완료 |
| Quality Gate | QG-10 (`engineering/quality-gates.json`) |
| Approval | 위험도에 따른다 — `POL-12` |
| Policies | `POL-01` · `POL-05` (`engineering/policies.json`) |
| Related Skills | `SK-05` · `SK-10` |
| Traceability | 결과를 `engineering/registries/` 에 반영 (SK-10) |

## Required Context
- `docs/documentations/40_캡스톤산출물/D04_프로덕트백로그.md`
- `docs/documentations/30_제품정의/prd`
- `docs/documentations/00_개발컨벤션/C04_개발순서와-게이트.md`

## Mandatory Procedure
1. D04 에 같은·비슷한 스토리가 있는지 먼저 찾는다
2. C04 §5 형식으로 스토리를 쓴다 (누가 · 무엇을 · 왜) + 수용 기준
3. 비기능 후보를 검토한다: 보안·개인정보·안전·신뢰성·가용성·성능·유지보수성·확장성·접근성·현지화·번역 품질·AI 출력 신뢰성·감사·사업장 격리·보존 기간
4. 기존 스토리와 충돌하면 사용자에게 알린다
5. 검토한 후보를 임의로 승인된 요구로 확정하지 않는다

## Decision Rules · Constraints
- 코드에서 확인된 기능과 이해관계자가 승인한 요구를 구분한다

## Output
D04 US-nn (상태: 후보 또는 승인)

## Failure Handling
막히면 멈추고 사용자에게 쉬운 말로 상황을 설명한다. 실행하지 못한 단계는 "미실행"으로 보고한다 (`POL-07-R5`).
