import { Link } from "react-router-dom";
import { useLab } from "@/lib/lab";

export function Logo() {
  const { appliedTheme } = useLab();
  return (
    <Link to="/" className="brand">
      <img src={appliedTheme === "dark" ? "/brand/symbol-dark.svg" : "/brand/symbol.svg"} alt="" width="30" height="30" />
      <span className="wordmark">
        makeit<span>plz</span>
      </span>
    </Link>
  );
}
