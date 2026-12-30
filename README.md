# MakeItPlz · 만들어주세요

아이디어를 모아 사이트를 완성해요. 일은 내 봇들이 해줍니다.

원하는 기능을 제안하고 투표해 주세요. 1등 기능을 AI 봇 팀이 만들어 일요일 밤 9시에 이 사이트에 추가해요. 시즌마다 리셋하지 않습니다.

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

서버가 뜬 뒤 한 번 롤오버합니다. 공개 읽기 요청은 시드나 주차 이월을 하지 않습니다.

```bash
curl -X POST http://127.0.0.1:8788/api/admin/rollover -H "content-type: application/json" --data '{}'
```

브라우저 주소는 [http://127.0.0.1:8788](http://127.0.0.1:8788) 입니다. 이 포트가 Pages Functions와 Vite를 같이 엽니다. `5173`은 Vite만 단독으로 연 주소이고, `/api`는 8788로 프록시됩니다.

- 광장 `/` — 제안, 투표, 일요일 배포 카운트다운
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
