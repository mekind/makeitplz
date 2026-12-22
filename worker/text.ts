import { HttpError } from "./http";

const URL_RE = /https?:\/\/|www\.|(?:[a-z0-9-]+\.)+(?:com|net|org|io|dev|app|me|gg|xyz|link|kr)\b/i;
const SUBSTRINGS = ["씨발", "시발", "병신", "개새끼", "fuck", "shit", "bitch"];
const TOKENS = new Set(["ㅅㅂ", "ㅂㅅ", "ㅄ"]);

interface CleanOptions {
  min: number;
  max: number;
  empty: string;
  long: string;
  optional?: boolean;
}

export function normalizeTitle(title: string): string {
  return title.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
}

export function cleanLine(input: string, options: CleanOptions): string {
  const text = input
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .replace(/[<>]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  const length = [...text].length;
  if (length === 0 && options.optional) return "";
  if (length < options.min) throw new HttpError(400, options.empty, "invalid");
  if (length > options.max) throw new HttpError(400, options.long, "too_long");
  if (URL_RE.test(text)) throw new HttpError(400, "링크는 올릴 수 없어요. 글로만 적어 주세요.", "url_blocked");
  const folded = text.toLowerCase().replace(/\s+/g, "");
  if (SUBSTRINGS.some((word) => folded.includes(word.replace(/\s+/g, "")))) {
    throw new HttpError(400, "다른 표현으로 부탁해요.", "profanity");
  }
  for (const token of text.toLowerCase().split(/[^\p{L}\p{N}]+/u)) {
    if (TOKENS.has(token)) throw new HttpError(400, "다른 표현으로 부탁해요.", "profanity");
  }
  return text;
}
