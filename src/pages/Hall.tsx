import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { OPERATOR_EXAMPLE_LABEL, OPERATOR_LABEL } from "@shared/copy";
import type { HallEntry } from "@shared/types";
import { formatKst } from "@shared/week";
import { api } from "@/lib/api";
import { explainApiError } from "@/lib/errors";
import { sourceUrl } from "@/lib/source";
import { OperatorBadge } from "@/components/OperatorBadge";

export function Hall() {
  const [entries, setEntries] = useState<HallEntry[] | null>(null);
  const [error, setError] = useState("");
  const repo = sourceUrl();

  async function load(): Promise<void> {
    const data = await api<{ entries: HallEntry[] }>("/api/hall");
    setEntries(data.entries);
    setError("");
  }

  useEffect(() => {
    void load().catch((reason: unknown) => {
      setError(explainApiError(reason, "기록을 불러오지 못했어요."));
    });
  }, []);

  return (
    <div className="hall-layout">
      <div className="stack">
        <header className="page-head">
          <p className="kicker">HALL OF FAME</p>
          <h1>명예의 전당</h1>
          <p className="lede">매주 일요일에 실제로 올라간 기능이에요. Week 0은 운영자가 넣은 런칭용 시드입니다.</p>
        </header>
        {error ? (
          <div className="error-box">
            <p className="form-error">{error}</p>
            <button type="button" className="btn btn-primary" onClick={() => void load().catch((reason: unknown) => setError(explainApiError(reason, "기록을 불러오지 못했어요.")))}>
              다시 불러오기
            </button>
          </div>
        ) : null}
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
                      <OperatorBadge /> {OPERATOR_EXAMPLE_LABEL}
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
        <a href={repo} rel="noreferrer">
          GitHub에서 코드 보기
        </a>
      </aside>
    </div>
  );
}
