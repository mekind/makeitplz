# MakeItPlz · 만들어주세요

이 사이트, 다음엔 뭘 붙일까요?

방문자가 토요일부터 금요일까지 기능을 제안하고 투표하면, 금요일 23:59(KST)에 마감하고 바로 다음 회차가 시작됩니다. 1등 기능은 다음 주 목요일 21:00 공개를 목표로 만들며, 늦어도 그 주 금요일 23:59 전까지 배포합니다. 런칭 전 광장은 2027-01-03 21:00까지 2026-12-28 회차를 보여 줍니다. 시즌마다 리셋하지 않습니다.

UI·주간 기능은 [DESIGN.md](./DESIGN.md) 토큰과 `src/ui` 프리미티브를 따릅니다. 에이전트는 [AGENTS.md](./AGENTS.md)를 봅니다.

## 로컬 실행

Node.js 22와 pnpm 10이 필요합니다.

```bash
pnpm install
cp .dev.vars.example .dev.vars
pnpm db:migrate:local
pnpm db:seed:local
pnpm dev
```

서버가 뜬 뒤 한 번 롤오버합니다. 런칭 이후 닫힌 주의 이월은 광장 읽기·쓰기에서도 가드된 lazy rollover로 처리합니다. 시드와 런칭 전 주 이월은 관리자 롤오버가 담당합니다.

```bash
curl -X POST http://127.0.0.1:8788/api/admin/rollover -H "content-type: application/json" --data '{}'
```

브라우저 주소는 [http://127.0.0.1:8788](http://127.0.0.1:8788) 입니다. 이 포트가 Pages Functions와 Vite를 같이 엽니다. `5173`은 Vite만 단독으로 연 주소이고, `/api`는 8788로 프록시됩니다.

- 광장 `/` — 제안, 투표, 금요일 마감과 목요일 공개 목표
- 박물관 `/gallery` — Week 0 포모도로, 픽셀 펫, 한 줄 방명록
- 명예의 전당 `/hall` — 배포된 기능 기록
- 관리 `/admin` — 로컬은 `ENVIRONMENT=development`이고 `ADMIN_DEV_BYPASS=1`일 때만 바로 열립니다. 프로덕션은 `ADMIN_TOKEN`이 필요합니다.

확인:

```bash
pnpm test
pnpm exec tsc --noEmit
pnpm build
```

Cloudflare Pages(`makeitplz.pages.dev`) 배포 순서는 [DEPLOY.md](./DEPLOY.md)에 있습니다.
