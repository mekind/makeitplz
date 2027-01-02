import { PLAZA_RULES } from "@shared/copy";

/** 요약은 항상 보이고, 상세 목록만 펼칩니다. */
export function RulesBanner({ nextNote }: { nextNote?: string | null }) {
  return (
    <details className="rules-banner">
      <summary>
        <span className="rules-title">{PLAZA_RULES.title}</span>
        <span className="rules-summary">{PLAZA_RULES.summary}</span>
      </summary>
      {nextNote ? <p className="round-theme-next rules-next-note">{nextNote}</p> : null}
      <ul>
        {PLAZA_RULES.bullets.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
    </details>
  );
}
