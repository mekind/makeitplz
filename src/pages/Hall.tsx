import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { OPERATOR_LABEL } from "@shared/copy";
import type { HallEntry } from "@shared/types";
import { formatKst } from "@shared/week";
import { ApiError, api } from "@/lib/api";
import { OperatorBadge } from "@/components/OperatorBadge";

const SOURCE_URL = import.meta.env.VITE_SOURCE_URL;

export function Hall() {
  const [entries, setEntries] = useState<HallEntry[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    void api<{ entries: HallEntry[] }>("/api/hall")
      .then((data) => setEntries(data.entries))
      .catch((reason: unknown) => setError(reason instanceof ApiError ? reason.message : "기록을 불러오지 못했어요."));
  }, []);

  return (
    <div className="hall-layout">
      <div className="stack">
        <header className="page-head">
          <p className="kicker">HALL OF FAME</p>
          <h1>명예의 전당</h1>
          <p className="lede">매주 일요일에 실제로 올라간 기능이에요. Week 0은 운영자가 넣은 런칭용 시드입니다.</p>
        </header>
        {error ? <p className="form-error">{error}</p> : null}
        {!entries && !error ? <div className="skeleton card-skeleton" /> : null}
        <ol className="timeline">
          {entries?.map((entry) => (
            <li key={entry.proposalId}>
              <time className="mono" dateTime={entry.shippedAt}>
                {formatKst(entry.shippedAt)}
              </time>
              <article>
                <p className="kicker">{entry.weekLabel}</p>
                <h2>{entry.title}</h2>
                <p>{entry.detail}</p>
                <p className="meta">
                  {entry.operatorMade ? (
                    <>
                      <OperatorBadge /> 런칭용 시드
                    </>
                  ) : (
                    <>
                      제안 @{entry.proposerName || OPERATOR_LABEL}
                      {entry.voteCount > 0 ? (
                        <>
                          {" "}
                          · <span className="mono">{entry.voteCount}</span>표
                        </>
                      ) : null}
                    </>
                  )}
                </p>
                {entry.featureId ? <Link to={`/gallery/${entry.featureId}`}>박물관에서 열기</Link> : null}
              </article>
            </li>
          ))}
        </ol>
        {entries && entries.length === 0 ? <p className="empty">아직 배포된 기능이 없어요.</p> : null}
      </div>
      <aside className="source-card">
        <p className="source-pill">소스 공개(읽기 전용)</p>
        <h2>한 사이트에 계속 쌓여요.</h2>
        <p>코어는 그대로 두고, 매주 기능은 `src/features` 폴더와 레지스트리에만 추가합니다.</p>
        <p className="mono source-path">src/features/registry.ts</p>
        {SOURCE_URL ? (
          <a href={SOURCE_URL} rel="noreferrer">
            저장소 보기
          </a>
        ) : (
          <p className="muted">저장소 주소는 배포할 때 연결해요.</p>
        )}
      </aside>
    </div>
  );
}
