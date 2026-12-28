---
name: safe-refactoring
description: 기능을 바꾸지 않고 구조를 고칠 때 (대형 파일 분리·중복 제거).
---

# SK-08 · safe-refactoring

| 항목 | 내용 |
|---|---|
| Skill ID | SK-08 |
| Version | 1.0.0 (2026-12-07) |
| Objective | 기존 동작을 보존하며 구조를 개선한다 |
| Trigger | TD 착수 · PH-6 |
| Preconditions | Characterization Test(현재 동작을 고정하는 테스트)가 있다 |
| Quality Gate | QG-08 (`engineering/quality-gates.json`) |
| Approval | 위험도에 따른다 — `POL-12` |
| Policies | `POL-02` · `POL-03` (`engineering/policies.json`) |
| Related Skills | `SK-06` · `SK-09` |
| Traceability | 결과를 `engineering/registries/` 에 반영 (SK-10) |

## Required Context
- `engineering/registries/risks.json`
- `engineering/roadmap.json`

## Mandatory Procedure
1. 리팩터링할 동작을 먼저 테스트로 고정한다 (없으면 그것부터 PR)
2. 한 PR 에 한 가지 구조 변경만
3. 공개 함수·Store 키·API 모양은 그대로 둔다 — 바꾸면 SK-05
4. 전후 테스트 결과 건수가 같아야 한다
5. TD 상태와 evidence 를 갱신한다

## Decision Rules · Constraints
- 기능 변경과 리팩터링을 한 PR 에 섞지 않는다
- 승인 없는 대규모 리팩터링 금지

## Output
PR + TD 갱신

## Failure Handling
막히면 멈추고 사용자에게 쉬운 말로 상황을 설명한다. 실행하지 못한 단계는 "미실행"으로 보고한다 (`POL-07-R5`).
