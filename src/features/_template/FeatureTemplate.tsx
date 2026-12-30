import { Button, FeatureShell, Field } from "@/ui";

/**
 * 새 주말 기능 시작점.
 * 1) 이 폴더를 `src/features/wNN-이름/` 으로 복사
 * 2) `registry.ts`에 모듈을 등록
 * 3) 하드코딩 색(#hex) 대신 `@/ui`와 CSS 변수(--mip-*)만 사용
 * 자세한 규칙은 루트 DESIGN.md / AGENTS.md 참고.
 */
export default function FeatureTemplate() {
  return (
    <FeatureShell kicker="WEEK N · 카테고리" title="기능 제목" description="한 줄 설명.">
      <Field label="입력" placeholder="예시 입력" />
      <Button variant="primary">실행</Button>
    </FeatureShell>
  );
}
