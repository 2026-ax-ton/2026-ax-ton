---
name: standards-compliance
description: 국제 표준·국내 법규 적용성이나 반영 수준을 다룰 때, 사업 자료에 표준·법규를 쓸 때.
---

# SK-11 · standards-compliance

| 항목 | 내용 |
|---|---|
| Skill ID | SK-11 |
| Version | 1.0.0 (2026-12-07) |
| Objective | 표준 적용성과 반영 수준을 증적 기반으로 관리한다 |
| Trigger | standards.json 변경 · 보안·안전 PR · 발표 자료 표준 언급 |
| Preconditions | - |
| Quality Gate | QG-12 (`engineering/quality-gates.json`) |
| Approval | 위험도에 따른다 — `POL-12` |
| Policies | `POL-11` · `POL-09` (`engineering/policies.json`) |
| Related Skills | `SK-09` |
| Traceability | 결과를 `engineering/registries/` 에 반영 (SK-10) |

## Required Context
- `engineering/registries/standards.json`
- `engineering/policies.json`

## Mandatory Procedure
1. 표준의 정확한 명칭·판·출처를 확인한다. 원문을 못 보면 Verification Required
2. 수준은 코드·테스트·증적으로만 올린다 (L3 이상은 evidence 필수)
3. 조직 인증 요구와 제품 기술 요구를 구분한다
4. IEC 62443 등 OT 표준은 실제 연동 범위를 확인한 뒤에만 판단
5. 국내 법(산업안전보건법·개인정보보호법) 적용 판단은 최신 공식 자료 확인 후

## Decision Rules · Constraints
- "준수한다" · "인증" 표현을 쓰지 않는다 (POL-11)
- AI 교육이 법정 교육 요건을 충족한다고 쓰지 않는다

## Output
standards.json 갱신

## Failure Handling
막히면 멈추고 사용자에게 쉬운 말로 상황을 설명한다. 실행하지 못한 단계는 "미실행"으로 보고한다 (`POL-07-R5`).
