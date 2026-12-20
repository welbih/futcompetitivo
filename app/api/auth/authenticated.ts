import { cookies } from "next/headers";
import { sameOrigin, sessionCookie, sessionUser } from "./session";

export async function requireAuthenticated(request: Request) {
  if (!sameOrigin(request)) return Response.json({ detail: "Origem inválida." }, { status: 403 });
  const token = (await cookies()).get(sessionCookie)?.value;
  if (!token || !sessionUser(token)) return Response.json({ detail: "Entre na sua conta para continuar." }, { status: 401 });
  // The session token is forwarded to the API, which validates its signature and revocation.
  return null;
}
