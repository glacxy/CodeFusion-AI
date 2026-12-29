/**
 * Handles HTTP communication with a Piston execution API.
 *
 * PISTON_API_URL is the API v2 root (for example
 * https://emkc.org/api/v2/piston or http://localhost:2000/api/v2).
 */

const axios = require("axios");

const IS_PRODUCTION = process.env.NODE_ENV === "production";
const PISTON_API_KEY = process.env.PISTON_API_KEY;
const PISTON_TIMEOUT = Number.parseInt(process.env.PISTON_TIMEOUT || "30000", 10);
const DEFAULT_PUBLIC_API_URL = "https://emkc.org/api/v2/piston";
const requestedMode = (process.env.PISTON_MODE || "docker").toLowerCase();
const LOCAL_DOCKER_URL = (process.env.PISTON_URL || "http://localhost:2000")
  .replace(/\/+$/, "")
  .replace(/\/api\/v2$/, "");
const configuredApiUrl = process.env.PISTON_API_URL?.trim().replace(/\/+$/, "");
const legacyPublicUrl = process.env.PISTON_PUBLIC_URL?.trim().replace(/\/+$/, "");
const pointsToLoopback = (url) =>
  /^https?:\/\/(?:localhost|127(?:\.\d{1,3}){3}|0\.0\.0\.0|\[::1\])(?::\d+)?(?:\/|$)/i.test(url);
const CONFIG_ERROR =
  IS_PRODUCTION && !configuredApiUrl
    ? "PISTON_API_URL must be set to a remotely reachable Piston API in production."
    : IS_PRODUCTION && pointsToLoopback(configuredApiUrl)
      ? "PISTON_API_URL must point to a remotely reachable Piston service in production."
      : null;
const PISTON_MODE = IS_PRODUCTION
  ? configuredApiUrl
    ? CONFIG_ERROR
      ? "unconfigured"
      : "external"
    : "unconfigured"
  : requestedMode;

const toApiV2Root = (baseUrl) => {
  if (/\/api\/v2(?:\/piston)?$/i.test(baseUrl)) return baseUrl;
  return `${baseUrl}/api/v2`;
};

const BASE_URL =
  (CONFIG_ERROR ? null : configuredApiUrl) ||
  (IS_PRODUCTION
    ? ""
    : PISTON_MODE === "docker"
      ? toApiV2Root(LOCAL_DOCKER_URL)
      : legacyPublicUrl
        ? /\/api\/v2(?:\/piston)?$/i.test(legacyPublicUrl)
          ? legacyPublicUrl
          : `${legacyPublicUrl}/api/v2/piston`
        : DEFAULT_PUBLIC_API_URL);

const TIMEOUT_MS =
  Number.isFinite(PISTON_TIMEOUT) && PISTON_TIMEOUT > 0
    ? PISTON_TIMEOUT
    : 30000;
const RUNTIMES_ENDPOINT = `${BASE_URL}/runtimes`;
const EXECUTE_ENDPOINT = `${BASE_URL}/execute`;

let runtimesCache = null;
let runtimesCachedAt = 0;
const CACHE_TTL_MS = 10 * 60 * 1000;

const getRequestConfig = () => ({
  timeout: TIMEOUT_MS,
  headers: {
    "Content-Type": "application/json",
    ...(PISTON_API_KEY ? { Authorization: PISTON_API_KEY } : {}),
  },
});

const ensurePistonConfigured = () => {
  if (CONFIG_ERROR) {
    const error = new Error(CONFIG_ERROR);
    error.code = "PISTON_CONFIG_ERROR";
    throw error;
  }
};

async function fetchRuntimes() {
  ensurePistonConfigured();
  const now = Date.now();

  if (runtimesCache && now - runtimesCachedAt < CACHE_TTL_MS) {
    return runtimesCache;
  }

  console.log(`[piston] fetching runtimes from ${RUNTIMES_ENDPOINT}`);
  const response = await axios.get(RUNTIMES_ENDPOINT, getRequestConfig());

  if (!Array.isArray(response.data)) {
    throw new Error("Piston returned an invalid runtimes response");
  }

  runtimesCache = response.data;
  runtimesCachedAt = now;
  console.log(`[piston] cached ${runtimesCache.length} runtimes`);
  return runtimesCache;
}

async function resolveVersion(pistonLanguage, defaultVersion) {
  const runtimes = await fetchRuntimes();
  const matches = runtimes.filter(
    (runtime) =>
      runtime.language?.toLowerCase() === pistonLanguage.toLowerCase() ||
      runtime.aliases?.some(
        (alias) => alias.toLowerCase() === pistonLanguage.toLowerCase()
      )
  );

  if (matches.length === 0) {
    const error = new Error(`Piston does not provide the ${pistonLanguage} runtime`);
    error.code = "PISTON_RUNTIME_NOT_FOUND";
    throw error;
  }

  const version = matches[matches.length - 1].version || defaultVersion;
  console.log(`[piston] resolved "${pistonLanguage}" → version "${version}"`);
  return version;
}

async function getRuntimes() {
  return fetchRuntimes();
}

async function executeCode({
  pistonLanguage,
  fileExtension,
  defaultVersion,
  code,
  stdin,
}) {
  ensurePistonConfigured();
  const version = await resolveVersion(pistonLanguage, defaultVersion);
  const payload = {
    language: pistonLanguage,
    version,
    files: [{ name: `main.${fileExtension}`, content: code }],
    stdin: stdin || "",
    args: [],
    compile_timeout: 10000,
    run_timeout: 3000,
    compile_memory_limit: -1,
    run_memory_limit: -1,
  };

  console.log(`[piston] POST ${EXECUTE_ENDPOINT} — lang="${pistonLanguage}" ver="${version}"`);
  const startTime = Date.now();
  const response = await axios.post(EXECUTE_ENDPOINT, payload, getRequestConfig());
  const elapsed = Date.now() - startTime;
  const data = response.data || {};
  const run = data.run || {};
  const compile = data.compile || {};
  const compileFailed = Boolean(
    compile &&
      ((compile.code !== undefined && compile.code !== 0) ||
        (compile.status !== undefined && compile.status !== null))
  );
  const compileOutput =
    compile.output || compile.stderr || (compileFailed ? compile.message : "") || "";
  const runStatus = run.status;
  const runError =
    run.stderr ||
    (runStatus === "TO"
      ? "Execution exceeded the runtime time limit."
      : runStatus === "OL"
        ? "Execution output exceeded the allowed limit."
        : run.message || "");

  return {
    stdout: run.stdout || "",
    stderr: runError,
    compileOutput,
    exitCode: compileFailed ? compile.code : run.code ?? 0,
    runtime: elapsed,
    memory: run.memory ? Math.round(run.memory / (1024 * 1024) * 100) / 100 : 0,
    version,
    runStatus,
    compileFailed,
  };
}

function invalidateRuntimeCache() {
  runtimesCache = null;
  runtimesCachedAt = 0;
  console.log("[piston] runtime cache invalidated");
}

module.exports = {
  getRuntimes,
  executeCode,
  invalidateRuntimeCache,
  PISTON_MODE,
  BASE_URL,
  TIMEOUT_MS,
  CONFIG_ERROR,
};
