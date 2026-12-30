import { useEffect, useState, type FormEvent } from "react";
import type { GuestbookEntry } from "@shared/types";
import { ApiError, api } from "@/lib/api";
import { getTurnstileToken } from "@/lib/turnstile";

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

  async function load(): Promise<void> {
    const [list, home] = await Promise.all([
      api<ListResponse>("/api/guestbook"),
      api<{ turnstileSiteKey: string | null; settings?: { requireApproval?: boolean } }>("/api/home"),
    ]);
    setEntries(list.entries);
    setSiteKey(home.turnstileSiteKey);
    setRequireApproval(Boolean(home.settings?.requireApproval));
  }

  useEffect(() => {
    void load().catch((reason: unknown) => {
      setError(reason instanceof ApiError ? reason.message : "방명록을 불러오지 못했어요.");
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
      setError(reason instanceof ApiError ? reason.message : "남기지 못했어요.");
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="guest" aria-label="한 줄 방명록">
      <p className="kicker">WEEK 0 · 커뮤니티</p>
      <h2>한 줄 방명록</h2>
      <p className="muted">최근 {Math.min(entries.length, 50)}줄 표시 · 최대 50줄까지 보여 줘요.</p>
      <form className="guest-form" onSubmit={(event) => void onSubmit(event)}>
        <label>
          <span className="sr-only">닉네임</span>
          <input value={nickname} maxLength={12} placeholder="닉네임 · 비우면 익명" onChange={(event) => setNickname(event.target.value)} />
        </label>
        <label>
          <span className="sr-only">한 줄</span>
          <input value={message} maxLength={40} required placeholder="한 줄만 적어 주세요" onChange={(event) => setMessage(event.target.value)} />
        </label>
        <button className="btn btn-primary" type="submit" disabled={pending}>
          {pending ? "남기는 중" : "남기기"}
        </button>
      </form>
      {requireApproval ? <p className="note">지금은 확인 후 공개돼요.</p> : null}
      {note ? <p className="note">{note}</p> : null}
      {error ? <p className="form-error" role="alert">{error}</p> : null}
      <ol className="guest-list">
        {entries.length === 0 ? <li className="muted">첫 줄을 남겨 주세요.</li> : null}
        {entries.map((entry) => (
          <li key={entry.id}>
            <strong>@{entry.nickname}</strong>
            <span>{entry.message}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}
