import { requireAuthenticated } from "../../../../auth/authenticated";
import { championshipRequest, type ChampionshipContext } from "../../../upstream";

export async function POST(request: Request, { params }: ChampionshipContext) {
  const authenticationError = await requireAuthenticated(request);
  if (authenticationError) return authenticationError;
  return championshipRequest((await params).id, { method: "POST" }, "/rodadas/swiss");
}
