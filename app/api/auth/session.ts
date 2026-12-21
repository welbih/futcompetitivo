import { cookies } from "next/headers";

export const sessionCookie = "fc-session";
export const sessionOptions = { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax" as const, path: "/" };
export const apiBase = () => (process.env.FUTCOMPETITIVO_API_URL || "http://localhost:8080").replace(/\/$/, "");

// Claims are used only for display. The backend validates the token on API calls.
export function sessionUser(token: string) {
  try {
    const claims = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString("utf8"));
    if (typeof claims.exp !== "number" || claims.exp * 1000 <= Date.now() || typeof claims.nome !== "string" || !claims.nome.trim()) return null;
    return { firstName: claims.nome.trim().split(/\s+/)[0], expiresAt: claims.exp * 1000, isAdmin: Array.isArray(claims.authorities) && claims.authorities.includes("ROLE_ADMIN") };
  } catch { return null; }
}

export async function securityResponse(response: Response) {
  if (response.status !== 401 && response.status !== 403) return response;
  const body = await response.json().catch(() => null);
  const detail = response.status === 401
    ? "Sua sessão expirou ou não é mais válida. Entre novamente para continuar."
    : "Você não tem permissão para realizar esta ação.";
  const headers = new Headers({ "Cache-Control": "no-store" });
  const challenge = response.headers.get("WWW-Authenticate");
  if (challenge) headers.set("WWW-Authenticate", challenge);
  return Response.json({
    ...(body && typeof body === "object" && !Array.isArray(body) ? body : {}),
    detail: typeof body?.detail === "string" && body.detail.trim() ? body.detail : detail,
  }, { status: response.status, headers });
}

export async function apiFetch(path: string, init?: RequestInit) {
  const token = (await cookies()).get(sessionCookie)?.value;
  const user = token ? sessionUser(token) : null;
  const writing = !["GET", "HEAD", "OPTIONS"].includes((init?.method || "GET").toUpperCase());
  if (writing && !user) return Response.json({ detail: "Entre na sua conta para continuar." }, { status: 401 });
  const headers = new Headers(init?.headers);
  if (token && user) headers.set("Authorization", `Bearer ${token}`);
  const response = await fetch(`${apiBase()}${path}`, { ...init, headers, cache: "no-store", signal: AbortSignal.timeout(15000) });
  return securityResponse(response);
}

export function sameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  return !origin || origin === new URL(request.url).origin;
}
