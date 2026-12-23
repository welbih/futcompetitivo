import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { createRequire } from "node:module";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

const require = createRequire(import.meta.url);
const settle = () => new Promise(resolve => setImmediate(resolve));
function load(file, imports = {}, globals = {}) {
  const exports = {};
  const code = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  }).outputText;
  vm.runInNewContext(code, { exports, Response, Request, URL, URLSearchParams, AbortController, Error,
    require: name => imports[name] ?? (name.endsWith(".css") ? { __esModule: true, default: new Proxy({}, { get: (_target, key) => String(key) }) } : require(name)), ...globals });
  return exports;
}
const types = load("app/confrontos/types.ts");
const players = [{ id: 1, nome: "Ana Silva", apelido: "Águia", ativo: true }, { id: 2, nome: "Bruno", apelido: null, ativo: true }, { id: 3, nome: "Carlos", apelido: "C10", ativo: true }];

test("public confrontation proxy validates IDs and independent pagination before calling the API", async () => {
  const calls = [];
  const route = load("app/api/jogadores/[id]/confrontos/[adversarioId]/route.ts", { "../../../upstream": {
    validPlayerId: id => /^[1-9]\d*$/.test(id) && Number.isSafeInteger(Number(id)),
    playerRequest: async path => { calls.push(path); return Response.json({ ok: true }); },
  } });
  const get = (id, adversarioId, query = "") => route.GET(new Request(`http://localhost/api?${query}`), { params: Promise.resolve({ id, adversarioId }) });
  for (const [id, other] of [["1", "1"], ["0", "2"], ["abc", "2"], ["1", "-2"], ["9007199254740992", "2"]]) assert.equal((await get(id, other)).status, 400);
  for (const query of ["paginaCampeonatos=-1", "paginaX1=1.5", "paginaX1=2147483648", "tamanhoCampeonatos=101", "tamanhoX1=0", "paginaX1=", "tamanhoX1=abc"]) assert.equal((await get("1", "2", query)).status, 400);
  assert.equal(calls.length, 0);
  assert.equal((await get("1", "2", "paginaCampeonatos=3&tamanhoCampeonatos=10&paginaX1=1&tamanhoX1=20")).status, 200);
  assert.equal(calls[0], "/1/confrontos/2?paginaCampeonatos=3&tamanhoCampeonatos=10&paginaX1=1&tamanhoX1=20");
  await get("1", "2");
  assert.equal(calls[1], "/1/confrontos/2?paginaCampeonatos=0&tamanhoCampeonatos=20&paginaX1=0&tamanhoX1=20");
});

test("player search matches name or nickname without accents and excludes inactive and opposing players", () => {
  const catalog = [...players, { id: 4, nome: "Desativado", apelido: "Águia", ativo: false }];
  assert.deepEqual(Array.from(types.filterPlayers(catalog, "aguia"), player => player.id), [1]);
  assert.deepEqual(Array.from(types.filterPlayers(catalog, "SILVA"), player => player.id), [1]);
  assert.equal(types.filterPlayers(catalog, "", 1).some(player => player.id === 1 || player.id === 4), false);
});

function response(first = players[0], second = players[1], campPage = 0, x1Page = 0) {
  const modality = page => ({
    resumo: { totalPartidas: 40, vitoriasJogador: 20, vitoriasAdversario: 15, empates: 5, golsJogador: 90, golsAdversario: 65 },
    historico: { content: [], page, size: 10, totalElements: 40, totalPages: 4 },
  });
  return { jogador: first, adversario: second, campeonatos: modality(campPage), x1: modality(x1Page) };
}
function find(tree, type) {
  if (!tree || typeof tree !== "object") return [];
  if (Array.isArray(tree)) return tree.flatMap(child => find(child, type));
  return [...(tree.type === type ? [tree] : []), ...find(tree.props?.children, type)];
}
function page() {
  const states = [], effects = [], requests = [];
  let cursor = 0, effectCursor = 0;
  const Picker = () => null, History = () => null;
  const hooks = {
    useState(initial) {
      const index = cursor++;
      if (!(index in states)) states[index] = initial;
      return [states[index], value => { states[index] = typeof value === "function" ? value(states[index]) : value; }];
    },
    useEffect(run, dependencies) {
      const index = effectCursor++, previous = effects[index];
      if (previous && dependencies.every((value, i) => value === previous.dependencies[i])) return;
      previous?.cleanup?.();
      effects[index] = { dependencies, cleanup: run() };
    },
  };
  const component = load("app/confrontos/confrontations.tsx", {
    react: { ...React, ...hooks }, "next/link": ({ children }) => React.createElement("span", null, children),
    "../components/player-jersey": () => null, "./player-picker": Picker, "./match-history": History, "./types": types,
  }, { fetch: (url, init) => new Promise((resolve, reject) => requests.push({ url, init, resolve, reject })) });
  const render = () => { cursor = effectCursor = 0; return component.default(); };
  return { requests, render, pickers: () => find(render(), Picker), histories: () => find(render(), History) };
}

test("selection blocks duplicate players; pagination stays independent and switching pair resets both pages", async () => {
  const view = page();
  view.render();
  assert.equal(view.requests[0].url, "/api/jogadores");
  view.requests[0].resolve(Response.json(players));
  await settle();
  view.pickers()[0].props.onSelect(players[0]);
  assert.equal(view.pickers()[1].props.excludedId, 1);
  view.pickers()[1].props.onSelect(players[0]);
  view.render();
  assert.equal(view.requests.length, 1);
  view.pickers()[1].props.onSelect(players[1]);
  view.render();
  assert.ok(view.requests[1].url.startsWith("/api/jogadores/1/confrontos/2?"));
  view.requests[1].resolve(Response.json(response()));
  await settle();
  assert.equal(view.histories()[0].props.data.resumo.totalPartidas, 40);
  view.histories()[0].props.onPage(1);
  view.render();
  assert.ok(view.requests[2].url.includes("paginaCampeonatos=1") && view.requests[2].url.includes("paginaX1=0"));
  assert.ok(view.histories().every(item => item.props.pending));
  view.requests[2].resolve(Response.json(response(players[0], players[1], 1, 0)));
  await settle();
  view.histories()[1].props.onPage(2);
  view.render();
  assert.ok(view.requests[3].url.includes("paginaCampeonatos=1") && view.requests[3].url.includes("paginaX1=2"));
  view.pickers()[1].props.onSelect(players[2]);
  view.render();
  assert.ok(view.requests[3].init.signal.aborted);
  assert.ok(view.requests[4].url.startsWith("/api/jogadores/1/confrontos/3?"));
  assert.ok(view.requests[4].url.includes("paginaCampeonatos=0") && view.requests[4].url.includes("paginaX1=0"));
  view.requests[3].resolve(Response.json(response()));
  await settle();
  assert.equal(view.histories().length, 0);
});

test("history uses full API totals and displays competition, stage and separate penalties without invented dates", () => {
  const { default: History } = load("app/confrontos/match-history.tsx", {
    "next/link": ({ children, ...props }) => React.createElement("a", props, children), "./types": types,
  });
  const data = response().campeonatos;
  data.historico.content = [{
    partidaId: 101, origem: "CAMPEONATO", jogador: players[0], adversario: players[1], jogadorMandante: false,
    equipeJogador: { id: 10, nome: "Azul", logoUrl: null }, equipeAdversario: null,
    golsJogador: 2, golsAdversario: 2, penaltis: { jogador: 4, adversario: 5 },
    competicao: { id: 20, nome: "Vila", organizacao: { id: 3, nome: "Vila" }, edicao: 5 },
    fase: { tipo: "ELIMINATORIA", etapa: { codigo: "SEMIFINAL", nome: "Semifinal" } }, rodada: { numero: 1 },
    idaOuVolta: "VOLTA", numeroPartida: null, dataPartida: null,
  }];
  const html = renderToStaticMarkup(React.createElement(History, { title: "Campeonatos", data, jogador: players[0], adversario: players[1], pending: false, onPage() {} }));
  assert.ok(html.includes("<strong>40</strong> partidas disputadas"));
  assert.ok(html.includes("<dd>90</dd>") && html.includes("<dd>65</dd>"));
  assert.ok(html.includes("Pênaltis: 4 × 5") && html.includes("Semifinal · 1ª rodada · Volta"));
  assert.ok(html.includes("Campeonato Vila · 5ª edição") && html.includes('href="/campeonatos/20"'));
  assert.ok(!html.includes("Invalid Date") && !html.includes("null"));
  assert.ok(html.includes("Página 1 de 4"));
});

test("empty histories show zero summaries and no pagination controls", () => {
  const { default: History } = load("app/confrontos/match-history.tsx", {
    "next/link": ({ children, ...props }) => React.createElement("a", props, children), "./types": types,
  });
  const data = { resumo: { totalPartidas: 0, vitoriasJogador: 0, vitoriasAdversario: 0, empates: 0, golsJogador: 0, golsAdversario: 0 }, historico: { content: [], page: 0, size: 10, totalElements: 0, totalPages: 0 } };
  const html = renderToStaticMarkup(React.createElement(History, { title: "X1", data, jogador: players[0], adversario: players[1], pending: false, onPage() {} }));
  assert.ok(html.includes("Esses jogadores ainda não têm partidas finalizadas em X1."));
  assert.ok(html.includes("<strong>0</strong> partidas disputadas"));
  assert.ok(!html.includes("Página 1 de 0") && !html.includes("Próxima"));
});

test("request errors can be retried without losing the selected pair", async () => {
  const view = page();
  view.render();
  view.requests[0].resolve(Response.json(players));
  await settle();
  view.pickers()[0].props.onSelect(players[0]);
  view.pickers()[1].props.onSelect(players[1]);
  view.render();
  view.requests[1].resolve(Response.json({ detail: "Serviço temporariamente indisponível" }, { status: 503 }));
  await settle();
  const tree = view.render();
  const alert = find(tree, "div").find(element => element.props.role === "alert");
  assert.ok(alert);
  const retryButton = find(alert, "button")[0];
  retryButton.props.onClick();
  view.render();
  assert.equal(view.requests.length, 3);
  assert.equal(view.requests[2].url, view.requests[1].url);
  assert.equal(view.pickers()[0].props.selected.id, 1);
  assert.equal(view.pickers()[1].props.selected.id, 2);
});
