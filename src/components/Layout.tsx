import { useEffect, useLayoutEffect, useRef } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigationType } from "react-router-dom";
import { CONTACT, FOOTER_PRIVACY, SITE_HEADLINE } from "@shared/copy";
import { trackReferralVisit } from "@/lib/referral";
import {
  carryScrollPosition,
  hasClientNavigationStarted,
  holdDocumentHeight,
  noteHistoryLocation,
  recordSettledScroll,
  releaseDocumentHeight,
  installScrollRecorder,
  isModifiedNavigationClick,
  markClientNavigation,
  markRouteScrollHandled,
  pauseScrollRecording,
  requestRunnerScroll,
  restoreScrollWhenReady,
  resumeScrollRecording,
  routeChangeScrollAction,
  setActiveScrollKey,
} from "@/lib/runnerScroll";
import { sourceUrl } from "@/lib/source";
import { useLab } from "@/lib/lab";
import { LabSwitch } from "./LabSwitch";
import { Logo } from "./Logo";
import { PixelPet } from "./PixelPet";
import { ResultsXNote } from "./ResultsXNote";
import { Sparkles } from "./Sparkles";

const TITLES: Record<string, string> = {
  "/": "광장",
  "/gallery": "박물관",
  "/hall": "명예의 전당",
  "/admin": "관리",
};

export function Layout() {
  const location = useLocation();
  const navigationType = useNavigationType();
  const previousLocation = useRef<{ key: string; pathname: string; hash: string } | null>(null);
  const { safe } = useLab();
  const section =
    TITLES[location.pathname] ?? (location.pathname.startsWith("/gallery") ? "박물관" : "MakeItPlz");
  const repo = sourceUrl();

  useEffect(() => {
    document.title = `MakeItPlz — ${section}`;
  }, [section]);

  useEffect(() => {
    trackReferralVisit();
  }, []);

  useEffect(() => installScrollRecorder(), []);

  useLayoutEffect(() => {
    const previous = previousLocation.current;
    // Raw hash entries reuse location.key "default", so a first skip-link move
    // must count as client navigation even when the key does not change.
    if (
      previous &&
      (previous.key !== location.key ||
        previous.pathname !== location.pathname ||
        previous.hash !== location.hash)
    ) {
      markClientNavigation();
    }

    pauseScrollRecording();
    markRouteScrollHandled();
    const action = routeChangeScrollAction({
      navigationType,
      pathname: location.pathname,
      locationKey: location.key,
      previousPathname: previous?.pathname ?? null,
      previousLocationKey: previous?.key ?? null,
      hash: location.hash,
      previousHash: previous?.hash ?? null,
      rawHistoryEntry: typeof window.history.state?.key !== "string",
    });
    previousLocation.current = { key: location.key, pathname: location.pathname, hash: location.hash };
    setActiveScrollKey(location.key);

    // Initial document load is POP; do not restore over a fresh load or StrictMode remount.
    if (!hasClientNavigationStarted()) {
      noteHistoryLocation(location.pathname, location.hash);
      resumeScrollRecording();
      return;
    }

    if (action.type === "reset-top") {
      releaseDocumentHeight();
      window.scrollTo(0, 0);
      noteHistoryLocation(location.pathname, location.hash);
      resumeScrollRecording();
      return;
    }
    if (action.type === "pop-restore") {
      // Reserve the saved document height before paint so a short loading
      // panel cannot clamp the restored offset on the first frame.
      holdDocumentHeight(action.h);
      window.scrollTo(0, action.y);
      noteHistoryLocation(location.pathname, location.hash);
      const cancel = restoreScrollWhenReady(action.y, {
        onDone: (restored) => resumeScrollRecording(restored ? undefined : { preserveSaved: true }),
      });
      return () => {
        cancel();
      };
    }
    const hashOnly = Boolean(previous && previous.pathname === location.pathname && previous.hash !== location.hash);
    if (action.type === "preserve" && previous?.key && !hashOnly) {
      // Same-section navigation can keep a non-zero Y without firing scroll.
      // Hash moves change Y, so copying the previous offset would stale the new entry.
      carryScrollPosition(previous.key, location.key);
    }
    releaseDocumentHeight();
    noteHistoryLocation(location.pathname, location.hash);
    resumeScrollRecording();
    if (hashOnly) {
      const key = location.key;
      const frame = window.requestAnimationFrame(() => {
        // After the anchor settles; skip if a later navigation already left this entry.
        recordSettledScroll(key);
      });
      return () => {
        window.cancelAnimationFrame(frame);
      };
    }
  }, [location.key, location.pathname, location.hash, navigationType]);

  useEffect(() => {
    const onFocusIn = (event: FocusEvent) => {
      const target = event.target;
      if (!(target instanceof HTMLElement)) return;
      if (target.matches("input, textarea, select, [contenteditable=true]")) {
        document.documentElement.dataset.inputFocus = "1";
      }
    };
    const onFocusOut = () => {
      window.setTimeout(() => {
        const active = document.activeElement;
        if (!(active instanceof HTMLElement) || !active.matches("input, textarea, select, [contenteditable=true]")) {
          delete document.documentElement.dataset.inputFocus;
        }
      }, 0);
    };
    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("focusout", onFocusOut);
    return () => {
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("focusout", onFocusOut);
      delete document.documentElement.dataset.inputFocus;
    };
  }, []);

  return (
    <>
      <a className="skip" href="#main">
        본문으로
      </a>
      <header className="site-header">
        <div className="header-inner">
          <Logo />
          <div className="header-actions">
            <nav className="site-nav" aria-label="주요">
              <NavLink to="/" end>
                광장
              </NavLink>
              <NavLink to="/gallery">박물관</NavLink>
              <NavLink to="/hall">명예의 전당</NavLink>
            </nav>
            <LabSwitch />
          </div>
        </div>
      </header>
      {safe ? (
        <p className="safe-banner">
          클린 모드 · 실험 효과를 껐어요.{" "}
          <button
            type="button"
            className="textish"
            onClick={() => {
              sessionStorage.removeItem("makeitplz.safe");
              window.location.href = location.pathname;
            }}
          >
            일반 모드
          </button>
        </p>
      ) : null}
      <main id="main" className="shell">
        <Outlet />
      </main>
      <footer className="site-footer">
        <div>
          <p className="wordmark footer-mark">
            makeit<span>plz</span>
          </p>
          <p>{SITE_HEADLINE}</p>
          <p className="footer-privacy">
            {FOOTER_PRIVACY.storageLead}{" "}
            <span className="footer-nowrap">{FOOTER_PRIVACY.cookieList}</span>
            {FOOTER_PRIVACY.storageTrail}{" "}
            <span className="footer-nowrap">{FOOTER_PRIVACY.deletion}</span>{" "}
            <span className="footer-nowrap">
              <a href={CONTACT.href} rel="noreferrer">
                {CONTACT.deletionLabel}
              </a>
              로
            </span>{" "}
            남겨 주세요.
          </p>
          <ResultsXNote className="footer-results-x" />
          <div className="footer-contact">
            <p className="footer-contact-label">{CONTACT.label}</p>
            <ul className="footer-contact-channels">
              <li>
                <Link
                  to={CONTACT.guestbook.href}
                  onClick={(event) => {
                    if (isModifiedNavigationClick(event)) return;
                    requestRunnerScroll();
                  }}
                >
                  {CONTACT.guestbook.label}
                </Link>
              </li>
              <li>
                <a href={CONTACT.xDm.href} target="_blank" rel="noopener noreferrer">
                  {CONTACT.xDm.label}
                </a>
              </li>
              <li>
                <a href={CONTACT.threadsDm.href} target="_blank" rel="noopener noreferrer">
                  {CONTACT.threadsDm.label}
                </a>
              </li>
              <li>
                <a href={CONTACT.href} target="_blank" rel="noopener noreferrer">
                  {CONTACT.deletionLead} {CONTACT.deletionLabel}
                </a>
              </li>
            </ul>
          </div>
          <p className="footer-source">
            <a href={repo} rel="noreferrer">
              GitHub에서 코드 보기
            </a>
          </p>
        </div>
        <p className="source-pill">소스 공개(읽기 전용)</p>
        <p className="muted">
          © {new Date().getFullYear()} MakeItPlz · <a href="/admin">관리</a>
        </p>
      </footer>
      <PixelPet />
      <Sparkles />
    </>
  );
}
