/**
 * Verificação HTTP das rotas públicas e proteção RBAC/auth do painel comercial.
 * Executa contra uma instância local (ex: BASE_URL=http://127.0.0.1:3013).
 */

import assert from "node:assert/strict";

const baseUrl = (process.env.BASE_URL ?? "http://127.0.0.1:3013").replace(/\/+$/, "");

async function checkRoute(path, expectedStatuses, extraCheck) {
  const res = await fetch(`${baseUrl}${path}`, { redirect: "manual" });
  const body = await res.text();
  if (!expectedStatuses.includes(res.status)) {
    throw new Error(`Rota ${path}: esperado [${expectedStatuses.join(",")}], obtido ${res.status}.`);
  }
  if (extraCheck) {
    extraCheck(res, body);
  }
  console.log(`PASS ${res.status} ${path}`);
}

async function main() {
  // 1. Vitrine pública e rotas de catálogo
  await checkRoute("/", [200], (_res, html) => {
    assert.ok(html.includes("VarejoMix"), "Homepage deve renderizar VarejoMix");
    assert.ok(!html.includes("cost_cents"), "Homepage não deve vazar cost_cents");
  });

  await checkRoute("/produtos", [200], (_res, html) => {
    assert.ok(html.includes("Catálogo de Produtos"), "Página /produtos deve renderizar");
    assert.ok(!html.includes("cost_cents"), "/produtos não deve vazar cost_cents");
  });

  await checkRoute("/produtos?destaque=mais-vendidos", [200]);
  await checkRoute("/produtos?destaque=ofertas", [200]);
  await checkRoute("/categoria/categoria-inexistente-xyz", [404]);
  await checkRoute("/produto/produto-inexistente-xyz", [404]);

  // 2. Páginas administrativas protegidas devem redirecionar para /admin/login sem sessão
  for (const adminPage of [
    "/admin",
    "/admin/categorias",
    "/admin/marcas",
    "/admin/produtos",
    "/admin/produtos/novo",
    "/admin/estoque",
  ]) {
    await checkRoute(adminPage, [302, 303, 307], (res) => {
      const location = res.headers.get("location") ?? "";
      assert.ok(
        location.includes("/admin/login"),
        `${adminPage} deve redirecionar para /admin/login (obtido: ${location})`,
      );
    });
  }

  // 3. Endpoints administrativos de API devem retornar 401 sem autenticação
  for (const apiCall of [
    { path: "/api/admin/categories", method: "GET" },
    { path: "/api/admin/categories", method: "POST", body: "{}" },
    { path: "/api/admin/brands", method: "GET" },
    { path: "/api/admin/brands", method: "POST", body: "{}" },
    { path: "/api/admin/products", method: "GET" },
    { path: "/api/admin/products", method: "POST", body: "{}" },
    { path: "/api/admin/products/bulk", method: "POST", body: "{}" },
    { path: "/api/admin/inventory", method: "GET" },
    { path: "/api/admin/inventory/locations", method: "POST", body: "{}" },
    { path: "/api/admin/inventory/entry", method: "POST", body: "{}" },
    { path: "/api/admin/inventory/adjustment", method: "POST", body: "{}" },
    { path: "/api/admin/media/upload", method: "POST" },
  ]) {
    const res = await fetch(`${baseUrl}${apiCall.path}`, {
      method: apiCall.method,
      headers: apiCall.body ? { "Content-Type": "application/json" } : undefined,
      body: apiCall.body,
      redirect: "manual",
    });
    if (res.status !== 401) {
      throw new Error(`${apiCall.method} ${apiCall.path}: esperado 401 sem auth, obtido ${res.status}`);
    }
    console.log(`PASS 401 ${apiCall.method} ${apiCall.path}`);
  }

  console.log("Todos os probes HTTP de vitrine, proteção de rotas e APIs passaram.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
