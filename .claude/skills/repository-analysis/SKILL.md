---
name: repository-analysis
description: 코드 구조·모듈·기술 부채를 파악해야 할 때. 리팩터링·큰 변경 전 기준선 확보.
---

# SK-03 · repository-analysis

| 항목 | 내용 |
|---|---|
| Skill ID | SK-03 |
| Version | 1.0.0 (2026-12-07) |
| Objective | 현재 저장소를 분석해 레지스트리를 코드와 맞춘다 |
| Trigger | 리팩터링 전 · 레지스트리가 낡았을 때 · 새 사람이 합류했을 때 |
| Preconditions | 작업 브랜치에 있다 |
| Quality Gate | QG-01 (`engineering/quality-gates.json`) |
| Approval | 위험도에 따른다 — `POL-12` |
| Policies | `POL-02` · `POL-05` (`engineering/policies.json`) |
| Related Skills | `SK-06` · `SK-10` |
| Traceability | 결과를 `engineering/registries/` 에 반영 (SK-10) |

## Required Context
- `engineering/registries/modules.json`
- `engineering/registries/interfaces.json`
- `engineering/registries/data-models.json`

## Mandatory Procedure
1. git log·브랜치·커밋 안 된 변경을 확인한다
2. src/·api/·db/ 를 읽고 MOD·IF·DM 레지스트리와 대조한다
3. 각 사실에 상태를 붙인다: Confirmed(코드로 확인) · Inferred · Proposed · Unknown · Not Implemented · Verification Required
4. 대형 파일·중복·순환 의존은 TD 로 risks.json 에 올린다
5. node scripts/engineering.mjs check

## Decision Rules · Constraints
- 확인하지 않은 것을 Confirmed 로 쓰지 않는다
- 분석 결과를 새 md 파일로 남기지 않는다 — 레지스트리를 고친다

## Output
레지스트리 갱신 PR

## Failure Handling
막히면 멈추고 사용자에게 쉬운 말로 상황을 설명한다. 실행하지 못한 단계는 "미실행"으로 보고한다 (`POL-07-R5`).
