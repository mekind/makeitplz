import { useEffect, useRef, useState } from "react";
import { useLab } from "@/lib/lab";

interface Spark {
  id: number;
  x: number;
  y: number;
  color: string;
  size: number;
}

export function Sparkles() {
  const { sparkles, safe } = useLab();
  const [dots, setDots] = useState<Spark[]>([]);
  const nextId = useRef(0);

  useEffect(() => {
    if (!sparkles || safe || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const onMove = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;
      if (nextId.current % 3 !== 0) {
        nextId.current += 1;
        return;
      }
      const spark: Spark = {
        id: nextId.current,
        x: event.clientX,
        y: event.clientY,
        color: nextId.current % 2 === 0 ? "#C6F432" : "#FF5B2E",
        size: 6 + (nextId.current % 4),
      };
      nextId.current += 1;
      setDots((current) => [...current.slice(-18), spark]);
      window.setTimeout(() => {
        setDots((current) => current.filter((item) => item.id !== spark.id));
      }, 700);
    };
    window.addEventListener("pointermove", onMove);
    return () => window.removeEventListener("pointermove", onMove);
  }, [safe, sparkles]);

  if (!sparkles || safe) return null;
  return (
    <div className="spark-layer" aria-hidden="true">
      {dots.map((spark) => (
        <span
          key={spark.id}
          className="spark"
          style={{ left: spark.x, top: spark.y, background: spark.color, width: spark.size, height: spark.size }}
        />
      ))}
    </div>
  );
}
