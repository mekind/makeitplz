import { RESULTS_X } from "@shared/copy";

/** Footer / build-card note pointing at the X account for results. */
export function ResultsXNote({ className }: { className?: string }) {
  return (
    <p className={className}>
      {RESULTS_X.lead}
      <a href={RESULTS_X.href} target="_blank" rel="noopener noreferrer">
        {RESULTS_X.handle}
      </a>
      {RESULTS_X.trail}
    </p>
  );
}
