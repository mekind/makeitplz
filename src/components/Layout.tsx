import { useEffect } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { CONTACT, FOOTER_PRIVACY } from "@shared/copy";
import { useLab } from "@/lib/lab";
import { LabSwitch } from "./LabSwitch";
import { Logo } from "./Logo";
import { PixelPet } from "./PixelPet";
import { Sparkles } from "./Sparkles";

const TITLES: Record<string, string> = {
  "/": "광장",
  "/gallery": "박물관",
  "/hall": "명예의 전당",
  "/admin": "관리",
};

export function Layout() {
  const { pathname } = useLocation();
  const { safe } = useLab();
  const section = TITLES[pathname] ?? (pathname.startsWith("/gallery") ? "박물관" : "MakeItPlz");

  useEffect(() => {
    document.title = `MakeItPlz — ${section}`;
  }, [section]);

  return (
    <>
      <a className="skip" href="#main">
        본문으로
      </a>
      <header className="site-header">
        <div className="header-inner">
          <Logo />
          <nav aria-label="주요">
            <NavLink to="/" end>
              광장
            </NavLink>
            <NavLink to="/gallery">박물관</NavLink>
            <NavLink to="/hall">명예의 전당</NavLink>
          </nav>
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
              window.location.href = pathname;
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
          <p>말만 해요. 일요일에 만들어요.</p>
          <p className="footer-privacy">
            {FOOTER_PRIVACY.storage} {FOOTER_PRIVACY.deletion}{" "}
            <a href={CONTACT.href} rel="noreferrer">
              {CONTACT.label}
            </a>
            로 남겨 주세요.
          </p>
        </div>
        <p className="source-pill">소스 공개(읽기 전용)</p>
        <p className="muted">
          © {new Date().getFullYear()} 김동성 · <a href="/admin">관리</a>
        </p>
      </footer>
      <PixelPet />
      <Sparkles />
      <LabSwitch />
    </>
  );
}
