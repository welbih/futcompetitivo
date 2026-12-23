"use client";

import Link from "next/link";
import { useState } from "react";
import { playerName, type Match, type Modality, type Player, type Team } from "./types";
import styles from "./confrontations.module.css";

function TeamLogo({ team }: { team: Team | null }) {
  const [failed, setFailed] = useState(false);
  return <span className={styles.logo}>{team?.logoUrl && !failed
    // Logos are external assets supplied by the API.
    // eslint-disable-next-line @next/next/no-img-element
    ? <img src={team.logoUrl} alt="" loading="lazy" onError={() => setFailed(true)} />
    : <span aria-hidden="true">{team?.nome.charAt(0) || "FC"}</span>}</span>;
}

function MatchCard({ match }: { match: Match }) {
  const championship = match.origem === "CAMPEONATO";
  const competition = championship && match.competicao.organizacao
    ? `Campeonato ${match.competicao.organizacao.nome}${match.competicao.edicao != null ? ` · ${match.competicao.edicao}ª edição` : ""}`
    : match.competicao.nome;
  const context = [
    match.fase?.etapa?.nome || ({ LIGA: "Liga", GRUPOS: "Fase de grupos", FASE_DE_GRUPOS: "Fase de grupos", ELIMINATORIA: "Mata a mata", SWISS: "Suíço" }[match.fase?.tipo || ""]),
    match.rodada && `${match.rodada.numero}ª rodada`,
    match.numeroPartida != null && `Jogo ${match.numeroPartida}`,
    match.idaOuVolta && ({ IDA: "Ida", VOLTA: "Volta", JOGO_UNICO: "Jogo único" }[match.idaOuVolta]),
  ].filter(Boolean).join(" · ");
  return <article className={styles.match}>
    <div className={styles.scoreline}>
      <div className={styles.opponent}><TeamLogo key={match.equipeJogador?.logoUrl} team={match.equipeJogador} /><strong>{playerName(match.jogador)}</strong>{match.equipeJogador && <small>{match.equipeJogador.nome}</small>}</div>
      <strong className={styles.score} aria-label={`${playerName(match.jogador)} ${match.golsJogador} a ${match.golsAdversario} ${playerName(match.adversario)}`}><span>{match.golsJogador}</span><span aria-hidden="true">×</span><span>{match.golsAdversario}</span></strong>
      <div className={styles.opponent}><TeamLogo key={match.equipeAdversario?.logoUrl} team={match.equipeAdversario} /><strong>{playerName(match.adversario)}</strong>{match.equipeAdversario && <small>{match.equipeAdversario.nome}</small>}</div>
    </div>
    {match.penaltis && <p className={styles.penalties}>Pênaltis: {match.penaltis.jogador} × {match.penaltis.adversario}</p>}
    <div className={styles.context}><Link href={championship ? `/campeonatos/${match.competicao.id}` : "/x1"}>{competition} <span aria-hidden="true">↗</span></Link>{context && <p>{context}</p>}{match.dataPartida && <p>{new Date(match.dataPartida).toLocaleDateString("pt-BR")}</p>}</div>
  </article>;
}

export default function MatchHistory({ title, data, jogador, adversario, pending, onPage }: {
  title: string; data: Modality; jogador: Player; adversario: Player; pending: boolean; onPage: (page: number) => void;
}) {
  const { resumo, historico } = data;
  return <section className={styles.modality} aria-label={`Confrontos em ${title}`}>
    <h2>{title}</h2>
    <p className={styles.total}><strong>{resumo.totalPartidas}</strong> {resumo.totalPartidas === 1 ? "partida disputada" : "partidas disputadas"}</p>
    <dl className={styles.summary}>
      <div><dt>Vitórias de {playerName(jogador)}</dt><dd>{resumo.vitoriasJogador}</dd></div>
      <div><dt>Empates</dt><dd>{resumo.empates}</dd></div>
      <div><dt>Vitórias de {playerName(adversario)}</dt><dd>{resumo.vitoriasAdversario}</dd></div>
    </dl>
    <dl className={styles.goals}>
      <div><dt>Gols de {playerName(jogador)}</dt><dd>{resumo.golsJogador}</dd></div>
      <div><dt>Gols de {playerName(adversario)}</dt><dd>{resumo.golsAdversario}</dd></div>
    </dl>
    <header className={styles.historyHeading}><h3>Histórico dos jogos</h3><p>{historico.totalElements} {historico.totalElements === 1 ? "jogo" : "jogos"}</p></header>
    {!historico.content.length ? <p className={styles.message}>{resumo.totalPartidas ? "Não há partidas nesta página." : `Esses jogadores ainda não têm partidas finalizadas em ${title}.`}</p>
      : <div className={styles.matches}>{historico.content.map(match => <MatchCard key={match.partidaId} match={match} />)}</div>}
    {historico.totalPages > 0 && <nav className={styles.pagination} aria-label={`Páginas de ${title}`}>
      <button type="button" disabled={pending || historico.page === 0} onClick={() => onPage(Math.max(0, historico.page - 1))} aria-label={`Página anterior de ${title}`}>Anterior</button>
      <span>Página {historico.page + 1} de {historico.totalPages}</span>
      <button type="button" disabled={pending || historico.page + 1 >= historico.totalPages} onClick={() => onPage(historico.page + 1)} aria-label={`Próxima página de ${title}`}>Próxima</button>
    </nav>}
  </section>;
}
