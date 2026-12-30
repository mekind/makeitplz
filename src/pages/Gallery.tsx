import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { OPERATOR_EXAMPLE_LABEL, OPERATOR_LABEL } from "@shared/copy";
import { CATEGORY_LABEL } from "@shared/types";
import { formatKst } from "@shared/week";
import { FeatureErrorBoundary } from "@/features/FeatureErrorBoundary";
import { featureById, features, type FeatureModule } from "@/features/registry";
import { OperatorBadge } from "@/components/OperatorBadge";

const FILTERS = ["all", "util", "toy", "community", "theme"] as const;
type Filter = (typeof FILTERS)[number];

const FILTER_LABEL: Record<Filter, string> = {
  all: "전체",
  util: "유틸",
  toy: "장난감",
  community: "커뮤니티",
  theme: "테마",
};

export function Gallery() {
  const { featureId } = useParams();
  const navigate = useNavigate();
  const [filter, setFilter] = useState<Filter>("all");
  const selected = featureById(featureId) ?? (featureId ? undefined : features.find((feature) => filter === "all" || feature.category === filter));
  const visible = useMemo(
    () => features.filter((feature) => filter === "all" || feature.category === filter),
    [filter],
  );

  useEffect(() => {
    if (!featureId || window.innerWidth >= 960) return;
    document.getElementById("runner")?.scrollIntoView({ block: "start" });
  }, [featureId]);

  return (
    <div className="stack">
      <header className="page-head">
        <p className="kicker">MUSEUM</p>
        <h1>박물관</h1>
        <p className="lede">일요일마다 쌓인 기능이에요. 고르면 바로 실행돼요.</p>
      </header>
      <div className="chips" aria-label="구역">
        {FILTERS.map((item) => (
          <button key={item} type="button" className={filter === item ? "chip on" : "chip"} onClick={() => setFilter(item)}>
            {FILTER_LABEL[item]}
          </button>
        ))}
      </div>
      <div className="gallery-layout">
        <div className="feature-list">
          {visible.map((feature) => (
            <button
              key={feature.id}
              type="button"
              className={feature.id === selected?.id ? "feature-card on" : "feature-card"}
              onClick={() => navigate(`/gallery/${feature.id}`)}
            >
              <span className="kicker">
                WEEK {feature.week} · {CATEGORY_LABEL[feature.category]}
              </span>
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
          {selected ? <FeatureRunner key={selected.id} feature={selected} /> : <p className="empty">카드를 고르면 여기서 실행돼요.</p>}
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
      <p className="meta runner-credit">
        {feature.operatorMade ? (
          <>
            <OperatorBadge /> Week {feature.week} · {formatKst(feature.shippedAt)}
          </>
        ) : (
          <>
            제안 @{feature.proposer} · Week {feature.week} · {formatKst(feature.shippedAt)}
          </>
        )}
      </p>
    </FeatureErrorBoundary>
  );
}
