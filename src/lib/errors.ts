import { ApiError } from "@/lib/api";

/** 사용자에게 보여줄 짧은 실패 문구. 원인별로 나눕니다. */
export function explainApiError(reason: unknown, fallback = "요청에 실패했어요."): string {
  if (!(reason instanceof ApiError)) {
    if (reason instanceof Error && reason.message === "turnstile") {
      return "사람 확인(Turnstile)을 통과하지 못했어요. 다시 시도해 주세요.";
    }
    return fallback;
  }
  switch (reason.code) {
    case "turnstile_failed":
    case "turnstile_required":
      return "사람 확인(Turnstile)을 통과하지 못했어요. 다시 시도해 주세요.";
    case "turnstile_unconfigured":
      return "사람 확인 설정이 아직 준비되지 않았어요. 잠시 후 다시 시도해 주세요.";
    case "rate_limited":
      return "요청이 너무 빨라요. 조금만 기다렸다가 다시 해 주세요.";
    case "duplicate_title":
      return "이번 회차에 같은 제목이 이미 있어요. 다른 말로 적어 주세요.";
    case "writes_frozen":
      return "지금은 제안과 투표를 잠시 멈춰 두었어요.";
    case "url_blocked":
      return "링크는 넣을 수 없어요. 문구만 남겨 주세요.";
    case "too_large":
      return "내용이 너무 길어요.";
    case "vote_closed":
    case "wrong_week":
    case "not_voting":
      return reason.message;
    default:
      break;
  }
  if (reason.status >= 500) return "서버에 잠시 문제가 생겼어요. 다시 시도해 주세요.";
  if (reason.status === 400) return reason.message || "입력 내용을 확인해 주세요.";
  return reason.message || fallback;
}
