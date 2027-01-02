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
  GUESTBOOK_PATH,
  bindPendingRunnerScroll,
  canDocumentFeatureLandingScroll,
  clearRunnerScrollRequestFor,
  consumeDocumentFeatureLandingScroll,
  hasPendingRunnerScrollFor,
  peekUnboundRunnerScroll,
  takePendingRunnerScroll,
} from "@/lib/runnerScroll";
import { EmptyState, PageHeader, Tab, Tabs } from "@/ui";

const NICKNAME_SELECTOR = "#runner input[placeholder='닉네임 · 비우면 익명']";

function guestbookNickname(): HTMLElement | null {
  const input = document.querySelector(NICKNAME_SELECTOR);
  return input instanceof HTMLElement ? input : null;
}

function headerBottom(): number {
  const header = document.querySelector(".site-header");
  return header instanceof HTMLElement ? header.getBoundingClientRect().bottom : 56;
}

/** Keep the guestbook nickname field below the sticky header after a footer jump. */
function keepGuestbookNicknameClear(): boolean {
  const input = guestbookNickname();
  if (!input) return false;
  const bottom = headerBottom();
  const rect = input.getBoundingClientRect();
  if (rect.bottom <= bottom) return true;
  const minTop = bottom + 8;
  if (rect.top >= minTop) return true;
  window.scrollTo({ top: Math.max(0, window.scrollY + rect.top - minTop), left: 0, behavior: "auto" });
  return true;
}

/** Guestbook list fetch has finished, so #runner height can settle. */
function guestbookListReady(): boolean {
  const list = document.querySelector("#runner ol.guest-list");
  if (!(list instanceof HTMLOListElement)) return false;
  return ![...list.children].some((item) => item.textContent?.includes("불러오는 중"));
}

/** Scroll #runner under the sticky header, then clear the nickname field. */
function alignGuestbookRunner(): boolean {
  const runner = document.getElementById("runner");
  if (!runner) return false;
  const header = document.querySelector(".site-header");
  const headerHeight = header instanceof HTMLElement ? header.getBoundingClientRect().height : 56;
  const top = runner.getBoundingClientRect().top + window.scrollY - (headerHeight + 12);
  window.scrollTo({ top: Math.max(0, top), left: 0, behavior: "auto" });
  keepGuestbookNicknameClear();
  return guestbookNickname() !== null;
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
    const guestbookLanding = fromFooter || location.pathname === GUESTBOOK_PATH;
    let finished = false;
    let aligned = false;
    let settleFrame = 0;
    let settleFrame2 = 0;
    let fallback = 0;
    let visitorMoved = false;
    let aligning = false;
    let alignedY = window.scrollY;
    let intentUntil = 0;
    const settleDeadline = performance.now() + 1600;

    const scrollWindowTo = (top: number) => {
      window.scrollTo({ top, left: 0, behavior: "auto" });
    };

    const noteAlign = () => {
      alignedY = window.scrollY;
    };

    // A tap or a key in a field is not a scroll. Confirm visitor movement only
    // when a gesture is followed by an actual scrollY change.
    const noteIntent = () => {
      if (!finished) intentUntil = performance.now() + 500;
    };
    const typingTarget = (target: EventTarget | null) =>
      target instanceof HTMLElement && Boolean(target.closest("input, textarea, select, [contenteditable='true']"));
    const onVisitorKey = (event: KeyboardEvent) => {
      if (typingTarget(event.target)) return;
      if (event.key === "ArrowUp" || event.key === "ArrowDown" || event.key === "PageUp" || event.key === "PageDown" || event.key === "Home" || event.key === "End" || event.key === " ") {
        noteIntent();
      }
    };
    const onScroll = () => {
      if (finished || visitorMoved || aligning) return;
      if (performance.now() > intentUntil) return;
      if (Math.abs(window.scrollY - alignedY) > 2) visitorMoved = true;
    };

    const stop = () => {
      finished = true;
      window.cancelAnimationFrame(settleFrame);
      window.cancelAnimationFrame(settleFrame2);
      window.clearTimeout(fallback);
      window.removeEventListener("wheel", noteIntent);
      window.removeEventListener("touchmove", noteIntent);
      window.removeEventListener("pointerdown", noteIntent);
      window.removeEventListener("focusin", noteIntent);
      window.removeEventListener("keydown", onVisitorKey);
      window.removeEventListener("scroll", onScroll);
      observer.disconnect();
      resize.disconnect();
    };

    const alignRunnerOnce = () => {
      const runner = document.getElementById("runner");
      if (!runner) return false;
      const header = document.querySelector(".site-header");
      const headerHeight = header instanceof HTMLElement ? header.getBoundingClientRect().height : 56;
      const top = runner.getBoundingClientRect().top + window.scrollY - (headerHeight + 12);
      scrollWindowTo(Math.max(0, top));
      return true;
    };

    const alignGuestbook = () => {
      aligning = true;
      const placed = alignGuestbookRunner();
      noteAlign();
      aligning = false;
      return placed;
    };

    const clearNickname = () => {
      aligning = true;
      keepGuestbookNicknameClear();
      noteAlign();
      aligning = false;
    };

    // Cards and the guestbook list can grow the page after the first jump.
    // A previous page left at max scroll stays pinned to the new bottom while
    // that happens, so the guestbook alignment has to run again once height settles.
    const realignAfterSettle = () => {
      if (finished) return;
      if (guestbookLanding && !guestbookListReady() && performance.now() < settleDeadline) {
        fallback = window.setTimeout(realignAfterSettle, 100);
        return;
      }
      if (!visitorMoved) {
        if (guestbookLanding) alignGuestbook();
        else alignRunnerOnce();
      }
      // Hold the request until this final alignment. A tick re-render can
      // restart the effect, and consuming earlier would skip the settle pass.
      if (fromFooter) takePendingRunnerScroll(locationKey);
      stop();
    };

    const scheduleSettle = () => {
      if (finished || !aligned || !guestbookLanding) return;
      window.cancelAnimationFrame(settleFrame);
      window.cancelAnimationFrame(settleFrame2);
      const height = document.documentElement.scrollHeight;
      settleFrame = window.requestAnimationFrame(() => {
        settleFrame2 = window.requestAnimationFrame(() => {
          if (finished) return;
          if (visitorMoved) {
            realignAfterSettle();
            return;
          }
          if (
            !guestbookNickname() ||
            !guestbookListReady() ||
            document.documentElement.scrollHeight !== height
          ) {
            scheduleSettle();
            return;
          }
          realignAfterSettle();
        });
      });
    };

    const frame = window.requestAnimationFrame(() => {
      if (fromFooter && !hasPendingRunnerScrollFor(locationKey)) return;
      didLandingScroll.current = true;
      if (firstLoad) consumeDocumentFeatureLandingScroll();
      if (guestbookLanding) {
        aligned = alignGuestbook();
        scheduleSettle();
        fallback = window.setTimeout(realignAfterSettle, 700);
        return;
      }
      aligned = alignRunnerOnce();
      if (aligned) stop();
    });
    const observer = new MutationObserver(() => {
      if (finished) return;
      if (!guestbookLanding) {
        if (alignRunnerOnce()) stop();
        return;
      }
      if (visitorMoved) return;
      if (!aligned) {
        aligned = alignGuestbook();
      } else clearNickname();
      scheduleSettle();
    });
    const resize = new ResizeObserver(() => {
      if (finished || !guestbookLanding) return;
      scheduleSettle();
    });
    const runner = document.getElementById("runner");
    if (runner) observer.observe(runner, { childList: true, subtree: true });
    if (guestbookLanding) {
      window.addEventListener("wheel", noteIntent, { passive: true });
      window.addEventListener("touchmove", noteIntent, { passive: true });
      window.addEventListener("pointerdown", noteIntent);
      window.addEventListener("focusin", noteIntent);
      window.addEventListener("keydown", onVisitorKey);
      window.addEventListener("scroll", onScroll, { passive: true });
      resize.observe(document.documentElement);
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
