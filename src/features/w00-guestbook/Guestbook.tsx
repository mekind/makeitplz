import { useEffect, useState, type FormEvent } from "react";
import { GUESTBOOK_HINT } from "@shared/copy";
import type { GuestbookEntry } from "@shared/types";
import { api } from "@/lib/api";
import { explainApiError } from "@/lib/errors";
import { getTurnstileToken, prefetchTurnstileToken } from "@/lib/turnstile";
import { Button, ErrorState, FeatureShell, Field } from "@/ui";

interface ListResponse {
  entries: GuestbookEntry[];
}

export default function Guestbook() {
  const [entries, setEntries] = useState<GuestbookEntry[]>([]);
  const [nickname, setNickname] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [siteKey, setSiteKey] = useState<string | null>(null);
  const [requireApproval, setRequireApproval] = useState(false);
  const [pending, setPending] = useState(false);
  const [loaded, setLoaded] = useState(false);

  async function load(): Promise<void> {
    const [list, home] = await Promise.all([
      api<ListResponse>("/api/guestbook"),
      api<{ turnstileSiteKey: string | null; settings?: { requireApproval?: boolean } }>("/api/home"),
    ]);
    setEntries(list.entries);
    setSiteKey(home.turnstileSiteKey);
    setRequireApproval(Boolean(home.settings?.requireApproval));
    setError("");
    setLoaded(true);
  }

  useEffect(() => {
    void load().catch((reason: unknown) => {
      setError(explainApiError(reason, "방명록을 불러오지 못했어요."));
      setLoaded(true);
    });
  }, []);

  async function onSubmit(event: FormEvent): Promise<void> {
    event.preventDefault();
    setError("");
    setNote("");
    setPending(true);
    try {
      const turnstileToken = await getTurnstileToken(siteKey);
      const created = await api<{ entry: GuestbookEntry & { pending?: boolean } }>("/api/guestbook", {
        method: "POST",
        body: JSON.stringify({ nickname, message, turnstileToken }),
      });
      setMessage("");
      if (created.entry.pending) {
        setNote("검토 후 방명록에 공개돼요.");
      }
      await load();
    } catch (reason) {
      setError(explainApiError(reason, "남기지 못했어요."));
    } finally {
      setPending(false);
    }
  }

  return (
    <FeatureShell
      kicker="0주차 커뮤니티"
      title="한 줄 방명록"
      description={`최근 ${Math.min(entries.length, 50)}줄 표시 · 최대 50줄까지 보여 줘요.`}
    >
      <form className="guest-form" onSubmit={(event) => void onSubmit(event)}>
        <Field
          label="닉네임"
          value={nickname}
          maxLength={12}
          placeholder="닉네임 · 비우면 익명"
          onChange={(event) => setNickname(event.target.value)}
          onFocus={() => prefetchTurnstileToken(siteKey)}
        />
        <Field
          label="한 줄"
          value={message}
          maxLength={40}
          required
          placeholder="한 줄만 적어 주세요"
          onChange={(event) => setMessage(event.target.value)}
          onFocus={() => prefetchTurnstileToken(siteKey)}
        />
        <Button variant="primary" type="submit" disabled={pending}>
          {pending ? "남기는 중" : "남기기"}
        </Button>
      </form>
      {siteKey ? <p className="turnstile-hint">가끔 사람 확인 창이 잠깐 뜰 수 있어요.</p> : null}
      <p className="note guestbook-hint">{requireApproval ? GUESTBOOK_HINT.on : GUESTBOOK_HINT.off}</p>
      {note ? <p className="note">{note}</p> : null}
      {error ? (
        <ErrorState
          compact
          message={error}
          onRetry={() =>
            void load().catch((reason: unknown) => {
              setError(explainApiError(reason, "방명록을 불러오지 못했어요."));
            })
          }
        />
      ) : null}
      <ol className="guest-list">
        {!loaded ? <li className="muted">불러오는 중…</li> : null}
        {loaded && entries.length === 0 && !error ? <li className="muted">첫 줄을 남겨 주세요.</li> : null}
        {entries.map((entry) => (
          <li key={entry.id}>
            <strong>@{entry.nickname}</strong>
            <span>{entry.message}</span>
          </li>
        ))}
      </ol>
    </FeatureShell>
  );
}
