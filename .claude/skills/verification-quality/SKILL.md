---
name: verification-quality
description: PR 을 검증하거나 검토할 때, 배포 전 확인할 때.
---

# SK-09 · verification-quality

| 항목 | 내용 |
|---|---|
| Skill ID | SK-09 |
| Version | 1.0.0 (2026-12-07) |
| Objective | 테스트·Quality Gate 를 돌리고 결과를 정직하게 보고한다 |
| Trigger | PR 생성 후 · 배포 전 |
| Preconditions | 구현 완료 |
| Quality Gate | QG-05 ~ QG-18 (`engineering/quality-gates.json`) |
| Approval | 위험도에 따른다 — `POL-12` |
| Policies | `POL-10` · `POL-13` (`engineering/policies.json`) |
| Related Skills | `SK-07` · `SK-10` |
| Traceability | 결과를 `engineering/registries/` 에 반영 (SK-10) |

## Required Context
- `engineering/quality-gates.json`
- `tests/README.md`

## Mandatory Procedure
1. npm test 전체 (engineering check 포함)
2. QG 중 이 변경에 걸리는 manual 게이트를 PR 에 체크한다
3. 화면이 바뀌면 브라우저로 직접 확인하고 무엇을 봤는지 적는다
4. AI 모델·프롬프트 변경이면 measure-ai 실측 (표본·조건 포함)
5. 실행하지 못한 검사는 "미실행 — 이유"로 적는다

## Decision Rules · Constraints
- 스크립트 통과로 사람 판단 게이트를 대신하지 않는다
- 실패를 숨기거나 테스트를 꺼서 통과시키지 않는다

## Output
PR 의 검증 칸

## Failure Handling
막히면 멈추고 사용자에게 쉬운 말로 상황을 설명한다. 실행하지 못한 단계는 "미실행"으로 보고한다 (`POL-07-R5`).
