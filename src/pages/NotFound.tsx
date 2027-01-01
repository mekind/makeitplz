import { Link } from "react-router-dom";

export function NotFound() {
  return (
    <div className="page-head">
      <p className="ui-kicker">없는 주소</p>
      <h1>이 주소는 아직 없어요.</h1>
      <p className="lede">광장으로 돌아가 이번 회차 제안을 볼 수 있어요.</p>
      <Link className="btn btn-primary" to="/">
        광장으로
      </Link>
    </div>
  );
}
