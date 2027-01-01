# MakeItPlz 디자인 시스템

말만 해요. 일요일에 만들어요. — 매주 기능이 쌓여도 **같은 톤**으로 보이게 하는 가벼운 규칙입니다.

## 원칙

1. **한 화면 = 한 구성.** 점 패턴·그림자·둥근 알약(pill) 남발 금지.
2. **보드와 구분선.** 목록은 흰 보드(`--mip-surface`) 안 헤어라인으로 나눕니다.
3. **색 역할이 좁다.** 라임·오렌·바이올렛은 아래 예외만. 그 외 UI는 잉크·면·선 토큰.
4. **토큰만 쓰기.** UI 코드에 `#hex`를 직접 쓰지 말고 `var(--mip-*)` 또는 `@/ui` 컴포넌트를 씁니다.
5. **터치 44px.** 버튼·탭·메뉴 항목은 최소 44px.

## 토큰

단일 소스: [`src/styles/tokens.css`](./src/styles/tokens.css)

| 의미 | 변수 | 라이트 |
| --- | --- | --- |
| 배경 | `--mip-bg` | `#FAF8F4` |
| 면 | `--mip-surface` | `#FFFFFF` |
| 본문 | `--mip-ink` | `#17151F` |
| 보조 | `--mip-ink-2` | `#4A453E` |
| 흐림 | `--mip-muted` | `#756E64` |
| 선 | `--mip-line` / `--mip-line-strong` | `#E8E3DA` / `#D6CFC3` |
| 강조 | `--mip-accent` / `--mip-accent-ink` | `#FF5B2E` / `#C2410C` |
| 1위 | `--mip-lead` | `#C6F432` |
| 포커스 | `--mip-focus` | violet (`#6C4DFF` / 다크 `#8E78FF`) |
| 모서리 | `--mip-radius-control` 10 · `--mip-radius-board` 16 · `--mip-radius-badge` 6 | |
| 폭 | `--mip-page-max` 1080 · `--mip-sidebar` 320 | |

다크 테마는 같은 의미 이름으로 `html[data-theme="dark"]`에서 재정의합니다. 브랜드 오렌지·라임 값은 유지합니다.

글꼴: Pretendard(본문), Space Grotesk(워드마크·숫자 느낌).

### 라임 (`#C6F432` / `--mip-lead`)

**기본:** 현재 1위·공동 1위 뱃지, 1위 행 강조.

**허용된 예외 (그 외 라임 남용 금지):**

- 실험실 스위치 ON (헤더 `.lab-trigger.is-on`, 잉크 아이콘)
- 일요일 배포 순간 연출(스파클·펫 등 브랜드 액센트)
- 로고 / OG·공유 이미지의 브랜드 점·배지

### 바이올렛 (`--mip-focus`)

포커스 링·키보드 포커스·일시적 주의(예: 포모도로 이탈 outline)에만. 장식·버튼 배경으로 쓰지 않습니다.

### 오렌지 (`--mip-accent`)

헤드라인 둘째 줄·D-day·주요 CTA·투표 화살표.

## 컴포넌트 (`src/ui`)

| 컴포넌트 | 용도 |
| --- | --- |
| `Button` | primary / ghost / soft / vote |
| `Field` | 입력 |
| `Badge` | lead / operator / shipped … |
| `Board` · `BoardRow` | 목록 보드·행 |
| `Panel` | 사이드 카드(제안 폼·일정) |
| `Tabs` · `Segmented` | 밑줄 탭 · 정렬 세그먼트 |
| `OverflowMenu` | ··· 공유/신고 |
| `PageHeader` · `FeatureShell` | 페이지·주간 기능 래퍼 |
| `EmptyState` · `ErrorState` · `LoadingState` | 상태 |

스타일 시트: [`src/styles/ui.css`](./src/styles/ui.css) (토큰만 참조).

## Do / Don't

**Do**

- 새 기능은 `FeatureShell`로 감싸기
- 상태 선택은 밑줄 탭, 정렬은 세그먼트
- 아이콘은 `src/ui/icons.tsx` 라인 아이콘

**Don't**

- `border-radius: 999px` 알약 버튼·칩 남발
- 점(dot) 배경, `box-shadow`로 떠 있는 카드
- 라임을 일반 버튼 배경으로 쓰기(1위 뱃지·위 예외 제외)
- 기능 폴더에 `#ff5b2e` 같은 하드코딩 색 (캔버스·명시적 예외 주석 제외)

## 새 주간 기능 레시피

1. `src/features/_template/` 를 `src/features/wNN-이름/` 으로 복사한다.
2. `FeatureTemplate.tsx`를 기능 컴포넌트로 고치고 `@/ui`만 사용한다.
3. [`src/features/registry.ts`](./src/features/registry.ts)에 한 줄 등록한다.
4. 필요하면 `src/styles/global.css`에 **기능 전용 레이아웃만** 최소로 추가한다(색은 토큰).
5. `pnpm test` — `design-tokens` 가드가 기능 코드의 `#hex`를 막는다.
6. 로컬에서 360 / 390 / 1280, 라이트·다크를 한 번씩 본다.

에이전트/자동 코딩 세션은 [`AGENTS.md`](./AGENTS.md)를 따릅니다.
