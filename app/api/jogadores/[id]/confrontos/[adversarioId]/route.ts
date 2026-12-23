import { playerRequest, validPlayerId } from "../../../upstream";

export async function GET(request: Request, { params }: { params: Promise<{ id: string; adversarioId: string }> }) {
  const { id, adversarioId } = await params;
  if (!validPlayerId(id) || !validPlayerId(adversarioId)) return Response.json({ detail: "Selecione dois jogadores válidos." }, { status: 400 });
  if (id === adversarioId) return Response.json({ detail: "Os jogadores do confronto devem ser diferentes." }, { status: 400 });
  const input = new URL(request.url).searchParams;
  const query = new URLSearchParams();
  for (const [key, minimum, maximum, fallback] of [
    ["paginaCampeonatos", 0, 2147483647, 0], ["tamanhoCampeonatos", 1, 100, 20],
    ["paginaX1", 0, 2147483647, 0], ["tamanhoX1", 1, 100, 20],
  ] as const) {
    const raw = input.get(key) ?? String(fallback);
    const value = Number(raw);
    if (!/^\d+$/.test(raw) || !Number.isSafeInteger(value) || value < minimum || value > maximum) {
      return Response.json({ detail: "Paginação inválida. Use páginas a partir de zero e tamanhos entre 1 e 100." }, { status: 400 });
    }
    query.set(key, String(value));
  }
  return playerRequest(`/${id}/confrontos/${adversarioId}?${query}`);
}
