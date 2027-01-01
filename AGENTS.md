# MakeItPlz — agent instructions

이 저장소에서 UI·주간 기능을 만들 때 아래를 따릅니다.

## 디자인 시스템 (필수)

- 읽기: [`DESIGN.md`](./DESIGN.md)
- 토큰: [`src/styles/tokens.css`](./src/styles/tokens.css) — 색·간격·라디우스·폭의 단일 소스
- 프리미티브: [`src/ui/`](./src/ui/) (`Button`, `Field`, `Badge`, `Board`, `Panel`, `Tabs`, `OverflowMenu`, `FeatureShell`, …)
- 기능 파일에 `#` hex / `rgb(` 하드코딩 금지. `var(--mip-*)` 또는 `@/ui`만 사용.
  - 예외: 줄에 `design-tokens:allow-hex` 주석, 또는 파일명에 `.canvas.` 포함(캔버스 등).
- 라임(`--mip-lead` / `#C6F432`)은 1위 강조가 기본. 허용 예외: 실험실 스위치 ON(헤더), 일요일 배포 연출, 로고/OG.
- 바이올렛(`--mip-focus`)은 포커스·일시 주의만. 오렌지는 CTA·헤드라인 둘째 줄·D-day·투표 화살표만.
- 점 패턴 배경·드롭섀도·pill 남발 금지. 보드 16px, 컨트롤 10px, 뱃지 6px.
- 새 기능: `src/features/_template/` 복사 → `registry.ts` 등록 → `FeatureShell` 사용.
- 실험실 스위치는 헤더에 둡니다.

## 제품 규칙 (유지)

- 동작·카피·투표/순위/동점/승인/운영자 뱃지/Turnstile/referral/lab/footer는 깨지 말 것.
- 프로덕션 DB에 제안·투표·방명록·신고를 쓰지 말 것. 로컬/목 데이터로 검증.
- 배포·머지는 사용자가 요청할 때만.

## 검증

```bash
pnpm test
pnpm typecheck
pnpm build
```

브라우저: 360·390·1280, 라이트/다크, 가로 스크롤 없음, 터치 타깃 ≥ 44px.
