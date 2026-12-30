import { PLAZA_RULES } from "@shared/copy";

/** 기본은 접힘. 모바일에서 첫 투표 버튼이 접히지 않도록 펼치지 않습니다. */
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
