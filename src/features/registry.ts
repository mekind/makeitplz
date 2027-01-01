import type { ComponentType } from "react";
import { OPERATOR_LABEL } from "@shared/copy";
import { filterOffFeatures, type FeatureRound } from "@shared/featureKit";
import type { FeatureCategory } from "@shared/types";

export interface FeatureModule {
  id: string;
  week: number;
  title: string;
  blurb: string;
  category: FeatureCategory;
  /** 표시용. 시드(Week 0)는 항상 운영자. */
  proposer: string;
  /** 실제 투표 이력일 때만 양수. 시드는 0이며 UI에서 숨깁니다. */
  votes: number;
  /** 운영자가 런칭용으로 넣은 기능. */
  operatorMade: boolean;
  shippedAt: string;
  /**
   * 주간 기능 키트 회차. docs/FEATURE-KIT.md 참고.
   * 1=브라우저만, 2=feature_kv, 3=가산 테이블, 4=외부 API/LLM 가드.
   */
  round?: FeatureRound;
  load: () => Promise<{ default: ComponentType }>;
}

/**
 * 새 주간 기능은 `src/features/_template/` 를 복사해 `src/features/wNN-이름/` 을 만들고
 * 이 배열에만 등록합니다. UI는 `@/ui` + `DESIGN.md` 토큰을 따릅니다.
 * 코어 라우트는 lazy import 라서, 기능 하나가 깨져도 FeatureErrorBoundary 안에서만 멈춥니다.
 * ?safe=1 은 픽셀 펫·별가루·미드나잇 실험을 끕니다.
 * 킬 스위치는 `FEATURE_SWITCH_IDS`, Round 2+ KV는 `worker/features/manifest.ts`에 키·연산을 선언합니다.
 */
export const features: FeatureModule[] = [
  {
    id: "w00-pomodoro",
    week: 0,
    title: "포모도로 타이머",
    blurb: "25분 집중, 5분 휴식. 탭을 벗어나면 딴짓을 기록해요.",
    category: "util",
    proposer: OPERATOR_LABEL,
    votes: 0,
    operatorMade: true,
    shippedAt: "2026-12-13T12:00:00.000Z",
    round: 1,
    load: () => import("./w00-pomodoro/Pomodoro"),
  },
  {
    id: "w00-pixel-pet",
    week: 0,
    title: "픽셀 펫 스위치",
    blurb: "실험실 스위치를 켜면 화면 아래에서 주황 블록 펫이 돌아다녀요.",
    category: "toy",
    proposer: OPERATOR_LABEL,
    votes: 0,
    operatorMade: true,
    shippedAt: "2026-12-13T12:00:00.000Z",
    round: 1,
    load: () => import("./w00-pixel-pet/PixelPetFeature"),
  },
  {
    id: "w00-guestbook",
    week: 0,
    title: "한 줄 방명록",
    blurb: "한 줄만 적는 방명록. 링크는 빼고, 최근 50줄만 남아요.",
    category: "community",
    proposer: OPERATOR_LABEL,
    votes: 0,
    operatorMade: true,
    shippedAt: "2026-12-13T12:00:00.000Z",
    round: 2,
    load: () => import("./w00-guestbook/Guestbook"),
  },
];

export function featureById(id: string | undefined): FeatureModule | undefined {
  return features.find((feature) => feature.id === id);
}

/** Drop features whose kill switch is on (`/api/f/status` → off). */
export function featuresNotOff(offIds: readonly string[]): FeatureModule[] {
  return filterOffFeatures(features, offIds);
}
