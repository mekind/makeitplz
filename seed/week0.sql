-- Week 0 seed. Safe to run more than once.
-- 이번 주 후보와 주차 이월은 POST /api/admin/rollover 가 넣습니다.
-- 공개 읽기 요청은 시드나 이월을 실행하지 않습니다.
-- 시드 기능은 운영자가 만든 런칭용이며, 가상 득표·닉네임을 쓰지 않습니다.

INSERT OR IGNORE INTO settings ("key", value) VALUES
  ('writes_frozen', '0'),
  ('require_approval', '0'),
  ('candidates_seeded', '0');

INSERT OR IGNORE INTO weeks (
  id, label, starts_at, vote_deadline_at, ships_at, carry_processed, finalized
) VALUES (
  'week-0',
  'Week 0 · 시드',
  '2026-12-06T15:00:00.000Z',
  '2026-12-11T14:59:59.000Z',
  '2026-12-13T12:00:00.000Z',
  1,
  1
);

INSERT OR IGNORE INTO proposals (
  id, week_id, title, title_norm, detail, proposer_name, status,
  impossible_reason, impossible_comment, vote_count, carry_count, carry_rank,
  report_count, category, feature_id, source_proposal_id, created_at, shipped_at
) VALUES
(
  'seed-pomodoro',
  'week-0',
  '포모도로 타이머',
  '포모도로 타이머',
  '25분 집중, 5분 휴식. 탭을 벗어나면 딴짓으로 기록해요.',
  '운영자',
  'shipped',
  NULL, NULL, 0, 0, NULL, 0,
  'util',
  'w00-pomodoro',
  NULL,
  '2026-12-07T01:00:00.000Z',
  '2026-12-13T12:00:00.000Z'
),
(
  'seed-pixel-pet',
  'week-0',
  '픽셀 펫 스위치',
  '픽셀 펫 스위치',
  '실험실 스위치를 켜면 화면 아래에서 주황 블록 펫이 돌아다녀요.',
  '운영자',
  'shipped',
  NULL, NULL, 0, 0, NULL, 0,
  'toy',
  'w00-pixel-pet',
  NULL,
  '2026-12-07T02:00:00.000Z',
  '2026-12-13T12:00:00.000Z'
),
(
  'seed-guestbook',
  'week-0',
  '한 줄 방명록',
  '한 줄 방명록',
  '한 줄만 적는 방명록. 링크는 빼고, 최근 50줄만 남아요.',
  '운영자',
  'shipped',
  NULL, NULL, 0, 0, NULL, 0,
  'community',
  'w00-guestbook',
  NULL,
  '2026-12-07T03:00:00.000Z',
  '2026-12-13T12:00:00.000Z'
);
