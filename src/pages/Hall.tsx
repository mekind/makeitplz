import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { OPERATOR_EXAMPLE_LABEL, OPERATOR_LABEL } from "@shared/copy";
import type { HallEntry } from "@shared/types";
import { formatKst, formatWeekLabelKo } from "@shared/week";
import { api } from "@/lib/api";
import { explainApiError } from "@/lib/errors";
import { sourceUrl } from "@/lib/source";
import { OperatorBadge } from "@/components/OperatorBadge";
import { EmptyState, ErrorState, LoadingState, PageHeader, Panel } from "@/ui";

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
        <PageHeader
          title="명예의 전당"
          lede="목요일 공개를 목표로 실제로 올라간 기능이에요. 0주차는 운영자가 넣은 런칭용 시드입니다."
        />
        {error ? (
          <ErrorState
            message={error}
            onRetry={() => void load().catch((reason: unknown) => setError(explainApiError(reason, "기록을 불러오지 못했어요.")))}
          />
        ) : null}
        {entries === null && !error ? <LoadingState rows={2} /> : null}
        {entries ? (
          entries.length === 0 ? (
            <EmptyState>아직 배포된 기능이 없어요.</EmptyState>
          ) : (
            <ol className="timeline">
              {entries.map((entry) => (
                <li key={entry.proposalId}>
                  <time className="mono" dateTime={entry.shippedAt}>
                    {formatKst(entry.shippedAt)}
                  </time>
                  <article>
                    <p className="ui-kicker">{formatWeekLabelKo(entry.weekLabel)}</p>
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
                    {entry.pickReason ? <p className="note">선정 이유: {entry.pickReason}</p> : null}
                    {entry.featureId ? <Link to={`/gallery/${entry.featureId}`}>박물관에서 열기</Link> : null}
                  </article>
                </li>
              ))}
            </ol>
          )
        ) : null}
      </div>
      {entries ? (
        <Panel className="source-card">
          <p className="source-pill">소스 공개(읽기 전용)</p>
          <h2>한 사이트에 계속 쌓여요.</h2>
          <p>코어는 그대로 두고, 매주 기능은 `src/features` 폴더와 레지스트리에만 추가합니다.</p>
          <p className="source-path">src/features/registry.ts</p>
          <a href={repo} rel="noreferrer">
            GitHub에서 코드 보기
          </a>
        </Panel>
      ) : null}
    </div>
  );
}
