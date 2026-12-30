import { useState } from "react";
import { PLAZA_RULES } from "@shared/copy";

export function RulesBanner() {
  const [open, setOpen] = useState(false);
  return (
    <details
      className="rules-banner"
      open={open}
      onToggle={(event) => setOpen((event.currentTarget as HTMLDetailsElement).open)}
    >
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
