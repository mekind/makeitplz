import { useEffect, useState } from "react";
import { useLab } from "@/lib/lab";

export function PetSprite() {
  return (
    <svg className="pet-sprite" viewBox="0 0 64 72" width="64" height="72" aria-hidden="true">
      <ellipse cx="32" cy="68" rx="16" ry="3" fill="#17151F" opacity="0.18" />
      <g className="legs" fill="#17151F">
        <rect className="leg a" x="16" y="54" width="8" height="10" rx="3" />
        <rect className="leg b" x="40" y="54" width="8" height="10" rx="3" />
      </g>
      <rect x="13" y="6" width="14" height="12" rx="5" fill="#FF5B2E" />
      <rect x="37" y="6" width="14" height="12" rx="5" fill="#FF5B2E" />
      <rect x="5" y="14" width="54" height="42" rx="14" fill="#FF5B2E" />
      <rect x="13" y="28" width="38" height="16" rx="8" fill="#17151F" />
      <circle cx="40" cy="36" r="6" fill="#C6F432" />
    </svg>
  );
}

export function PixelPet() {
  const { pixelPet, safe } = useLab();
  const [reduce, setReduce] = useState(false);

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReduce(media.matches);
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);

  if (!pixelPet || safe) return null;
  return (
    <div className={reduce ? "pixel-roam still" : "pixel-roam"} aria-hidden="true">
      <div className="walker">
        <PetSprite />
      </div>
    </div>
  );
}
