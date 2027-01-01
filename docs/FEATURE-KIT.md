# 주간 기능 공용 키트

매주 1등 기능을 `src/features/wNN-*`에 붙일 때 쓰는 공용 규칙과 헬퍼입니다.
코어(투표·제안·승인·롤오버/동점·코어 rate limit)는 건드리지 않습니다.

## 회차(round)별 허용 범위

| Round | 허용 | 비고 |
| --- | --- | --- |
| 1 | 브라우저만 (`localStorage` 등) | 서버 상태·API 없음 |
| 2 | 공용 `feature_kv` 스토어 | 서버 매니페스트 허용 키·연산만. Turnstile + rate limit |
| 3 | 가산 테이블 **하나** `f_wNN_*` | 코어 테이블 FK 금지. 사용자 텍스트는 기존 `cleanLine` 모더레이션 통과 |
| 4 | 무료 외부 API **하나** (서버 프록시) | 캐시·타임아웃·폴백 UI·일일 호출 상한 필수 |

`registry.ts`의 선택 필드 `round`로 기능을 표시합니다. 킬 스위치 id는 `FEATURE_SWITCH_IDS`, Round 2+ KV는 `worker/features/manifest.ts`에 키·연산을 선언합니다.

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
- **현재 월 예산은 금액이 아니라 호출 횟수(CALLS)로 셉니다.** 기본값 0이라 LLM은 막혀 있고, 운영자가 금액 상한을 정하면 그때 돈(money) 기준으로 바꿀 예정입니다.
- 일일 호출 상한은 **전역**(모든 기능·모든 행위자)과 행위자별 둘 다 적용.
- 사용량은 D1 `llm_spend`(일·월 버킷)의 `call_count`에 쌓고, 월 합계가 예산 이상이면 거절.
- 글로벌 킬 스위치(`llm_off=1`).
- `assertLlmAllowed()`가 위 조건을 검사합니다. `llm_spend` 테이블이 없으면 503.

## 킬 스위치

- 설정 키: `feature_off:<featureId>` = `1`이면 끔.
- 서버: `/api/f/:feature/*` → **410**. 방명록은 `/api/guestbook*`도 같은 스위치(`w00-guestbook`)로 막습니다.
- 클라이언트: `/api/f/status`가 오기 전·실패하면 박물관 기능을 숨깁니다(fail closed). 사이트 전역 픽셀 펫도 같은 목록·fail-closed를 따릅니다.
- 관리: `/admin` 토글(확인 대화상자) → `POST /api/admin/features/:id`. `admin_audit`에 남깁니다.

## feature_kv

- 기존 테이블 컬럼은 `value_json`입니다. 이름을 바꾸지 않습니다.
- 값 크기: **2048 bytes** (UTF-8)
- 기능당 키 수: **32**
- 공개 HTTP는 매니페스트에 있는 키만. 모르는 키는 **400**.
- 허용 연산: `get` / `increment`(항상 +1) / `set`(검증기 필수). 범용 public set 없음.
- `set` 문자열은 `cleanLine`과 길이 제한을 통과해야 합니다.
- `_template`는 프로덕션에서 공개 API로 열리지 않습니다.
- 전역 쓰기 상한: IP당 하루 `FEATURE_GLOBAL_WRITE_DAILY_CAP`.

## 새 기능 체크리스트

1. [ ] 폴더 `wNN-이름` 복사 + `registry.ts` 등록 (`round` 기입) + `FEATURE_SWITCH_IDS`에 id 추가
2. [ ] UI는 `@/ui` + `--mip-*`만 (hex 금지)
3. [ ] Round 1: `localStorage`만, 서버 호출 없음
4. [ ] Round 2+: `worker/features/manifest.ts`에 키·연산 선언, Turnstile + `f:<id>` rate limit
5. [ ] Round 3: `f_wNN_*` 한 테이블만, FK 없음, 텍스트는 `cleanLine`
6. [ ] Round 4: 프록시 + 캐시/타임아웃/폴백/일일 상한. LLM이면 `assertLlmAllowed`
7. [ ] FeatureErrorBoundary 유지, 코어 동작 미변경
8. [ ] `pnpm test` / `typecheck` / `build`

## API 요약

| Method | Path | 설명 |
| --- | --- | --- |
| GET | `/api/f/status` | `{ off: string[] }` 공개 킬 스위치 목록 |
| GET | `/api/f/:feature/kv/:key` | 매니페스트 `get` 키만 |
| PUT | `/api/f/:feature/kv/:key` | 매니페스트 `set` + 검증기가 있을 때만 |
| POST | `/api/f/:feature/kv/:key/increment` | +1만 (Turnstile) |
| POST | `/api/admin/features/:id` | `{ off: boolean }` 킬 스위치 + audit |
