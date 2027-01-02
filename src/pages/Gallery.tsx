import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate, useNavigationType, useParams } from "react-router-dom";
import { OPERATOR_EXAMPLE_LABEL, OPERATOR_LABEL } from "@shared/copy";
import { CATEGORY_LABEL } from "@shared/types";
import { formatKst } from "@shared/week";
import { FeatureErrorBoundary } from "@/features/FeatureErrorBoundary";
import { featureById, featuresNotOff, type FeatureModule } from "@/features/registry";
import { OperatorBadge } from "@/components/OperatorBadge";
import { api } from "@/lib/api";
import { parseFeatureStatus } from "@/lib/featureStatus";
import { peekFeatureStatusCache, writeFeatureStatusCache } from "@/lib/pageCache";
import {
  RUNNER_SCROLL_EVENT,
  bindPendingRunnerScroll,
  canDocumentFeatureLandingScroll,
  clearRunnerScrollRequestFor,
  consumeDocumentFeatureLandingScroll,
  hasPendingRunnerScrollFor,
  peekUnboundRunnerScroll,
  takePendingRunnerScroll,
} from "@/lib/runnerScroll";
import { EmptyState, PageHeader, Tab, Tabs } from "@/ui";

/** Document offset, ignoring sticky shifts of the element or its ancestors. */
function documentOffsetTop(element: HTMLElement): number {
  let top = 0;
  let node: HTMLElement | null = element;
  while (node) {
    top += node.offsetTop;
    node = node.offsetParent instanceof HTMLElement ? node.offsetParent : null;
  }
  return top;
}

/** Keep the guestbook nickname field below the sticky header after a footer jump. */
function keepGuestbookNicknameClear(): boolean {
  const input = document.querySelector("#runner input[placeholder='닉네임 · 비우면 익명']");
  if (!(input instanceof HTMLElement)) return false;
  const header = document.querySelector(".site-header");
  const headerBottom = header instanceof HTMLElement ? header.getBoundingClientRect().bottom : 56;
  const minTop = headerBottom + 8;
  const placed = (rect: DOMRect) => rect.top >= minTop - 0.5 && rect.bottom <= window.innerHeight + 0.5;
  const rect = input.getBoundingClientRect();
  if (placed(rect)) return true;
  // Late form layout or scroll anchoring can push the field above the header.
  // Pull it back while the footer landing is still settling.
  window.scrollTo({ top: Math.max(0, window.scrollY + rect.top - minTop), left: 0, behavior: "auto" });
  return placed(input.getBoundingClientRect());
}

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
  const location = useLocation();
  const navigationType = useNavigationType();
  const navigate = useNavigate();
  const [filter, setFilter] = useState<Filter>("all");
  const cachedOff = peekFeatureStatusCache();
  const [offIds, setOffIds] = useState<string[]>(cachedOff ?? []);
  const [statusState, setStatusState] = useState<"loading" | "ok" | "error">(cachedOff ? "ok" : "loading");

  useEffect(() => {
    void api<unknown>("/api/f/status")
      .then((data) => {
        const parsed = parseFeatureStatus(data);
        setOffIds(parsed.off);
        setStatusState(parsed.ok ? "ok" : "error");
        if (parsed.ok) writeFeatureStatusCache(parsed.off);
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
  const didLandingScroll = useRef(false);
  const mountedWithFeature = useRef(Boolean(featureId));

  useEffect(() => {
    const bump = () => setRunnerScrollTick((tick) => tick + 1);
    window.addEventListener(RUNNER_SCROLL_EVENT, bump);
    // Bind before Layout's effect when child effects run first.
    bindPendingRunnerScroll(location.pathname, location.key);
    if (hasPendingRunnerScrollFor(location.key) || peekUnboundRunnerScroll()) bump();
    return () => {
      window.removeEventListener(RUNNER_SCROLL_EVENT, bump);
      clearRunnerScrollRequestFor(location.key);
    };
  }, [location.key, location.pathname]);

  useEffect(() => {
    if (statusState === "loading") return;
    bindPendingRunnerScroll(location.pathname, location.key);
    // Back/Forward must never jump to #runner — Layout restores scroll instead.
    // The only POP exception is a true document deep-link load.
    const firstLoad =
      navigationType === "POP" &&
      mountedWithFeature.current &&
      !didLandingScroll.current &&
      canDocumentFeatureLandingScroll(true);
    const fromFooter = navigationType !== "POP" && hasPendingRunnerScrollFor(location.key);
    // Only a bound guestbook-link request or a true document deep-link load.
    // Arriving via top-nav /gallery must never auto-scroll to #runner.
    if (!fromFooter && !firstLoad) return;
    // Include ~900px widths where the guestbook form can sit below the fold
    // after an SPA navigation that keeps the previous scroll position.
    // Wait until status settles so the feature list has laid out above #runner.
    if (!fromFooter && window.innerWidth >= 1280) {
      didLandingScroll.current = true;
      consumeDocumentFeatureLandingScroll();
      return;
    }
    const locationKey = location.key;
    let stopped = false;
    const stop = () => {
      if (stopped) return;
      stopped = true;
      observer.disconnect();
      resize.disconnect();
      window.clearTimeout(settle);
    };
    const correct = () => {
      if (stopped) return;
      keepGuestbookNicknameClear();
    };
    const observer = new MutationObserver(() => {
      correct();
    });
    const resize = new ResizeObserver(() => {
      correct();
    });
    const frame = window.requestAnimationFrame(() => {
      if (fromFooter && !takePendingRunnerScroll(locationKey)) return;
      didLandingScroll.current = true;
      if (firstLoad) consumeDocumentFeatureLandingScroll();
      const runner = document.getElementById("runner");
      if (!runner) return;
      const header = document.querySelector(".site-header");
      const headerHeight = header instanceof HTMLElement ? header.getBoundingClientRect().height : 56;
      const offset = headerHeight + 12;
      const layout = runner.parentElement;
      const twoColumn = window.matchMedia("(min-width: 900px)").matches;
      const anchor = twoColumn && layout instanceof HTMLElement ? layout : runner;
      const top = documentOffsetTop(anchor) - offset;
      window.scrollTo({ top: Math.max(0, top), left: 0, behavior: "auto" });
      observer.observe(runner, { childList: true, subtree: true });
      resize.observe(runner);
      resize.observe(document.documentElement);
      correct();
    });
    const settle = window.setTimeout(stop, 2000);
    const runner = document.getElementById("runner");
    if (runner) {
      observer.observe(runner, { childList: true, subtree: true });
      resize.observe(runner);
    }
    return () => {
      window.cancelAnimationFrame(frame);
      stop();
    };
  }, [statusState, runnerScrollTick, location.key, navigationType]);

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
