export class ApiError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const ADMIN_SESSION_KEY = "makeitplz.adminToken";

export function readAdminToken(): string {
  try {
    return sessionStorage.getItem(ADMIN_SESSION_KEY) ?? "";
  } catch {
    return "";
  }
}

export function writeAdminToken(token: string): void {
  sessionStorage.setItem(ADMIN_SESSION_KEY, token);
}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  if (init?.body && !headers.has("content-type")) headers.set("content-type", "application/json");
  if (path.startsWith("/api/admin")) {
    const token = readAdminToken();
    if (token && !headers.has("authorization")) headers.set("authorization", `Bearer ${token}`);
  }
  const response = await fetch(path, { ...init, headers });
  const text = await response.text();
  const data = text ? (JSON.parse(text) as { error?: string; code?: string }) : null;
  if (!response.ok) {
    throw new ApiError(data?.error ?? "요청에 실패했어요.", response.status, data?.code);
  }
  return data as T;
}
