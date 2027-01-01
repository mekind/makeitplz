import { PLAZA_RULES } from "@shared/copy";

/** 요약은 항상 보이고, 상세 목록만 펼칩니다. */
export function RulesBanner() {
  return (
    <details className="rules-banner">
      <summary>
        <span className="rules-title">{PLAZA_RULES.title}</span>
        <span className="rules-summary">{PLAZA_RULES.summary}</span>
      </summary>
      <ul>
        {PLAZA_RULES.bullets.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
    </details>
  );
}
