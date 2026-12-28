---
name: project-governance
description: 이 저장소에서 어떤 작업이든 시작할 때. 작업 유형·위험도(Level 1~5)를 정하고 따라야 할 Skill·Policy 를 고른다.
---

# SK-01 · project-governance

| 항목 | 내용 |
|---|---|
| Skill ID | SK-01 |
| Version | 1.0.0 (2026-12-07) |
| Objective | 작업을 분류하고 위험도와 승인 필요 여부를 정한다 |
| Trigger | 모든 개발 요청의 맨 처음 |
| Preconditions | AGENTS.md 를 읽었다 |
| Quality Gate | QG-10 (`engineering/quality-gates.json`) |
| Approval | 위험도에 따른다 — `POL-12` |
| Policies | `POL-01` · `POL-07` · `POL-12` (`engineering/policies.json`) |
| Related Skills | `SK-06` · `SK-10` |
| Traceability | 결과를 `engineering/registries/` 에 반영 (SK-10) |

## Required Context
- `AGENTS.md`
- `engineering/policies.json`
- `engineering/lifecycle.json`

## Mandatory Procedure
1. 요청을 분류한다: 신규 기능 · 기존 기능 확장 · 요구사항 변경 · Bug Fix · Refactoring · 성능 · 보안 · 표준 반영 · 운영 · 문서·설정
2. POL-12-R1 로 위험도 Level 1~5 를 정한다. POL-12-R3 목록에 걸리면 위험도와 무관하게 승인 필요
3. Lifecycle 단계(L00~L10)를 정한다
4. 작업 유형에 맞는 Skill 로 넘긴다 (AGENTS.md 표)
5. 데이터 모양 변경·계정 작업·배포는 시작 전에 사용자에게 한 줄로 확인한다

## Decision Rules · Constraints
- Level 4·5 또는 POL-12-R3 → 구현 전에 사용자 승인, 머지도 사용자가 한다 (POL-12-R2 — 승인 두 번)
- 새 api 함수 파일 → 함수 12개 한도 먼저 본다 (POL-12-R7). 넘으면 기존 함수에 묶는다
- 요구(D04)와 결정(C06)이 부딪히면 멈추고 사용자에게 묻는다 — 어느 쪽도 혼자 고르지 않는다
- 문서만 고치면 Level 1 — SK-07 절차를 줄여 바로 PR

## Output
작업 유형 · 위험도 · Lifecycle 단계 · 다음 Skill

## Failure Handling
막히면 멈추고 사용자에게 쉬운 말로 상황을 설명한다. 실행하지 못한 단계는 "미실행"으로 보고한다 (`POL-07-R5`).
