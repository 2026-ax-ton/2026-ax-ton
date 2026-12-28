-- 002_courses.sql — 교육을 관계형 표로 (C06 D-063 · TD-08 · 로드맵 C2 첫 단계: 이중 기록)
--
-- 근거: C06 D-063 (교육·응시만 관계형으로) · A02 §14.2
-- 지금 단계: /api/store 가 docs(courses 키)에 저장한 **뒤** 이 표에도 한 교육 = 한 행으로 쓴다.
--           읽기는 아직 docs 에서 한다 (읽기 전환은 다음 PR). 정답 원본은 docs 다.
-- 넘지 않는 선: 노동자 개인정보 열을 두지 않는다 — 교육 내용과 발급 기록만.
-- 여러 번 돌려도 같은 결과가 되게 if not exists 로 쓴다.

create table if not exists courses (
  workplace_id  uuid not null references workplaces,
  id            text not null,                 -- 기기가 정한 교육 id (docs courses[].id)
  status        text not null check (status in ('draft', 'issued')),   -- approved === true 면 issued
  approved_by   text,                          -- 서버가 적은 발급자 user_id (D-061)
  approved_at   timestamptz,                   -- 서버가 적은 발급 시각 (D-061)
  body          jsonb not null,                -- 교육 1건 전체 (상한 D-048)
  position      int not null default 0,        -- docs 목록 안 순서 (화면 순서를 지킨다)
  version       int not null default 1,        -- 행마다 판 — 내용이 바뀔 때만 오른다
  updated_at    timestamptz default now(),
  primary key (workplace_id, id)
);

create index if not exists courses_issued on courses (workplace_id) where status = 'issued';
