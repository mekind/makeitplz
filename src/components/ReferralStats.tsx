import { useEffect, useState } from "react";
import type { ReferralStatsResponse } from "@shared/referral";
import { ApiError, api } from "@/lib/api";

/**
 * Isolated admin panel for launch-channel visit totals.
 * Loads `/api/admin/referrals` separately so overview failures / shape stay untouched.
 */
export function ReferralStats() {
  const [stats, setStats] = useState<ReferralStatsResponse | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    void api<ReferralStatsResponse>("/api/admin/referrals")
      .then((next) => {
        if (!cancelled) {
          setStats(next);
          setError("");
        }
      })
      .catch((reason: unknown) => {
        if (!cancelled) {
          setStats(null);
          setError(reason instanceof ApiError ? reason.message : "유입 집계를 읽지 못했어요.");
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <section className="stack referral-stats">
      <h2>유입 채널</h2>
      <p className="muted">런칭 링크 <span className="mono">?ref=</span> 방문 합계 · 채널·KST 일자만 저장 · 최근 14일</p>
      {error ? (
        <p className="muted" role="status">
          {error}
        </p>
      ) : null}
      {!stats && !error ? <div className="skeleton card-skeleton" /> : null}
      {stats ? (
        <div className="referral-table-wrap">
          <table className="referral-table">
            <thead>
              <tr>
                <th scope="col">채널</th>
                <th scope="col">합계</th>
                {stats.days.map((day) => (
                  <th key={day} scope="col" className="mono">
                    {day.slice(5)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {stats.channels.map((channel) => (
                <tr key={channel.id}>
                  <th scope="row">
                    {channel.label} <span className="mono muted">({channel.id})</span>
                  </th>
                  <td className="mono">{channel.total}</td>
                  {channel.days.map((entry) => (
                    <td key={entry.day} className="mono">
                      {entry.count || "·"}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </section>
  );
}
