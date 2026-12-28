---
name: project-initialization
description: 새 저장소·새 하위 프로젝트를 이 관리 체계로 시작할 때.
---

# SK-02 · project-initialization

| 항목 | 내용 |
|---|---|
| Skill ID | SK-02 |
| Version | 1.0.0 (2026-12-07) |
| Objective | 새 프로젝트에 AGENTS.md·engineering/ 레지스트리·Skill 을 깐다 |
| Trigger | 새 저장소를 만들거나 이 체계를 다른 저장소에 옮길 때 |
| Preconditions | 사용자가 새 프로젝트를 승인했다 |
| Quality Gate | QG-01 (`engineering/quality-gates.json`) |
| Approval | 위험도에 따른다 — `POL-12` |
| Policies | `POL-01` · `POL-04` (`engineering/policies.json`) |
| Related Skills | `SK-01` · `SK-03` |
| Traceability | 결과를 `engineering/registries/` 에 반영 (SK-10) |

## Required Context
- `engineering/schemas.json`
- `engineering/structure.json`

## Mandatory Procedure
1. 기존 관리 자산(README·CLAUDE.md·문서 체계)을 먼저 찾아 재사용한다 — 새로 만들지 않는다
2. AGENTS.md 와 engineering/schemas.json 을 복사하고 프로젝트에 맞게 줄인다
3. 빈 레지스트리는 만들지 않는다 — 데이터가 있을 때 만든다
4. node scripts/engineering.mjs check 가 통과하게 한다

## Decision Rules · Constraints
- 이 저장소에서는 Phase 0 로 이미 끝났다 — 다시 실행하지 않는다

## Output
AGENTS.md · engineering/*.json

## Failure Handling
막히면 멈추고 사용자에게 쉬운 말로 상황을 설명한다. 실행하지 못한 단계는 "미실행"으로 보고한다 (`POL-07-R5`).
