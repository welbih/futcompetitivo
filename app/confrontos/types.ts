export type Player = { id: number; nome: string; apelido: string | null; ativo?: boolean };
export type Team = { id: number; nome: string; logoUrl: string | null };
export type Match = {
  partidaId: number; origem: "CAMPEONATO" | "X1"; jogador: Player; adversario: Player; jogadorMandante: boolean;
  equipeJogador: Team | null; equipeAdversario: Team | null;
  golsJogador: number; golsAdversario: number; penaltis: { jogador: number; adversario: number } | null;
  competicao: { id: number; nome: string; organizacao: { id: number; nome: string } | null; edicao: number | null };
  fase: { tipo: string; etapa: { codigo: string; nome: string } | null } | null;
  rodada: { numero: number } | null;
  idaOuVolta: "IDA" | "VOLTA" | "JOGO_UNICO" | null; numeroPartida: number | null; dataPartida: string | null;
};
export type Modality = {
  resumo: { totalPartidas: number; vitoriasJogador: number; vitoriasAdversario: number; empates: number; golsJogador: number; golsAdversario: number };
  historico: { content: Match[]; page: number; size: number; totalElements: number; totalPages: number };
};
export type Confrontation = { jogador: Player; adversario: Player; campeonatos: Modality; x1: Modality };

export const playerName = (player: Player) => player.apelido?.trim() || player.nome;
const normalize = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR").trim();
export function filterPlayers(players: Player[], query: string, excludedId?: number) {
  const search = normalize(query);
  return players.filter(player => player.ativo !== false && player.id !== excludedId &&
    (!search || normalize(player.nome).includes(search) || normalize(player.apelido || "").includes(search)))
    .sort((a, b) => playerName(a).localeCompare(playerName(b), "pt-BR", { sensitivity: "base" }) || a.id - b.id);
}
