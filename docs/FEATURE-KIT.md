# 주간 기능 공용 키트

매주 1등 기능을 `src/features/wNN-*`에 붙일 때 쓰는 공용 규칙과 헬퍼입니다.
코어(투표·제안·승인·롤오버/동점·코어 rate limit)는 건드리지 않습니다.

## 회차(round)별 허용 범위

| Round | 허용 | 비고 |
| --- | --- | --- |
| 1 | 브라우저만 (`localStorage` 등) | 서버 상태·API 없음 |
| 2 | 공용 `feature_kv` 스토어 | `/api/f/:feature/*` + Turnstile + per-feature rate limit |
| 3 | 가산 테이블 **하나** `f_wNN_*` | 코어 테이블 FK 금지. 사용자 텍스트는 기존 `cleanLine` 모더레이션 통과 |
| 4 | 무료 외부 API **하나** (서버 프록시) | 캐시·타임아웃·폴백 UI·일일 호출 상한 필수 |

`registry.ts`의 선택 필드 `round`로 기능을 표시합니다. 서버 allowlist에도 같은 id를 넣습니다.

## 항상 금지

- 로그인 / OAuth
- 개인정보 수집
- 결제
- 파일 업로드
- 아웃바운드 이메일 / SMS
- 스크래핑
- 실시간 / Durable Objects
- 코어 코드·스키마 수정(투표·제안·승인·롤오버 등)

## LLM API (round 4만)

- Cloudflare secrets로만 키 주입 (`LLM_API_KEY` 등). 레포·클라이언트에 키 금지.
- 월 예산 설정(`llm_monthly_budget`)이 **0보다 클 때만** 호출 허용. 기본값 0 → 차단.
- 일일 호출 상한 + 글로벌 킬 스위치(`llm_off=1`) 적용.
- `assertLlmAllowed()`가 예산·킬·일일 한도를 검사합니다. 예산 0이면 바로 거절합니다.

## 킬 스위치

- 설정 키: `feature_off:<featureId>` = `1`이면 끔.
- 서버: `/api/f/:feature/*` → **410** + 한국어 안내.
- 클라이언트: `/api/f/status`의 `off` 목록에 있으면 박물관 목록에서 숨김.
- 관리: `/admin` 기능 목록 토글(확인 대화상자) → `POST /api/admin/features/:id`.

## feature_kv 한도 (코드 강제)

- 값 크기: **2048 bytes** (UTF-8)
- 기능당 키 수: **32**
- `increment`는 단일 SQL로 원자 증가

## 새 기능 체크리스트

`src/features/_template` 주석과 동일합니다. 복사 후 회차에 맞는 항목만 사용하세요.

1. [ ] 폴더 `wNN-이름` 복사 + `registry.ts` 등록 (`round` 기입)
2. [ ] UI는 `@/ui` + `--mip-*`만 (hex 금지)
3. [ ] Round 1: `localStorage`만, 서버 호출 없음
4. [ ] Round 2+: `worker/features` allowlist에 id 추가, Turnstile + `f:<id>` rate limit
5. [ ] Round 3: `f_wNN_*` 한 테이블만, FK 없음, 텍스트는 `cleanLine`
6. [ ] Round 4: 프록시 + 캐시/타임아웃/폴백/일일 상한. LLM이면 `assertLlmAllowed`
7. [ ] FeatureErrorBoundary 유지, 코어 동작 미변경
8. [ ] `pnpm test` / `typecheck` / `build`

## API 요약

| Method | Path | 설명 |
| --- | --- | --- |
| GET | `/api/f/status` | `{ off: string[] }` 공개 킬 스위치 목록 |
| GET | `/api/f/:feature/kv/:key` | 값 읽기 |
| PUT | `/api/f/:feature/kv/:key` | 값 쓰기 (Turnstile) |
| POST | `/api/f/:feature/kv/:key/increment` | 원자 증가 (Turnstile) |
| POST | `/api/admin/features/:id` | `{ off: boolean }` 킬 스위치 |
