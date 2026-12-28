---
name: architecture-design
description: 모듈 경계·API·데이터 모양·아키텍처 결정이 필요한 변경(Level 4 이상)일 때.
---

# SK-05 · architecture-design

| 항목 | 내용 |
|---|---|
| Skill ID | SK-05 |
| Version | 1.0.0 (2026-12-07) |
| Objective | 구조를 설계하고 결정을 C06 ADR 로 남긴다 |
| Trigger | Level 4 이상 · 새 API · DB 테이블 변경 |
| Preconditions | 관련 US 가 있다 |
| Quality Gate | QG-04 · QG-09 (`engineering/quality-gates.json`) |
| Approval | 위험도에 따른다 — `POL-12` |
| Policies | `POL-02` · `POL-12` (`engineering/policies.json`) |
| Related Skills | `SK-04` · `SK-06` |
| Traceability | 결과를 `engineering/registries/` 에 반영 (SK-10) |

## Required Context
- `docs/documentations/00_개발컨벤션/C06_결정기록.md`
- `docs/documentations/20_기술명세/A02_기술-개발-명세서.md`
- `engineering/registries/modules.json`

## Mandatory Procedure
1. 대안을 비교한다 (기존 재사용 → 기존 모듈 확장 → 공통 추출 → 리팩터링 → 새 모듈 → 새 서비스 순)
2. C06 에 새 D-nnn: 배경 · 결정 · 이유 · 되돌리는 조건 · 결정자
3. 기존 결정을 바꾸면 옛 D 를 「대체됨」으로 남기고 덮어쓰지 않는다
4. MOD·IF·DM 레지스트리를 갱신한다
5. 설계 원칙: 관심사 분리 · 단일 책임 · 낮은 결합 · DRY · KISS · YAGNI · Security/Safety/Privacy by Design · 하위 호환

## Decision Rules · Constraints
- 데이터 모양 변경은 사용자 한 줄 확인
- src/ 의존성 0 · ES 모듈 금지 · file:// 동작은 깨지 않는다 (C05)

## Output
C06 D-nnn · 레지스트리 갱신

## Failure Handling
막히면 멈추고 사용자에게 쉬운 말로 상황을 설명한다. 실행하지 못한 단계는 "미실행"으로 보고한다 (`POL-07-R5`).
