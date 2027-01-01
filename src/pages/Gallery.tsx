import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { OPERATOR_EXAMPLE_LABEL, OPERATOR_LABEL } from "@shared/copy";
import { CATEGORY_LABEL } from "@shared/types";
import { formatKst } from "@shared/week";
import { FeatureErrorBoundary } from "@/features/FeatureErrorBoundary";
import { featureById, featuresNotOff, type FeatureModule } from "@/features/registry";
import { OperatorBadge } from "@/components/OperatorBadge";
import { api } from "@/lib/api";
import { parseFeatureStatus } from "@/lib/featureStatus";
import {
  RUNNER_SCROLL_EVENT,
  clearRunnerScrollRequest,
  hasPendingRunnerScroll,
  takePendingRunnerScroll,
} from "@/lib/runnerScroll";
import { EmptyState, PageHeader, Tab, Tabs } from "@/ui";

const FILTERS = ["all", "util", "toy", "community", "theme"] as const;
type Filter = (typeof FILTERS)[number];

const FILTER_LABEL: Record<Filter, string> = {
  all: "전체",
  util: "유틸",
  toy: "장난감",
  community: "커뮤니티",
  theme: "테마",
};

function weekMeta(week: number, category: FeatureModule["category"]): string {
  return `${week}주차 ${CATEGORY_LABEL[category]}`;
}

export function Gallery() {
  const { featureId } = useParams();
  const navigate = useNavigate();
  const [filter, setFilter] = useState<Filter>("all");
  const [offIds, setOffIds] = useState<string[]>([]);
  const [statusState, setStatusState] = useState<"loading" | "ok" | "error">("loading");

  useEffect(() => {
    void api<unknown>("/api/f/status")
      .then((data) => {
        const parsed = parseFeatureStatus(data);
        setOffIds(parsed.off);
        setStatusState(parsed.ok ? "ok" : "error");
      })
      .catch(() => {
        setOffIds([]);
        setStatusState("error");
      });
  }, []);

  const statusReady = statusState === "ok";
  const activeFeatures = useMemo(
    () => (statusReady ? featuresNotOff(offIds) : []),
    [offIds, statusReady],
  );
  const selected =
    statusReady && featureById(featureId) && !offIds.includes(featureId ?? "")
      ? featureById(featureId)
      : featureId
        ? undefined
        : activeFeatures.find((feature) => filter === "all" || feature.category === filter);
  const visible = useMemo(
    () => activeFeatures.filter((feature) => filter === "all" || feature.category === filter),
    [activeFeatures, filter],
  );

  useEffect(() => {
    if (!statusReady) return;
    if (featureId && (offIds.includes(featureId) || !featureById(featureId))) {
      navigate("/gallery", { replace: true });
    }
  }, [featureId, offIds, navigate, statusReady]);

  const [runnerScrollTick, setRunnerScrollTick] = useState(0);
  const landedWithFeature = useRef(Boolean(featureId));
  const didLandingScroll = useRef(false);

  useEffect(() => {
    const bump = () => setRunnerScrollTick((tick) => tick + 1);
    window.addEventListener(RUNNER_SCROLL_EVENT, bump);
    // Pick up a footer click that fired before this page mounted.
    if (hasPendingRunnerScroll()) bump();
    return () => {
      window.removeEventListener(RUNNER_SCROLL_EVENT, bump);
      clearRunnerScrollRequest();
    };
  }, []);

  useEffect(() => {
    if (statusState === "loading") return;
    const fromFooter = hasPendingRunnerScroll();
    const firstLanding = landedWithFeature.current && !didLandingScroll.current;
    // Only scroll for an explicit guestbook-link request or the first deep-link landing.
    // Filter / in-museum feature changes must not pull the viewport back to #runner.
    if (!fromFooter && !firstLanding) return;
    // Include ~900px widths where the guestbook form can sit below the fold
    // after an SPA navigation that keeps the previous scroll position.
    // Wait until status settles so the feature list has laid out above #runner.
    if (!fromFooter && window.innerWidth >= 1280) {
      didLandingScroll.current = true;
      return;
    }
    const frame = window.requestAnimationFrame(() => {
      takePendingRunnerScroll();
      didLandingScroll.current = true;
      const runner = document.getElementById("runner");
      if (!runner) return;
      const header = document.querySelector(".site-header");
      const offset = (header instanceof HTMLElement ? header.getBoundingClientRect().height : 56) + 12;
      const top = runner.getBoundingClientRect().top + window.scrollY - offset;
      window.scrollTo({ top: Math.max(0, top), left: 0, behavior: "auto" });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [statusState, runnerScrollTick]);

  return (
    <div className="stack">
      <PageHeader title="박물관" lede="매주 공개를 목표로 쌓인 기능이에요. 고르면 바로 실행돼요." />
      <Tabs label="구역" className="gallery-tabs">
        {FILTERS.map((item) => (
          <Tab key={item} active={filter === item} onClick={() => setFilter(item)}>
            {FILTER_LABEL[item]}
          </Tab>
        ))}
      </Tabs>
      <div className="gallery-layout">
        <div className="feature-list">
          {visible.map((feature) => (
            <button
              key={feature.id}
              type="button"
              className={feature.id === selected?.id ? "feature-card on" : "feature-card"}
              onClick={() => navigate(`/gallery/${feature.id}`)}
            >
              <span className="ui-kicker">{weekMeta(feature.week, feature.category)}</span>
              <strong>{feature.title}</strong>
              <span>{feature.blurb}</span>
              <span className="meta">
                {feature.operatorMade ? (
                  <>
                    <OperatorBadge /> {OPERATOR_EXAMPLE_LABEL}
                  </>
                ) : (
                  <>
                    제안 @{feature.proposer || OPERATOR_LABEL}
                    {feature.votes > 0 ? (
                      <>
                        {" "}
                        · <span className="mono">{feature.votes}</span>
                      </>
                    ) : null}
                  </>
                )}
              </span>
            </button>
          ))}
        </div>
        <div id="runner" className="runner">
          {statusState === "loading" ? (
            <EmptyState>기능 상태를 확인하는 중…</EmptyState>
          ) : statusState === "error" ? (
            <EmptyState>기능 상태를 확인하지 못해 잠시 숨겼어요.</EmptyState>
          ) : selected ? (
            <FeatureRunner key={selected.id} feature={selected} />
          ) : (
            <EmptyState>카드를 고르면 여기서 실행돼요.</EmptyState>
          )}
        </div>
      </div>
    </div>
  );
}

function FeatureRunner({ feature }: { feature: FeatureModule }) {
  const Loaded = useMemo(() => lazy(feature.load), [feature]);
  return (
    <FeatureErrorBoundary resetKey={feature.id}>
      <Suspense fallback={<p className="muted">기능을 불러오는 중…</p>}>
        <Loaded />
      </Suspense>
      {!feature.operatorMade ? (
        <p className="meta runner-credit">
          제안 @{feature.proposer || OPERATOR_LABEL} · {feature.week}주차 · {formatKst(feature.shippedAt)}
        </p>
      ) : null}
    </FeatureErrorBoundary>
  );
}
