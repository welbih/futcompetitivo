import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import ts from "typescript";

function load(file, globals) {
  const exports = {};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(file, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, { exports, Response, Headers, URL, AbortSignal, Buffer, ...globals });
  return exports;
}

test("authentication guard rejects anonymous, expired and cross-origin writes", async () => {
  let token;
  const { requireAuthenticated } = load("app/api/auth/authenticated.ts", {
    require: name => name === "next/headers" ? { cookies: async () => ({ get: () => token ? { value: token } : undefined }) } : {
      sessionCookie: "fc-session",
      sessionUser: value => value === "valid" ? { firstName: "User" } : null,
      sameOrigin: request => !request.headers.get("origin") || request.headers.get("origin") === new URL(request.url).origin,
    },
  });
  const request = origin => new Request("https://arena.example/api", { method: "POST", headers: origin ? { Origin: origin } : {} });
  assert.equal((await requireAuthenticated(request())).status, 401);
  token = "expired";
  assert.equal((await requireAuthenticated(request())).status, 401);
  token = "valid";
  assert.equal(await requireAuthenticated(request("https://arena.example")), null);
  assert.equal((await requireAuthenticated(request("https://other.example"))).status, 403);
});

test("upstream helper never sends anonymous writes and forwards authenticated tokens", async () => {
  let token;
  const calls = [];
  const { apiFetch } = load("app/api/auth/session.ts", {
    process: { env: { FUTCOMPETITIVO_API_URL: "http://api.example" } },
    require: () => ({ cookies: async () => ({ get: () => token ? { value: token } : undefined }) }),
    fetch: async (url, init) => { calls.push({ url, init }); return Response.json({ ok: true }); },
  });
  for (const method of ["POST", "PUT", "PATCH", "DELETE"]) assert.equal((await apiFetch("/campeonatos", { method })).status, 401);
  assert.equal(calls.length, 0);
  assert.equal((await apiFetch("/campeonatos")).status, 200);
  const fixture = exp => `fixture.${Buffer.from(JSON.stringify({ nome: "Test User", exp })).toString("base64url")}.fixture`;
  token = fixture(1);
  assert.equal((await apiFetch("/campeonatos", { method: "POST" })).status, 401);
  token = fixture(Math.floor(Date.now() / 1000) + 3600);
  assert.equal((await apiFetch("/campeonatos", { method: "POST" })).status, 200);
  assert.equal(calls.at(-1).init.headers.get("Authorization"), `Bearer ${token}`);
});

function routes(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap(entry => entry.isDirectory() ? routes(path.join(directory, entry.name)) : entry.name === "route.ts" ? [path.join(directory, entry.name)] : []);
}

test("backend security failures remain 401/403 even with empty or non-JSON bodies", async () => {
  let upstreamResponse;
  const session = load("app/api/auth/session.ts", {
    process: { env: {} },
    require: () => ({ cookies: async () => ({ get: () => undefined }) }),
    fetch: async () => upstreamResponse,
  });
  const { championshipRequest } = load("app/api/campeonatos/upstream.ts", { require: () => session });
  for (const status of [401, 403]) {
    for (const body of [null, "Forbidden", "<html>Unauthorized</html>"]) {
      upstreamResponse = new Response(body, { status, headers: { "WWW-Authenticate": "Bearer" } });
      const result = await championshipRequest("1");
      assert.equal(result.status, status);
      assert.ok((await result.json()).detail.length > 0);
    }
    const response = await session.securityResponse(new Response(null, { status, headers: { "WWW-Authenticate": "Bearer" } }));
    assert.equal(response.headers.get("WWW-Authenticate"), "Bearer");
    assert.equal(response.headers.get("Cache-Control"), "no-store");
  }
  const detailed = await session.securityResponse(Response.json({ detail: "Permissão necessária", code: "denied" }, { status: 403 }));
  assert.deepEqual(await detailed.json(), { detail: "Permissão necessária", code: "denied" });
  for (const response of [Response.json({ id: 1 }, { status: 201 }), new Response(null, { status: 204 }), Response.json({ detail: "Invalid" }, { status: 400 })]) {
    assert.equal(await session.securityResponse(response), response);
  }
});

test("championship form options preserve backend authorization failures", async () => {
  for (const status of [401, 403]) {
    let calls = 0;
    const { GET } = load("app/api/campeonatos/route.ts", {
      require: name => name.endsWith("session") ? { apiFetch: async () => ++calls === 2 ? Response.json({ detail: "Acesso negado" }, { status }) : Response.json([]) } : {},
    });
    const result = await GET();
    assert.equal(result.status, status);
    assert.equal((await result.json()).detail, "Acesso negado");
  }
});

test("login and logout handle empty security responses without reporting connection failures", async () => {
  let upstreamResponse;
  const writes = [];
  const store = { get: () => ({ value: "existing-session" }), set: (...args) => writes.push(args) };
  const globals = {
    process: { env: { FUTCOMPETITIVO_CLIENT_ID: "client", FUTCOMPETITIVO_CLIENT_SECRET: "secret" } },
    URLSearchParams,
    require: () => ({ cookies: async () => store }),
    fetch: async () => upstreamResponse,
  };
  const session = load("app/api/auth/session.ts", globals);
  const route = load("app/api/auth/route.ts", { ...globals, require: name => name === "next/headers" ? { cookies: async () => store } : session });
  for (const status of [401, 403]) {
    upstreamResponse = new Response(null, { status });
    const result = await route.POST(new Request("http://localhost/api/auth", { method: "POST", body: JSON.stringify({ username: "user", password: "password" }) }));
    assert.equal(result.status, status);
    assert.ok((await result.json()).detail);
  }
  upstreamResponse = Response.json({ error: "invalid_grant" }, { status: 400 });
  const invalid = await route.POST(new Request("http://localhost/api/auth", { method: "POST", body: JSON.stringify({ username: "user", password: "wrong" }) }));
  assert.equal(invalid.status, 401);
  assert.equal((await invalid.json()).detail, "Usuário ou senha inválidos.");
  upstreamResponse = new Response(null, { status: 403 });
  assert.equal((await route.DELETE(new Request("http://localhost/api/auth", { method: "DELETE" }))).status, 403);
  assert.equal(writes.length, 0);
  upstreamResponse = new Response(null, { status: 401 });
  assert.equal((await route.DELETE(new Request("http://localhost/api/auth", { method: "DELETE" }))).status, 204);
  assert.equal(writes.length, 1);
});

test("every business write route returns 401 before body parsing, params or upstream calls", async () => {
  let checked = 0;
  for (const file of routes("app/api")) {
    if (file.replaceAll("\\", "/").startsWith("app/api/auth/")) continue;
    const methods = [...fs.readFileSync(file, "utf8").matchAll(/export async function (POST|PUT|PATCH|DELETE)\(/g)].map(match => match[1]);
    if (!methods.length) continue;
    const route = load(file, { require: name => name.endsWith("auth/authenticated") ? { requireAuthenticated: async () => Response.json({ detail: "Login required" }, { status: 401 }) } : new Proxy({}, { get: (_object, key) => () => { throw new Error(`Unexpected call to ${String(key)} in ${file}`); } }) });
    for (const method of methods) {
      const response = await route[method](new Request("http://localhost/api", { method, body: "invalid-json" }), { params: { then() { throw new Error("Params must not be read before authentication"); } } });
      assert.equal(response.status, 401, `${method} ${file}`);
      checked++;
    }
  }
  assert.ok(checked >= 25, `Expected all business mutations to be covered, got ${checked}`);
});
