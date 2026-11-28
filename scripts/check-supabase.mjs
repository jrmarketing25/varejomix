import fs from "node:fs";
import path from "node:path";
import dns from "node:dns/promises";

const ROOT_DIR = process.cwd();
const ENV_LOCAL_PATH = path.join(ROOT_DIR, ".env.local");
const REQUEST_TIMEOUT_MS = 8000;

function loadEnvLocalFile() {
  if (!fs.existsSync(ENV_LOCAL_PATH)) {
    return false;
  }

  const content = fs.readFileSync(ENV_LOCAL_PATH, "utf8");
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;

    const eqIdx = line.indexOf("=");
    if (eqIdx <= 0) continue;

    const key = line.slice(0, eqIdx).trim();
    let value = line.slice(eqIdx + 1).trim();

    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }

    if (!(key in process.env)) {
      process.env[key] = value;
    }
  }

  return true;
}

function validateGatewayUrl(rawUrl) {
  if (/^postgres(ql)?:\/\//i.test(rawUrl)) {
    return {
      ok: false,
      reason: "URL usa esquema postgres://; configure a URL HTTPS do API Gateway.",
    };
  }

  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { ok: false, reason: "Formato de URL inválido." };
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return { ok: false, reason: `Protocolo não suportado (${parsed.protocol}).` };
  }

  if (/\/(project|studio)(\/|$)/i.test(parsed.pathname)) {
    return {
      ok: false,
      reason: "A URL informada aponta para o Supabase Studio (/project/ ou /studio), não para o API Gateway.",
    };
  }

  if (parsed.port === "5432" || parsed.hostname.toLowerCase() === "postgres") {
    return {
      ok: false,
      reason: "Endereço interno do PostgreSQL (postgres:5432) não deve ser usado como endpoint HTTP.",
    };
  }

  return {
    ok: true,
    normalizedUrl: rawUrl.replace(/\/+$/, ""),
    parsed,
  };
}

async function probeEndpoint(baseUrl, endpointPath, publicKey) {
  const target = `${baseUrl}${endpointPath}`;
  try {
    const response = await fetch(target, {
      method: "GET",
      headers: {
        apikey: publicKey,
        Accept: "application/json",
      },
      redirect: "manual",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    const contentType = response.headers.get("content-type") ?? "desconhecido";
    const status = response.status;

    if (contentType.toLowerCase().includes("text/html")) {
      return {
        statusText: `ATENCAO (HTTP ${status}, text/html — possível URL do Studio ou proxy HTML)`,
      };
    }

    if (status >= 200 && status < 300) {
      return { statusText: `DISPONIVEL (HTTP ${status}, ${contentType})` };
    }

    if (status === 401 || status === 403) {
      return {
        statusText: `ALCANCAVEL / PROTEGIDO (HTTP ${status} — serviço respondeu e exigiu credencial/escopo)`,
      };
    }

    if (status >= 300 && status < 400) {
      return {
        statusText: `ATENCAO (HTTP ${status} redirecionamento — confirmar rota do API Gateway)`,
      };
    }

    return { statusText: `INDISPONIVEL (HTTP ${status}, ${contentType})` };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { statusText: `INDISPONIVEL (${message})` };
  }
}

async function main() {
  const hasEnvLocal = loadEnvLocalFile();

  const rawUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ?? "";
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ?? "";
  const publishableKey =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() ?? "";
  const publicKey = anonKey || publishableKey;
  const hasServiceRole = Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY?.trim());

  console.log("=== Diagnóstico Somente Leitura — Supabase Self-Hosted (VarejoMix V2) ===");
  console.log(`.env.local encontrado: ${hasEnvLocal ? "SIM" : "NAO"}`);
  console.log(
    `NEXT_PUBLIC_SUPABASE_URL: ${rawUrl ? "PREENCHIDA (valor ocultado)" : "PENDENTE"}`,
  );
  console.log(
    `Chave pública (NEXT_PUBLIC_SUPABASE_ANON_KEY / PUBLISHABLE_KEY): ${publicKey ? "PREENCHIDA (valor ocultado)" : "PENDENTE"}`,
  );
  console.log(
    `SUPABASE_SERVICE_ROLE_KEY (server-only, opcional agora): ${hasServiceRole ? "PREENCHIDA (valor ocultado)" : "AUSENTE"}`,
  );

  if (!rawUrl || !publicKey) {
    console.log("\nStatus dos testes remotos: PENDENTE (variáveis públicas ainda não informadas)");
    console.log("- DNS: PENDENTE");
    console.log("- TLS / Gateway: PENDENTE");
    console.log("- Auth (/auth/v1/health): PENDENTE");
    console.log("- REST (/rest/v1/): PENDENTE");
    console.log("- Storage (/storage/v1/status): PENDENTE");
    console.log("\nVariáveis necessárias em .env.local para executar o diagnóstico:");
    console.log("- NEXT_PUBLIC_SUPABASE_URL");
    console.log("- NEXT_PUBLIC_SUPABASE_ANON_KEY (ou NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)");
    process.exit(0);
  }

  const urlCheck = validateGatewayUrl(rawUrl);
  if (!urlCheck.ok) {
    console.error(`\nConfiguração inválida de NEXT_PUBLIC_SUPABASE_URL: ${urlCheck.reason}`);
    process.exit(1);
  }

  console.log(`\nHost de API configurado: ${urlCheck.parsed.hostname} (${urlCheck.parsed.protocol})`);

  try {
    const resolved = await dns.lookup(urlCheck.parsed.hostname);
    console.log(`- DNS: OK (resolvido em família IPv${resolved.family})`);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`- DNS: FALHOU (${message})`);
    process.exit(1);
  }

  const [authRes, restRes, storageRes] = await Promise.all([
    probeEndpoint(urlCheck.normalizedUrl, "/auth/v1/health", publicKey),
    probeEndpoint(urlCheck.normalizedUrl, "/rest/v1/", publicKey),
    probeEndpoint(urlCheck.normalizedUrl, "/storage/v1/status", publicKey),
  ]);

  console.log(`- Auth (/auth/v1/health): ${authRes.statusText}`);
  console.log(`- REST (/rest/v1/): ${restRes.statusText}`);
  console.log(`- Storage (/storage/v1/status): ${storageRes.statusText}`);
}

main().catch((error) => {
  console.error("Erro inesperado no diagnóstico:", error instanceof Error ? error.message : error);
  process.exit(1);
});
