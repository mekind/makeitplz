import { useEffect, useRef, useState } from "react";

const DURATIONS = { focus: 25 * 60, break: 5 * 60 } as const;
type Mode = keyof typeof DURATIONS;

function formatTime(total: number): string {
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

function chime(context: AudioContext): void {
  const now = context.currentTime;
  [523.25, 659.25, 783.99].forEach((frequency, index) => {
    const osc = context.createOscillator();
    const gain = context.createGain();
    osc.type = "sine";
    osc.frequency.value = frequency;
    const start = now + index * 0.12;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(0.08, start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.45);
    osc.connect(gain).connect(context.destination);
    osc.start(start);
    osc.stop(start + 0.5);
  });
}

export default function Pomodoro() {
  const [mode, setMode] = useState<Mode>("focus");
  const [remaining, setRemaining] = useState(DURATIONS.focus);
  const [running, setRunning] = useState(false);
  const [distractions, setDistractions] = useState(0);
  const [away, setAway] = useState(false);
  const [message, setMessage] = useState("");
  const endsAt = useRef<number | null>(null);
  const audio = useRef<AudioContext | null>(null);
  const finishing = useRef(false);

  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      if (!endsAt.current) return;
      const left = Math.max(0, Math.ceil((endsAt.current - Date.now()) / 1000));
      setRemaining(left);
      if (left > 0 || finishing.current) return;
      finishing.current = true;
      endsAt.current = null;
      setRunning(false);
      if (audio.current) chime(audio.current);
      setMode((current) => {
        const next: Mode = current === "focus" ? "break" : "focus";
        setRemaining(DURATIONS[next]);
        setMessage(current === "focus" ? "집중 끝. 5분 쉬어가요." : "휴식 끝. 다시 집중해요.");
        return next;
      });
      finishing.current = false;
    }, 200);
    return () => window.clearInterval(id);
  }, [running]);

  useEffect(() => {
    const onVisibility = () => {
      const hidden = document.hidden;
      setAway(hidden && running && mode === "focus");
      if (hidden && running && mode === "focus") setDistractions((count) => count + 1);
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [mode, running]);

  const total = DURATIONS[mode];
  const progress = remaining / total;
  const radius = 86;
  const circumference = 2 * Math.PI * radius;

  function ensureAudio(): void {
    if (!audio.current) audio.current = new AudioContext();
    void audio.current.resume();
  }

  function start(): void {
    ensureAudio();
    endsAt.current = Date.now() + remaining * 1000;
    setRunning(true);
    setMessage("");
  }

  function pause(): void {
    if (endsAt.current) setRemaining(Math.max(0, Math.ceil((endsAt.current - Date.now()) / 1000)));
    endsAt.current = null;
    setRunning(false);
    setAway(false);
  }

  function reset(): void {
    endsAt.current = null;
    setRunning(false);
    setMode("focus");
    setRemaining(DURATIONS.focus);
    setDistractions(0);
    setAway(false);
    setMessage("");
  }

  return (
    <section className={away ? "pomo is-away" : "pomo"} aria-label="포모도로 타이머">
      <p className="kicker">WEEK 0 · 유틸</p>
      <h2>포모도로 타이머</h2>
      <div className="pomo-face">
        <svg viewBox="0 0 220 220" className="pomo-ring" aria-hidden="true">
          <circle cx="110" cy="110" r={radius} className="track" />
          <circle
            cx="110"
            cy="110"
            r={radius}
            className="value"
            strokeDasharray={circumference}
            strokeDashoffset={circumference * (1 - progress)}
          />
        </svg>
        <div className="pomo-readout">
          <span className="mono mode">{mode === "focus" ? "집중" : "휴식"}</span>
          <strong className="mono">{formatTime(remaining)}</strong>
        </div>
      </div>
      <div className="pomo-actions">
        {running ? (
          <button type="button" className="btn btn-primary" onClick={pause}>
            일시정지
          </button>
        ) : (
          <button type="button" className="btn btn-primary" onClick={start}>
            시작
          </button>
        )}
        <button type="button" className="btn btn-ghost" onClick={reset}>
          리셋
        </button>
      </div>
      {message ? <p className="pomo-done">{message}</p> : null}
      {distractions > 0 ? <p className="badge impossible">딴짓 감지 {distractions}</p> : <p className="muted">탭을 벗어나면 집중 중에만 기록해요.</p>}
    </section>
  );
}
