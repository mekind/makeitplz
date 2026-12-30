# MakeItPlz Cloudflare 배포

대상은 Cloudflare Pages 프로젝트 `makeitplz`이고, 공개 주소는 `https://makeitplz.pages.dev` 입니다. Grok Build에는 올리지 않습니다.

Node.js 22, pnpm 10, Cloudflare 계정 로그인이 필요합니다.

```bash
pnpm install
pnpm exec wrangler login
```

## 1. D1

프로덕션 D1 `makeitplz`의 `database_id`는 `wrangler.toml`에 이미 들어 있습니다 (`d4173d8f-ead1-4977-b43a-aa84b681bfdb`). 바인딩 이름은 `DB`, 데이터베이스 이름은 `makeitplz`입니다. `pages_build_output_dir = "dist"`가 있어야 Pages 배포가 이 파일의 `[vars]`와 D1 바인딩을 읽습니다.

로컬(`wrangler pages dev`, `pnpm db:migrate:local` / `db:seed:local`)은 원격 ID와 무관하게 로컬 D1을 씁니다. 새 계정이라면 아래처럼 만든 뒤 `database_id`만 바꿔 넣으면 됩니다.

```bash
pnpm exec wrangler d1 create makeitplz
```

## 2. 마이그레이션과 Week 0 시드

```bash
pnpm db:migrate:remote
pnpm db:seed:remote
```

`migrations/0001_init.sql`이 테이블을 만들고, `migrations/0002_indexes.sql`이 투표·명예의 전당 인덱스, 제목 중복 방지, 이월 중복 방지, 신고 `ip_hash`를 추가합니다. 이미 같은 주차에 같은 제목이 있으면 가장 먼저 올라온 행만 원래 `title_norm`을 유지하고, 이후 행은 `title_norm` 뒤에 id를 붙여 유니크 인덱스를 만듭니다. `migrations/0003_moderation_guestbook.sql`이 방명록 `status`(pending/published/rejected)와 시드 제안의 가상 닉네임·득표 정정을 넣습니다. `migrations/0004_referral_visits.sql`이 런칭 `?ref=` 채널·KST 일자별 방문 합계 테이블을 추가합니다(기존 테이블은 변경하지 않음). **마이그레이션은 코드 배포 전에 프로덕션 D1에 적용해야 합니다.** `seed/week0.sql`이 Week 0(포모도로, 픽셀 펫, 한 줄 방명록)과 설정 플래그를 넣습니다.

승인 후 공개는 `/admin`의「승인 후 공개」스위치(설정 키 `require_approval`, 기본 `0`/꺼짐)로 켭니다. 켜면 새 제안과 방명록이 `pending`으로 들어가 공개 API·캐시에 나오지 않으며, 관리자가 승인·거부합니다.

공개 읽기 API는 시드나 주차 이월을 실행하지 않습니다. 배포 직후, 그리고 매주 투표 마감 뒤에 관리자 롤오버를 한 번 호출합니다.

런칭 `?ref=` 집계(`0004_referral_visits`) 적용 순서: **원격 D1 마이그레이션 → 코드 배포**. 쓰기는 테이블이 없어도 페이지를 깨지 않습니다(조용히 건너뜀). 관리 화면 집계 읽기 실패 시에는 오류를 표시합니다.

```bash
curl -X POST https://makeitplz.pages.dev/api/admin/rollover \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -H "content-type: application/json" \
  --data '{}'
```

롤오버는 현재 주차 행, 마감된 주차의 2·3위 이월, `candidates_seeded`가 `0`일 때 런칭 후보 10개를 넣습니다. 시드·이월 쓰기는 D1 `batch`(단일 트랜잭션)로 묶여 있고, 실패 시 JSON에 `step`이 포함됩니다. 관리 화면 `/admin`을 열 때도 같은 롤오버를 호출합니다.

Pages는 Workers Logs(`[observability]`)를 지원하지 않습니다. 배포 직후 에러를 보려면 롤오버 전에 테일을 켜 두세요.

```bash
pnpm exec wrangler pages deployment tail --project-name makeitplz --status error
```

로컬:

```bash
cp .dev.vars.example .dev.vars
pnpm db:migrate:local
pnpm db:seed:local
pnpm dev
```

로컬 서버가 뜬 뒤:

```bash
curl -X POST http://127.0.0.1:8788/api/admin/rollover -H "content-type: application/json" --data '{}'
```

## 3. Pages 프로젝트

```bash
pnpm exec wrangler pages project create makeitplz --production-branch main
```

이미 있으면 이 단계는 건너뜁니다.

## 4. 시크릿과 변수

공개 변수(plain-text vars)는 `wrangler.toml`의 `[vars]`에서 관리합니다. `wrangler pages deploy`가 프로젝트의 공개 변수를 이 파일에 적힌 값으로 교체하기 때문입니다. 시크릿은 계속 Cloudflare Pages의 시크릿으로 등록합니다.

프로덕션 `ENVIRONMENT`는 `production`이어야 합니다. 값이 비어 있거나 `development`가 아니면 개발용 우회, 개발용 salt, Turnstile 생략이 모두 거절됩니다. `wrangler.toml`의 `[vars]`에 `ENVIRONMENT = "production"`이 있습니다.

```bash
pnpm exec wrangler pages secret put IP_HASH_SALT --project-name makeitplz
pnpm exec wrangler pages secret put ADMIN_TOKEN --project-name makeitplz
pnpm exec wrangler pages secret put TURNSTILE_SECRET_KEY --project-name makeitplz
```

공개 변수 `TURNSTILE_SITE_KEY`는 시크릿이 아닙니다. Cloudflare Pages → Settings → Environment variables(Production)에 넣거나, `wrangler.toml` `[vars]`에 둡니다. 프론트(`/api/home`의 `turnstileSiteKey`)가 위젯을 그릴 때 필요합니다.

- `IP_HASH_SALT`: 비어 있으면 쓰기 요청이 500입니다. 긴 무작위 문자열.
- `ADMIN_TOKEN`: `/api/admin/*`는 `Authorization: Bearer <token>` 또는 `X-Admin-Token`을 상수 시간으로 비교합니다. `*.pages.dev`에서는 이 토큰이 기본 관리자 인증입니다.
- `TURNSTILE_SECRET_KEY`: 프로덕션에서 없으면 제안·투표·신고·방명록이 503으로 닫힙니다. `siteverify`는 5초 안에 끝나야 합니다.
- `TURNSTILE_SITE_KEY`: 공개 사이트 키. 프로덕션 필수. Pages 변수 또는 `wrangler.toml` `[vars]`.
- `TURNSTILE_HOSTNAME`: 선택. 넣으면 siteverify 응답의 hostname이 이 값과 같아야 합니다. 예: `makeitplz.pages.dev`.

커스텀 도메인에 Cloudflare Access를 걸 때만 아래를 추가합니다. JWT는 JWKS 서명, `aud`, `exp`를 검증합니다. 헤더가 있다는 이유만으로 통과하지 않습니다.

```bash
pnpm exec wrangler pages secret put CF_ACCESS_TEAM_DOMAIN --project-name makeitplz
pnpm exec wrangler pages secret put CF_ACCESS_AUD --project-name makeitplz
```

`CF_ACCESS_TEAM_DOMAIN`은 `팀이름.cloudflareaccess.com` 형식입니다.

로컬에서 위젯까지 보려면 `.dev.vars`에 항상 통과하는 테스트 키를 넣습니다.

```bash
TURNSTILE_SITE_KEY=1x00000000000000000000AA
TURNSTILE_SECRET_KEY=1x0000000000000000000000000000000AA
```

`ADMIN_DEV_BYPASS=1`은 `.dev.vars`에서 `ENVIRONMENT=development`일 때만 동작합니다. Pages 변수나 시크릿에 넣지 마세요.

## 5. 배포

```bash
pnpm build
pnpm exec wrangler pages deploy dist --project-name makeitplz --branch main
```

`public/_routes.json`은 Functions를 `/api/*`와 `/p/*`에만 연결합니다. 정적 파일은 Workers 요청 한도를 쓰지 않습니다. 읽기 API `/api/home`, `/api/hall`, `/api/guestbook`는 프로덕션에서 Cache API에 20초 동안 담습니다.

배포 후 확인:

- `https://makeitplz.pages.dev/api/health`
- 롤오버 호출 뒤 광장 후보
- `/gallery/w00-pomodoro`, `/gallery/w00-guestbook`
- `/hall`
- 가짜 `Cf-Access-*` 헤더만 붙인 `/api/admin/overview`가 401인지

## 6. 관리자

`/admin` 화면은 토큰을 입력하면 `sessionStorage`에 두고 API에 Bearer로 보냅니다. Access를 쓰는 커스텀 도메인에서는 검증된 JWT로도 열립니다.

관리 화면에서 할 수 있는 일:

- 제안을 `구현 불가`로 내리기. 이유 배지와 2~80자 코멘트가 필수이고, 내리면 투표에서 빠집니다.
- 이번 주 1등, 배포 완료, 투표 중 복구, 승인, 가리기
- 방명록 숨기기
- 쓰기 동결, 승인 후 공개
- 주차 롤오버

신고는 서로 다른 IP 해시가 4개 이상일 때만 자동으로 가립니다.

## 7. 지출 한도

Cloudflare 대시보드에서 Workers/Pages와 D1 지출 한도를 먼저 겁니다.

## 8. 다음 주 기능 넣기

1. `src/features/wNN-이름/` 폴더에 기본 export 컴포넌트를 만듭니다.
2. `src/features/registry.ts` 배열에만 항목을 추가합니다.
3. 관리 화면에서 그 제안의 `featureId`를 레지스트리 id로 넣고 배포 완료로 표시합니다.

푸터 표기는 **소스 공개(읽기 전용)** 입니다.
