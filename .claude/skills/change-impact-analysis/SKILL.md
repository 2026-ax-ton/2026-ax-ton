---
name: change-impact-analysis
description: 코드를 고치기 전에 무엇이 영향받는지 볼 때 — 모든 구현·리팩터링의 앞 단계.
---

# SK-06 · change-impact-analysis

| 항목 | 내용 |
|---|---|
| Skill ID | SK-06 |
| Version | 1.0.0 (2026-12-07) |
| Objective | 변경의 영향 범위를 찾고 구현 계획을 세운다 |
| Trigger | 모든 Level 2 이상 변경 |
| Preconditions | SK-01 분류 완료 |
| Quality Gate | QG-09 (`engineering/quality-gates.json`) |
| Approval | 위험도에 따른다 — `POL-12` |
| Policies | `POL-06` · `POL-12` (`engineering/policies.json`) |
| Related Skills | `SK-07` · `SK-08` |
| Traceability | 결과를 `engineering/registries/` 에 반영 (SK-10) |

## Required Context
- `engineering/registries/modules.json`
- `engineering/registries/interfaces.json`
- `CLAUDE.md`

## Mandatory Procedure
1. 기존 코드에 같은 기능이 있는지 찾는다 (grep + 호출 관계)
2. 영향을 본다: 기존 기능 · 요구 · 모듈 · API · DB · 화면 · 인증 · 다국어 · 교육 콘텐츠 · 데이터 호환 · 보안·안전 · 표준 · 테스트 · 배포
3. Store 키 모양을 바꾸면 그 키를 읽는 화면을 전부 적는다 (CLAUDE.md 「데이터」 표)
4. 구현 계획: 목적 · 관련 US · 고칠/새/지울 파일 · 테스트 계획 · 위험 · Rollback · 승인 필요 여부
5. 계획을 PR 본문 템플릿 칸에 그대로 쓴다

## Decision Rules · Constraints
- 영향을 모르면 Unknown 으로 적고 진행 전에 확인한다

## Output
구현 계획 (PR 본문)

## Failure Handling
막히면 멈추고 사용자에게 쉬운 말로 상황을 설명한다. 실행하지 못한 단계는 "미실행"으로 보고한다 (`POL-07-R5`).
