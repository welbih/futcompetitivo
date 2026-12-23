"use client";

import { useId, useState } from "react";
import Image from "next/image";
import { teamLogoSource } from "../../equipes/logo-sources";
import type { Participant } from "../novo/championship-form";
import type { SchedulePhase } from "./championship-schedule";
import styles from "./championship-results.module.css";

const roundStatus: Record<string, string> = { PENDENTE: "Pendente", EM_ANDAMENTO: "Em andamento", FINALIZADA: "Finalizada" };
const matchStatus: Record<string, string> = { AGENDADA: "Agendada", EM_ANDAMENTO: "Em andamento", FINALIZADA: "Finalizada", CANCELADA: "Cancelada" };

function Opponent({ participant }: { participant: Participant }) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const url = participant.equipe.logoUrl?.trim();
  const usable = !!url && (/^https?:\/\//i.test(url) || /^\/(?!\/)/.test(url));
  return <div className={styles.opponent}>
    <span className={styles.logo}>{usable && failedUrl !== url
      ? <Image src={teamLogoSource(url)} alt="" width={40} height={44} unoptimized onError={() => setFailedUrl(url)} />
      : <span aria-hidden="true">{participant.equipe.nome.trim().slice(0, 2).toUpperCase()}</span>}</span>
    <strong>{participant.jogador.apelido?.trim() || participant.jogador.nome}</strong><small>{participant.equipe.nome}</small>
  </div>;
}

export default function ChampionshipResults({ phases, groupStage = false }: { phases: SchedulePhase[]; groupStage?: boolean }) {
  const uid = useId();
  const [roundKey, setRoundKey] = useState("all");
  const [groupKey, setGroupKey] = useState("all");
  const ordered = [...phases].sort((a, b) => a.ordem - b.ordem);
  const rounds = ordered.flatMap(phase => [...phase.rodadas].sort((a, b) => a.numero - b.numero).map(round => ({ phase, round, key: `${phase.id}:${round.id}` })));
  const groups = groupStage ? ordered.flatMap(phase => (phase.grupos || []).map(group => ({ phaseId: phase.id, group, key: `${phase.id}:${group.id}` }))) : [];
  const selectedRound = rounds.some(entry => entry.key === roundKey) ? roundKey : "all";
  const selectedGroup = groups.find(entry => entry.key === groupKey);
  const visible = rounds.filter(entry => selectedRound === "all" || entry.key === selectedRound).map(entry => ({
    ...entry,
    matches: entry.round.partidas.filter(match => !selectedGroup || (entry.phase.id === selectedGroup.phaseId &&
      selectedGroup.group.participantes.some(player => player.id === match.mandante.id) &&
      selectedGroup.group.participantes.some(player => player.id === match.visitante.id))),
  }));
  const total = visible.reduce((sum, entry) => sum + entry.matches.length, 0);

  return <section className={styles.results} aria-labelledby={`${uid}-title`}>
    <h3 id={`${uid}-title`}>Jogos e resultados</h3>
    <p className={styles.description}>Consulte todas as rodadas e seus placares, inclusive após o encerramento da fase.</p>
    <div className={styles.filters}>
      <div><label htmlFor={`${uid}-round`}>Rodada</label><select id={`${uid}-round`} value={selectedRound} onChange={event => setRoundKey(event.target.value)}>
        <option value="all">Todas as rodadas</option>
        {rounds.map(({ phase, round, key }) => <option key={key} value={key}>{ordered.length > 1 ? `Fase ${phase.ordem} · ` : ""}Rodada {round.numero} — {roundStatus[round.status] || round.status}</option>)}
      </select></div>
      {groupStage && <div><label htmlFor={`${uid}-group`}>Grupo</label><select id={`${uid}-group`} value={selectedGroup?.key || "all"} onChange={event => setGroupKey(event.target.value)}>
        <option value="all">Todos os grupos</option>
        {groups.map(({ group, key, phaseId }) => <option key={key} value={key}>{ordered.length > 1 ? `Fase ${ordered.find(phase => phase.id === phaseId)?.ordem} · ` : ""}{group.nome}</option>)}
      </select></div>}
    </div>
    <p className={styles.count} role="status">{total} {total === 1 ? "partida encontrada" : "partidas encontradas"}</p>
    {!total && <p className={styles.empty}>Nenhuma partida encontrada para os filtros selecionados.</p>}
    <div className={styles.rounds}>{visible.filter(entry => entry.matches.length).map(({ phase, round, matches, key }) => <article key={key} className={styles.round}>
      <header className={styles.roundHeading}><h4>{ordered.length > 1 ? `Fase ${phase.ordem} · ` : ""}Rodada {round.numero}</h4><span>{roundStatus[round.status] || round.status}</span></header>
      {matches.map(match => {
        const group = groupStage ? phase.grupos?.find(group => group.participantes.some(player => player.id === match.mandante.id) && group.participantes.some(player => player.id === match.visitante.id)) : undefined;
        const score = match.resultado;
        return <article key={match.id} className={styles.match}>
          <div className={styles.meta}>{group && <span>{group.nome}</span>}<span>{match.wo ? "W.O." : matchStatus[match.status] || match.status}</span></div>
          <div className={styles.scoreline}><Opponent participant={match.mandante} /><strong className={styles.score} aria-label={score ? `Placar: ${score.golsMandante} a ${score.golsVisitante}` : "Partida sem resultado"}>{score ? <>{score.golsMandante} <span>×</span> {score.golsVisitante}</> : <span>VS</span>}</strong><Opponent participant={match.visitante} /></div>
          {score?.penaltisMandante != null && score.penaltisVisitante != null && <p className={styles.penalties}>Pênaltis: {score.penaltisMandante} × {score.penaltisVisitante}</p>}
        </article>;
      })}
    </article>)}</div>
  </section>;
}
