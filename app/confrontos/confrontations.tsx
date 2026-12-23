"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import PlayerJersey from "../components/player-jersey";
import PlayerPicker from "./player-picker";
import MatchHistory from "./match-history";
import { playerName, type Confrontation, type Player } from "./types";
import styles from "./confrontations.module.css";

async function readResponse(response: Response) {
  const data = await response.json();
  if (!response.ok) throw new Error(data.detail || "Não foi possível carregar os confrontos.");
  return data;
}

export default function Confrontations() {
  const [catalog, setCatalog] = useState<{ players?: Player[]; error?: string } | null>(null);
  const [catalogRetry, setCatalogRetry] = useState(0);
  const [first, setFirst] = useState<Player | null>(null);
  const [second, setSecond] = useState<Player | null>(null);
  const [pages, setPages] = useState({ campeonatos: 0, x1: 0 });
  const [result, setResult] = useState<{ pair: string; key: string; data?: Confrontation; error?: string } | null>(null);
  const [retry, setRetry] = useState(0);
  const firstId = first?.id, secondId = second?.id;
  const pair = firstId && secondId && firstId !== secondId ? `${firstId}/${secondId}` : "";
  const key = `${pair}/${pages.campeonatos}/${pages.x1}/${retry}`;

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/jogadores", { signal: controller.signal, cache: "no-store" }).then(readResponse).then(data => {
      if (!Array.isArray(data)) throw new Error("A API retornou uma lista de jogadores inválida.");
      if (!controller.signal.aborted) setCatalog({ players: data });
    }).catch((error: unknown) => {
      if (!controller.signal.aborted) setCatalog({ error: error instanceof Error ? error.message : "Não foi possível carregar os jogadores." });
    });
    return () => controller.abort();
  }, [catalogRetry]);

  useEffect(() => {
    if (!pair) return;
    const controller = new AbortController();
    const query = new URLSearchParams({ paginaCampeonatos: String(pages.campeonatos), tamanhoCampeonatos: "10", paginaX1: String(pages.x1), tamanhoX1: "10" });
    fetch(`/api/jogadores/${firstId}/confrontos/${secondId}?${query}`, { signal: controller.signal, cache: "no-store" }).then(readResponse).then(data => {
      if (data?.jogador?.id !== firstId || data?.adversario?.id !== secondId || !data.campeonatos?.resumo || !data.x1?.resumo || !Array.isArray(data.campeonatos?.historico?.content) || !Array.isArray(data.x1?.historico?.content)) {
        throw new Error("A API retornou confrontos inválidos.");
      }
      if (!controller.signal.aborted) setResult({ pair, key, data });
    }).catch((error: unknown) => {
      if (!controller.signal.aborted) setResult({ pair, key, error: error instanceof Error ? error.message : "Não foi possível carregar os confrontos." });
    });
    return () => controller.abort();
  }, [firstId, secondId, pair, key, pages.campeonatos, pages.x1]);

  function selectPlayer(side: "first" | "second", player: Player | null) {
    if (player && player.id === (side === "first" ? secondId : firstId)) return;
    if (side === "first") setFirst(player); else setSecond(player);
    setPages({ campeonatos: 0, x1: 0 });
  }
  const current = result?.pair === pair ? result : null;
  const pending = Boolean(pair) && current?.key !== key;
  const data = current?.data;
  const players = catalog?.players || [];
  return <main className={`resource-page ${styles.page}`}>
    <header className={styles.heading}><p className="eyebrow">RIVALIDADES DA ARENA</p><h1>Confrontos</h1><p>Selecione dois jogadores e compare o histórico de cada modalidade.</p></header>
    {!catalog && <p className={styles.message} role="status">Carregando jogadores…</p>}
    {catalog?.error && <div className={styles.message} role="alert"><p>{catalog.error}</p><button type="button" onClick={() => { setCatalog(null); setCatalogRetry(value => value + 1); }}>Tentar novamente</button></div>}
    {catalog?.players && !players.some(player => player.ativo !== false) && <p className={styles.message}>Nenhum jogador disponível para seleção.</p>}
    <div className={styles.selectors}>
      <PlayerPicker side="um" players={players} selected={first} excludedId={secondId} disabled={!catalog?.players} onSelect={player => selectPlayer("first", player)} />
      <span className={styles.vs} aria-label="versus">VS</span>
      <PlayerPicker side="dois" players={players} selected={second} excludedId={firstId} disabled={!catalog?.players} onSelect={player => selectPlayer("second", player)} />
    </div>
    {first && second ? <>
      <div className={styles.players}>
        {[first, second].map((player, index) => <div className={styles.player} key={player.id}><PlayerJersey player={player} compact away={index === 1} /><Link href={`/jogadores/${player.id}`}>{playerName(player)}</Link>{player.apelido && <p>{player.nome}</p>}</div>)}
      </div>
      <div aria-busy={pending}>
        {pending && <p role="status" className={styles.message}>Carregando confrontos…</p>}
        {current?.key === key && current.error && <div role="alert" className={styles.message}><p>{current.error}</p><button type="button" onClick={() => setRetry(value => value + 1)}>Tentar novamente</button></div>}
        {data && <div className={styles.modalities}>
          <MatchHistory title="Campeonatos" data={data.campeonatos} jogador={data.jogador} adversario={data.adversario} pending={pending} onPage={page => setPages(previous => ({ ...previous, campeonatos: page }))} />
          <MatchHistory title="X1" data={data.x1} jogador={data.jogador} adversario={data.adversario} pending={pending} onPage={page => setPages(previous => ({ ...previous, x1: page }))} />
        </div>}
      </div>
      <p className={styles.note}>Somente partidas finalizadas. Ida e volta contam separadamente. Pênaltis não entram nos gols e partidas empatadas decididas nos pênaltis contam como empates.</p>
    </> : <p className={styles.message}>Escolha dois jogadores diferentes para consultar os confrontos.</p>}
  </main>;
}
