import { useEffect, useState } from "react";
import { ApiError, api } from "@/lib/api";
import { getTurnstileToken } from "@/lib/turnstile";
import { Button, FeatureShell } from "@/ui";

/**
 * 새 주간 기능 시작점 (공용 키트 체크리스트).
 *
 * 복사 절차
 * 1) 이 폴더를 `src/features/wNN-이름/` 으로 복사
 * 2) `registry.ts`에 모듈 등록 (`round` 기입)
 * 3) `shared/featureKit.ts`의 FEATURE_SWITCH_IDS에 id 추가 (킬 스위치)
 * 4) Round 2+: `worker/features/manifest.ts`에 키와 연산(get / increment +1 / set+검증기) 선언
 * 5) 하드코딩 색(#hex) 대신 `@/ui`와 CSS 변수(--mip-*)만 사용
 *
 * 회차별 허용 (docs/FEATURE-KIT.md)
 * [ ] Round 1 — 브라우저만 (localStorage). 서버 호출 없음
 * [ ] Round 2 — 공용 feature_kv (/api/f/:id/kv/*). 아래 카운터가 예제
 * [ ] Round 3 — 가산 테이블 하나 f_wNN_* (코어 FK 금지, 텍스트는 cleanLine)
 * [ ] Round 4 — 무료 외부 API 프록시 하나 (캐시·타임아웃·폴백·일일 상한). LLM은 예산>0일 때만
 *
 * 항상 금지: 로그인/OAuth, 개인정보, 결제, 업로드, 메일/SMS, 스크래핑, DO/realtime, 코어 수정
 *
 * 이 예제는 registry에 등록하지 않습니다. Round 2 복사 샘플용입니다.
 */

const FEATURE_ID = "_template";
const COUNTER_KEY = "demo_counter";

export default function FeatureTemplate() {
  const [count, setCount] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [siteKey, setSiteKey] = useState<string | null>(null);

  useEffect(() => {
    void Promise.all([
      api<{ value: string | null }>(`/api/f/${FEATURE_ID}/kv/${COUNTER_KEY}`),
      api<{ turnstileSiteKey: string | null }>("/api/home"),
    ])
      .then(([data, home]) => {
        const n = data.value == null ? 0 : Number(data.value);
        setCount(Number.isFinite(n) ? n : 0);
        setSiteKey(home.turnstileSiteKey);
      })
      .catch((reason: unknown) => {
        setError(reason instanceof ApiError ? reason.message : "카운터를 불러오지 못했어요.");
      });
  }, []);

  async function bump(): Promise<void> {
    setPending(true);
    setError("");
    try {
      const turnstileToken = await getTurnstileToken(siteKey);
      const data = await api<{ value: number }>(`/api/f/${FEATURE_ID}/kv/${COUNTER_KEY}/increment`, {
        method: "POST",
        body: JSON.stringify({ turnstileToken }),
      });
      setCount(data.value);
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : "늘리지 못했어요.");
    } finally {
      setPending(false);
    }
  }

  return (
    <FeatureShell kicker="N주차 카테고리 · Round 2 예제" title="기능 제목" description="공용 KV 카운터 예제. 복사 후 id·키를 바꾸세요.">
      <p className="mono">count: {count == null ? "…" : count}</p>
      {error ? (
        <p className="muted" role="alert">
          {error}
        </p>
      ) : null}
      <Button variant="primary" type="button" disabled={pending} onClick={() => void bump()}>
        +1 (feature_kv increment)
      </Button>
      {siteKey ? <p className="turnstile-hint">가끔 사람 확인 창이 잠깐 뜰 수 있어요.</p> : null}
    </FeatureShell>
  );
}
