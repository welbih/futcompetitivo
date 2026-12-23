import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { createRequire } from "node:module";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

const require = createRequire(import.meta.url);
function load(file, imports) {
  const exports = {};
  const code = ts.transpileModule(fs.readFileSync(file, "utf8"), { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true,
  } }).outputText;
  vm.runInNewContext(code, { exports, require: name => imports[name] ?? (name.endsWith(".css")
    ? { __esModule: true, default: new Proxy({}, { get: (_target, key) => String(key) }) } : require(name)),
  fetch: () => { throw new Error("History must use the loaded championship without requests"); } });
  return exports.default;
}
function find(tree, type) {
  if (!tree || typeof tree !== "object") return [];
  if (Array.isArray(tree)) return tree.flatMap(child => find(child, type));
  return [...(tree.type === type ? [tree] : []), ...find(tree.props?.children, type)];
}
function hooks() {
  const states = [];
  let cursor = 0;
  return {
    reset() { cursor = 0; },
    react: { ...React, useId: () => "results", useRef: value => ({ current: value }), useState(initial) {
      const index = cursor++;
      if (!(index in states)) states[index] = typeof initial === "function" ? initial() : initial;
      return [states[index], value => { states[index] = typeof value === "function" ? value(states[index]) : value; }];
    } },
  };
}
const participant = (id, nome) => ({ id, ativo: true, jogador: { id, nome, apelido: nome, ativo: true }, equipe: { id, nome: `Equipe ${nome}`, logoUrl: null, ativo: true } });
const [ana, bruno, carlos, diego] = [participant(1, "Ana"), participant(2, "Bruno"), participant(3, "Carlos"), participant(4, "Diego")];
const match = (id, mandante, visitante, resultado = null, wo = false) => ({ id, mandante, visitante, resultado, wo, status: resultado ? "FINALIZADA" : "AGENDADA" });
const phases = [{ id: 10, ordem: 1, tipo: "GRUPOS", grupos: [
  { id: 1, nome: "Grupo A", participantes: [ana, bruno] }, { id: 2, nome: "Grupo B", participantes: [carlos, diego] },
], rodadas: [
  { id: 102, numero: 2, status: "PENDENTE", partidas: [match(3, bruno, ana), match(4, diego, carlos)] },
  { id: 101, numero: 1, status: "FINALIZADA", partidas: [
    match(1, ana, bruno, { golsMandante: 0, golsVisitante: 0, penaltisMandante: 4, penaltisVisitante: 5 }),
    match(2, carlos, diego, { golsMandante: 3, golsVisitante: 0 }, true),
  ] },
] }];

function results(props = { phases, groupStage: true }) {
  const state = hooks();
  const Component = load("app/campeonatos/[id]/championship-results.tsx", {
    react: state.react, "next/image": () => null, "../../equipes/logo-sources": { teamLogoSource: url => url },
  });
  const tree = () => { state.reset(); return Component(props); };
  return {
    html: () => renderToStaticMarkup(tree()),
    select(name, value) { find(tree(), "select").find(element => element.props.id.endsWith(name)).props.onChange({ target: { value } }); },
  };
}

test("public history displays every round in order, zero scores, penalties and W.O. without edit controls", () => {
  const view = results();
  const html = view.html();
  assert.ok(html.includes("Todas as rodadas") && html.includes("Todos os grupos"));
  assert.ok(html.indexOf("<h4>Rodada 1</h4>") < html.indexOf("<h4>Rodada 2</h4>"));
  assert.ok(html.includes('aria-label="Placar: 0 a 0"') && html.includes("Pênaltis: 4 × 5") && html.includes("W.O."));
  assert.ok(html.includes('aria-label="Partida sem resultado"'));
  assert.ok(html.includes("4 partidas encontradas"));
  assert.ok(!html.includes("Editar") && !html.includes("<button") && !html.includes("Entre na sua conta"));
});

test("round and group filters combine and can return to all rounds and groups", () => {
  const view = results();
  view.select("round", "10:101");
  view.select("group", "10:2");
  const filtered = view.html();
  assert.ok(filtered.includes("1 partida encontrada"));
  assert.ok(filtered.includes("<strong>Carlos</strong>") && filtered.includes("<strong>Diego</strong>"));
  assert.ok(!filtered.includes("<strong>Ana</strong>") && !filtered.includes("<h4>Rodada 2</h4>"));
  view.select("round", "all");
  assert.ok(view.html().includes("2 partidas encontradas"));
  view.select("group", "all");
  assert.ok(view.html().includes("4 partidas encontradas"));
});

test("league history has round selection without group controls and supports completed phases", () => {
  const view = results({ phases: [{ ...phases[0], tipo: "LIGA", grupos: undefined }], groupStage: false });
  view.select("round", "10:101");
  const html = view.html();
  assert.ok(html.includes("2 partidas encontradas") && html.includes('aria-label="Placar: 3 a 0"'));
  assert.ok(!html.includes("Todos os grupos") && !html.includes("Grupo A"));
});

test("empty filtered rounds show a message instead of matches from another group or phase", () => {
  const otherPhase = { ...phases[0], id: 20, ordem: 2, rodadas: [{ ...phases[0].rodadas[1], id: 201 }] };
  const view = results({ phases: [...phases, otherPhase], groupStage: true });
  view.select("group", "20:1");
  view.select("round", "10:101");
  const html = view.html();
  assert.ok(html.includes("Nenhuma partida encontrada para os filtros selecionados."));
  assert.ok(!html.includes("<strong>Ana</strong>"));
});

test("history and standings remain available to anonymous visitors in a completed league or group phase", () => {
  for (const kind of ["leagueStage", "groupStage", "pureLeague"]) {
    const state = hooks();
    const History = () => null;
    const placeholder = () => null;
    const Component = load("app/campeonatos/[id]/championship-schedule.tsx", {
      react: state.react,
      "../../components/use-admin-permission": { useAuthenticatedPermission: () => false },
      "./player-record": { playerRecords: () => new Map() },
      "../../equipes/logo-sources": { teamLogoSource: url => url },
      "next/image": placeholder, "./encounter-matrix": placeholder, "./group-matrices": placeholder,
      "./group-standings": placeholder, "./championship-standings": placeholder, "./championship-scorers": placeholder,
      "./match-result-dialog": placeholder, "./championship-results": History,
    });
    const props = { phases: [{ ...phases[0], tipo: kind === "groupStage" ? "GRUPOS" : "LIGA", rodadas: [phases[0].rodadas[1]] }], participants: [ana, bruno, carlos, diego], championshipId: 1, editable: false, onUpdated() {}, ...(kind === "pureLeague" ? {} : { [kind]: true }) };
    const tree = () => { state.reset(); return Component(props); };
    const button = find(tree(), "button").find(element => element.props.children === "Jogos e resultados");
    assert.ok(button && !button.props.disabled);
    button.props.onClick();
    assert.equal(find(tree(), History).length, 1);
    assert.equal(find(tree(), History)[0].props.groupStage, kind === "groupStage");
    assert.ok(find(tree(), "div").some(element => element.props.hidden === true));
    const standings = find(tree(), "button").find(element => element.props.children === "Classificação atual");
    standings.props.onClick();
    assert.equal(find(tree(), History).length, 0);
  }
});
