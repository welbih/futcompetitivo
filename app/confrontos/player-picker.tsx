"use client";

import { useState } from "react";
import { filterPlayers, playerName, type Player } from "./types";
import styles from "./confrontations.module.css";

export default function PlayerPicker({ side, players, selected, excludedId, disabled, onSelect }: {
  side: "um" | "dois"; players: Player[]; selected: Player | null; excludedId?: number;
  disabled: boolean; onSelect: (player: Player | null) => void;
}) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const options = filterPlayers(players, selected && query === playerName(selected) ? "" : query, excludedId);
  function choose(player: Player) { onSelect(player); setQuery(playerName(player)); setOpen(false); }
  return <div className={styles.picker} onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false); }}>
    <label htmlFor={`jogador-${side}`}>Jogador {side === "um" ? "1" : "2"}</label>
    <input id={`jogador-${side}`} type="search" autoComplete="off" placeholder="Nome ou apelido" value={query} disabled={disabled}
      aria-describedby={`ajuda-${side}`} onFocus={() => setOpen(true)}
      onChange={event => { setQuery(event.target.value); onSelect(null); setOpen(true); }}
      onKeyDown={event => {
        if (event.key === "Escape") setOpen(false);
        if (event.key === "Enter" && open && options.length) { event.preventDefault(); choose(options[0]); }
      }} />
    <span id={`ajuda-${side}`} className={styles.pickerHelp}>{selected ? "Jogador selecionado" : "Busque e selecione um jogador"}</span>
    {open && !disabled && <div className={styles.options}>
      {options.length ? <ul aria-label={`Opções para jogador ${side === "um" ? "1" : "2"}`}>{options.map(player => <li key={player.id}><button type="button" onClick={() => choose(player)}><strong>{playerName(player)}</strong>{player.apelido && <small>{player.nome}</small>}</button></li>)}</ul>
        : <p>Nenhum jogador disponível para essa busca.</p>}
    </div>}
  </div>;
}
