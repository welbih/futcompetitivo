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

function page() {
  const states = [], effects = [], requests = [];
  let cursor = 0, effectCursor = 0;
  const hooks = {
    useState(initial) {
      const index = cursor++;
      if (!(index in states)) states[index] = initial;
      return [states[index], value => { states[index] = typeof value === "function" ? value(states[index]) : value; }];
    },
    useEffect(run, dependencies) {
      const index = effectCursor++;
      const previous = effects[index];
      if (previous && dependencies.every((value, i) => value === previous.dependencies[i])) return;
      previous?.cleanup?.();
      effects[index] = { dependencies, cleanup: run() };
    },
  };
  const exports = {};
  const source = ts.transpileModule(fs.readFileSync("app/jogadores/[id]/player-statistics.tsx", "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  }).outputText;
  vm.runInNewContext(source, {
    exports, AbortController, Error,
    fetch: (url, init) => new Promise((resolve, reject) => requests.push({ url, init, resolve, reject })),
    require: name => name === "react" ? { ...React, ...hooks }
      : name === "next/link" ? ({ children, ...props }) => React.createElement("a", props, children)
      : name.endsWith("player-jersey") ? () => React.createElement("div", null, "Camisa")
      : name.endsWith(".css") ? new Proxy({}, { get: (_target, key) => String(key) })
      : require(name),
  });
  return {
    requests,
    render(id = "1") {
      cursor = effectCursor = 0;
      return exports.default({ id });
    },
    html(id = "1") { return renderToStaticMarkup(this.render(id)); },
  };
}

function statistics(origem, partidasDisputadas) {
  return {
    jogador: { id: 1, nome: "Jogador de teste", apelido: "Teste" }, origem,
    resumo: { partidasDisputadas, vitorias: 1, empates: 0, derrotas: 0, golsMarcados: 2, golsSofridos: 0, saldoGols: 2 },
    maioresGoleadasAplicadasPorGols: [], maioresGoleadasAplicadasPorSaldo: [],
    maioresGoleadasSofridasPorGols: [], maioresGoleadasSofridasPorSaldo: [], maioresFregueses: [], maioresCarrascos: [],
  };
}

test("statistics load both origins concurrently and display separate totals without tabs or Geral", async () => {
  const view = page();
  const initial = view.html();
  assert.deepEqual(view.requests.map(request => request.url), [
    "/api/jogadores/1/estatisticas?origem=CAMPEONATO", "/api/jogadores/1/estatisticas?origem=X1",
  ]);
  assert.ok(initial.includes('id="title-CAMPEONATO">Campeonatos</h2>'));
  assert.ok(initial.includes('id="title-X1">X1</h2>'));
  assert.ok(!initial.includes("aria-pressed") && !initial.includes("Geral"));
  view.requests[1].resolve(Response.json(statistics("X1", 3)));
  await settle();
  const partial = view.html();
  assert.ok(partial.includes("Carregando estatísticas de Campeonatos"));
  assert.ok(!partial.includes("Carregando estatísticas de X1"));
  view.requests[0].resolve(Response.json(statistics("CAMPEONATO", 7)));
  await settle();
  const completed = view.html();
  const split = completed.indexOf('id="title-X1"');
  assert.ok(completed.slice(0, split).includes("<dt>Partidas</dt><dd>7</dd>"));
  assert.ok(completed.slice(split).includes("<dt>Partidas</dt><dd>3</dd>"));
  const ids = [...completed.matchAll(/\sid="([^"]+)"/g)].map(match => match[1]);
  assert.equal(new Set(ids).size, ids.length);
});

test("failure and retry in one origin preserve the other origin's data", async () => {
  const view = page();
  view.render();
  view.requests[0].resolve(Response.json(statistics("CAMPEONATO", 7)));
  view.requests[1].reject(new Error("Falha ao carregar X1"));
  await settle();
  assert.ok(view.html().includes("Falha ao carregar X1"));
  const tree = view.render();
  const origins = tree.props.children[2].props.children;
  origins[1].props.statistics.retry();
  const retrying = view.html();
  assert.ok(retrying.includes("<dt>Partidas</dt><dd>7</dd>"));
  assert.ok(retrying.includes("Carregando estatísticas de X1"));
  assert.equal(view.requests.length, 3);
  assert.equal(view.requests[2].url, "/api/jogadores/1/estatisticas?origem=X1");
  view.requests[2].resolve(Response.json(statistics("X1", 0)));
  await settle();
  assert.ok(view.html().includes("ainda não tem partidas finalizadas no X1"));
});

test("changing player aborts both requests and ignores late responses", async () => {
  const view = page();
  view.render("1");
  view.render("2");
  assert.ok(view.requests[0].init.signal.aborted && view.requests[1].init.signal.aborted);
  for (const [index, origin] of ["CAMPEONATO", "X1"].entries()) view.requests[index].resolve(Response.json(statistics(origin, 99)));
  await settle();
  const html = view.html("2");
  assert.ok(!html.includes("<dd>99</dd>"));
  assert.ok(html.includes("Carregando estatísticas de Campeonatos") && html.includes("Carregando estatísticas de X1"));
});

test("rival leaders from the API preserve ties, counts and separate origin eligibility", async () => {
  const view = page();
  view.render();
  const rival = (id, apelido, vitorias, derrotas) => ({
    adversario: { id, nome: apelido, apelido }, totalConfrontos: vitorias + derrotas + 2, vitorias, derrotas, empates: 2,
  });
  const championship = statistics("CAMPEONATO", 30);
  championship.maioresFregueses = [rival(2, "Adversário A", 4, 1), rival(3, "Adversário B", 4, 2)];
  championship.maioresCarrascos = [rival(4, "Adversário C", 5, 6)];
  const x1 = statistics("X1", 10);
  x1.maioresCarrascos = [rival(2, "Adversário A", 1, 4)];
  view.requests[0].resolve(Response.json(championship));
  view.requests[1].resolve(Response.json(x1));
  await settle();
  const html = view.html();
  const split = html.indexOf('id="title-X1"');
  const championshipsHtml = html.slice(0, split), x1Html = html.slice(split);
  assert.ok(championshipsHtml.includes('href="/jogadores/2">Adversário A</a>'));
  assert.ok(championshipsHtml.includes('href="/jogadores/3">Adversário B</a>'));
  assert.ok(championshipsHtml.includes('href="/jogadores/4">Adversário C</a>'));
  assert.ok(championshipsHtml.includes("<dt>Vitórias</dt><dd>5</dd>") && championshipsHtml.includes("<dt>Derrotas</dt><dd>6</dd>"));
  assert.ok(x1Html.includes('href="/jogadores/2">Adversário A</a>'));
  assert.ok(x1Html.includes("<dt>Vitórias</dt><dd>1</dd>") && x1Html.includes("<dt>Derrotas</dt><dd>4</dd>"));
  assert.ok(!x1Html.includes("Adversário B") && !x1Html.includes("Adversário C"));
  assert.ok(x1Html.includes("Este jogador não tem freguês nesta modalidade."));
  assert.ok(!x1Html.includes("Este jogador não tem carrasco nesta modalidade."));
  assert.ok(x1Html.includes("<h3>Maior carrasco</h3>"));
});

test("empty rival lists explain the player has no fregues or carrasco in each origin", async () => {
  const view = page();
  view.render();
  for (const [index, origin] of ["CAMPEONATO", "X1"].entries()) {
    const data = statistics(origin, 6);
    data.resumo.vitorias = 3;
    data.resumo.derrotas = 3;
    view.requests[index].resolve(Response.json(data));
  }
  await settle();
  const html = view.html();
  assert.equal(html.split("Este jogador não tem freguês nesta modalidade.").length - 1, 2);
  assert.equal(html.split("Este jogador não tem carrasco nesta modalidade.").length - 1, 2);
  assert.ok(html.includes("<h3>Maior goleada aplicada</h3>"));
});
