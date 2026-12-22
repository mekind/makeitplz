export function escapeXml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => {
    if (char === "&") return "&amp;";
    if (char === "<") return "&lt;";
    if (char === ">") return "&gt;";
    if (char === '"') return "&quot;";
    return "&#39;";
  });
}

function wrapTitle(title: string): string[] {
  const chars = [...title];
  if (chars.length <= 16) return [title];
  return [chars.slice(0, 16).join(""), chars.slice(16, 32).join("")];
}

export function renderShareSvg(title: string, proposerName: string): string {
  const lines = wrapTitle(title);
  const titleMarkup = lines
    .map((line, index) => `<text x="96" y="${250 + index * 78}" font-family="Pretendard, Apple SD Gothic Neo, sans-serif" font-size="64" font-weight="800" fill="#17151F">${escapeXml(line)}</text>`)
    .join("");
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <rect width="1200" height="630" fill="#FFF8EE"/>
  <rect x="72" y="72" width="96" height="96" rx="28" fill="#FF5B2E"/>
  <rect x="92" y="108" width="56" height="28" rx="14" fill="#17151F"/>
  <circle cx="132" cy="122" r="10" fill="#C6F432"/>
  <text x="188" y="118" font-family="Space Grotesk, Pretendard, sans-serif" font-size="42" font-weight="700" fill="#17151F">makeit<tspan fill="#EE4A19">plz</tspan></text>
  <text x="188" y="156" font-family="Pretendard, Apple SD Gothic Neo, sans-serif" font-size="24" fill="#17151F" opacity="0.7">만들어주세요</text>
  ${titleMarkup}
  <text x="96" y="470" font-family="Pretendard, Apple SD Gothic Neo, sans-serif" font-size="28" fill="#17151F">제안 @${escapeXml(proposerName)}</text>
  <rect x="96" y="510" width="430" height="52" rx="26" fill="#C6F432"/>
  <text x="124" y="544" font-family="JetBrains Mono, ui-monospace, monospace" font-size="22" font-weight="700" fill="#17151F">SUN 21:00 배포 예정</text>
</svg>`;
}
