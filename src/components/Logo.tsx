import { Link } from "react-router-dom";
import { useLab } from "@/lib/lab";

export function Logo() {
  const { appliedTheme } = useLab();
  return (
    <Link to="/" className="brand">
      <img src={appliedTheme === "dark" ? "/brand/symbol-dark.svg" : "/brand/symbol.svg"} alt="" width="44" height="44" />
      <span>
        <span className="wordmark">
          makeit<span>plz</span>
        </span>
        <span className="brand-ko">만들어주세요</span>
      </span>
    </Link>
  );
}
