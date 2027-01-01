# MakeItPlz 만들어주세요

## 이 사이트, 다음엔 뭘 붙일까요?

기능을 제안하고 투표해 주세요. 표를 가장 많이 받은 기능은 AI 봇이 만들어 다음 주에 추가합니다.

- 사이트: [https://makeitplz.pages.dev](https://makeitplz.pages.dev)
- 저장소: [github.com/mekind/makeitplz](https://github.com/mekind/makeitplz)

![MakeItPlz OG](public/og/og-light-v2.png)

일정·운영 문구의 단일 소스는 `shared/week.ts`의 `SCHEDULE`과 `shared/copy.ts`의 `PLAZA_RULES`입니다. 이 README는 그 내용과 맞춰 두었습니다.

프로젝트를 시작한 이유와 운영 방향, 결정 기록은 [프로젝트 이야기](docs/PROJECT-STORY.md)에 있어요.

## 운영 규칙

투표 4회 시험 운영(1/2~1/29) · 목요일 배포 목표 · 큰 기능은 축소 구현

- **시험 운영:** 2027-01-02(토)~2027-01-29(금)에 투표를 4회 진행합니다. 첫 회차는 1/2~1/8의 7일이고, 첫 배포는 1/14(목), 마지막 배포는 2/4(목)이 목표입니다.
- **일정:** 투표는 토요일부터 금요일까지 7일 동안 열려 있고 매주 금요일 23:59에 마감하며, 마감과 동시에 다음 회차가 시작됩니다. 1등 기능은 다음 주 목요일 21:00 배포가 목표이며, 늦어도 그 주 금요일 23:59 마감 전까지 배포합니다.
- **축소 구현:** 1등 기능을 한 주에 쓸 수 있는 4~6시간 안에 그대로 만들기 어려우면 범위를 줄여 구현합니다.
- **차순위:** 축소해도 구현할 수 없으면 사유를 공개하고 다음 순위 기능을 구현합니다.
- **스킵 회차:** 쉬는 회차는 월 1회까지 미리 공지합니다. 목요일 목표보다 늦어지면 X/Threads에 알리고, 그 주 금요일 마감까지 끝내지 못한 기능은 다음 회차에 우선 처리합니다.
- **동점·0표:** 1등과 2등의 표 차이가 2표 이내면 동점처럼 운영자가 고르고 그 이유를 공개합니다. 모두 0표면 그 회차는 1등을 정하지 않습니다.
- **시험 운영 이후:** 기존 기능과 데이터는 유지한 채 계속 운영, 격주 운영, 종료 중 하나를 정합니다.

### 시험 운영 회차 (1–4)

| 회차 | 투표 기간 | 마감 (KST) | 배포 목표 (KST) | 최종 기한 (KST) |
| --- | --- | --- | --- | --- |
| 1 | 1/2–1/8 | 1/8(금) 23:59 | 1/14(목) 21:00 | 1/15(금) 23:59 |
| 2 | 1/9–1/15 | 1/15(금) 23:59 | 1/21(목) 21:00 | 1/22(금) 23:59 |
| 3 | 1/16–1/22 | 1/22(금) 23:59 | 1/28(목) 21:00 | 1/29(금) 23:59 |
| 4 | 1/23–1/29 | 1/29(금) 23:59 | 2/4(목) 21:00 | 2/5(금) 23:59 |

시즌마다 리셋하지 않습니다. 기능은 한 사이트에 계속 쌓입니다.

## 스택

- **프론트:** React 19, React Router, Vite 8, TypeScript
- **API:** Cloudflare Pages Functions, Hono
- **데이터:** Cloudflare D1, Drizzle ORM
- **보안·배포:** Turnstile, Wrangler, Cloudflare Pages (`makeitplz.pages.dev`)
- **패키지:** pnpm 10, Node.js 22+

UI·주간 기능은 [DESIGN.md](./DESIGN.md) 토큰과 `src/ui` 프리미티브를 따릅니다. 에이전트는 [AGENTS.md](./AGENTS.md)를 봅니다. 프로덕션 배포 순서는 [DEPLOY.md](./DEPLOY.md)에 있습니다.

## 로컬 실행

Node.js 22와 pnpm 10이 필요합니다.

```bash
pnpm install
cp .dev.vars.example .dev.vars
pnpm db:migrate:local
pnpm db:seed:local
pnpm dev
```

서버가 뜬 뒤 시드·이월은 관리 화면의 「시드·이월 실행」버튼(확인 대화상자)으로 돌리거나, 아래처럼 한 번 호출합니다. `/admin`을 열기만 해서는 롤오버가 실행되지 않습니다. 런칭 이후 닫힌 주의 이월은 광장 읽기·쓰기에서도 가드된 lazy rollover로 처리합니다. 사전 런칭 주(launchDate 이전)는 관리자 롤오버에서도 건너뜁니다.

```bash
curl -X POST http://127.0.0.1:8788/api/admin/rollover -H "content-type: application/json" --data '{}'
```

브라우저 주소는 [http://127.0.0.1:8788](http://127.0.0.1:8788) 입니다. 이 포트가 Pages Functions와 Vite를 같이 엽니다. `5173`은 Vite만 단독으로 연 주소이고, `/api`는 8788로 프록시됩니다.

- 광장 `/` — 제안, 투표, 금요일 마감과 목요일 공개 목표
- 박물관 `/gallery` — Week 0 포모도로, 픽셀 펫, 한 줄 방명록
- 명예의 전당 `/hall` — 배포된 기능 기록
- 관리 `/admin` — 로컬은 `ENVIRONMENT=development`이고 `ADMIN_DEV_BYPASS=1`일 때만 바로 열립니다. 프로덕션은 `ADMIN_TOKEN`이 필요합니다. 시드·이월은 화면의 실행 버튼으로만 돌립니다.

개발자 참고: 런칭 전 광장은 `SCHEDULE.launchPlazaAt`(2027-01-02 12:00 KST)까지 2026-12-28 회차를 보여 줍니다. 1회차 week id와 `launchDate`는 프로덕션 데이터·운영 스크립트 키를 위해 `2027-01-04`를 유지합니다.

## 테스트

```bash
pnpm test
pnpm typecheck
pnpm build
```

`pnpm test`는 Vitest로 `test/`(주차·API·디자인 토큰·광장 목록·referral 등)를 돌립니다. `pnpm typecheck`는 앱·워커·Node용 `tsc --noEmit`을 함께 실행합니다.

## 구조

```text
src/           프론트 (pages, components, ui, styles)
src/features/  주간 기능 모듈 (+ _template)
shared/        SCHEDULE·카피·타입 (프론트/워커 공유)
worker/        API·롤오버·시드·모더레이션
functions/     Pages Functions 엔트리
migrations/    D1 마이그레이션
seed/          Week 0 시드 SQL
test/          Vitest
public/og/     OG·공유 이미지
```

## 주간 기능 모듈 템플릿

1. `src/features/_template/` 를 `src/features/wNN-이름/` 으로 복사합니다.
2. `FeatureTemplate.tsx`를 기능 컴포넌트로 고치고 `@/ui`와 CSS 변수(`--mip-*`)만 사용합니다. `#hex` 하드코딩은 금지입니다.
3. [`src/features/registry.ts`](./src/features/registry.ts) 배열에만 등록합니다.
4. 관리 화면에서 해당 제안의 `featureId`를 레지스트리 id로 넣고 배포 완료로 표시합니다.

자세한 규칙은 [DESIGN.md](./DESIGN.md), [AGENTS.md](./AGENTS.md)를 봅니다.

## 개인정보

계정은 없고, 도배 방지용으로 IP를 해시해 짧게 보관합니다. 어느 채널로 들어왔는지는 날짜별 합계만 남깁니다. 제안·방명록·투표 쿠키가 남을 수 있습니다. 삭제·정정 요청은 [GitHub Issues](https://github.com/mekind/makeitplz/issues)로 남겨 주세요.

## 라이선스·상태

**소스 공개(읽기 전용).** 코드를 읽고 이슈를 남길 수 있습니다. 문의·요청은 [GitHub Issues](https://github.com/mekind/makeitplz/issues)를 이용하세요. 운영·기여 표기는 [@mekind](https://github.com/mekind)입니다.
