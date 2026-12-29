/**
 * executeController.js
 *
 * Handles POST /api/execute and GET /api/execute/runtimes.
 *
 * Responsibilities:
 *   - Validate incoming request fields
 *   - Map frontend language key → Piston config via languageMap
 *   - Call pistonService and normalise the response
 *   - Return structured JSON for both success and all error cases
 *   - Never leak internal stack traces to the client
 */

const pistonService = require("../services/pistonService");
const { getLanguageConfig, getSupportedLanguages } = require("../utils/languageMap");

// ─── Helpers ─────────────────────────────────────────────────────────────────

/**
 * Classifies an execution result into a human-readable status string.
 * @param {object} result  Result object from pistonService.executeCode
 * @returns {string}
 */
function resolveStatus(result) {
  if (result.compileFailed) return "Compilation Error";
  if (result.runStatus === "TO") return "Time Limit Exceeded";
  if (result.runStatus === "OL") return "Output Limit Exceeded";
  if (result.runStatus) return "Runtime Error";
  if (result.exitCode !== 0) return "Runtime Error";
  if (result.stderr && !result.stdout) return "Runtime Error";
  return "Accepted";
}

function handlePistonError(err, res, operation) {
  console.error(`[executeController] ${operation} failed:`, err.message);

  if (err.code === "PISTON_RUNTIME_NOT_FOUND") {
    return res.status(422).json({
      success: false,
      error: "Language unavailable",
      detail: "The selected language is not installed on the execution service.",
    });
  }

  if (err.code === "PISTON_CONFIG_ERROR") {
    return res.status(503).json({
      success: false,
      error: "Execution service is not configured",
      detail: "Set PISTON_API_URL to the remote Piston API v2 root in the backend environment.",
    });
  }

  if (err.response?.status === 401 || err.response?.status === 403) {
    return res.status(503).json({
      success: false,
      error: "Execution service authorization required",
      detail: "Configure a valid Piston API key or a reachable self-hosted Piston service.",
    });
  }

  if (err.response?.status === 429) {
    return res.status(429).json({
      success: false,
      error: "Execution rate limit reached",
      detail: "The execution service is busy. Please wait a moment and retry.",
    });
  }

  if (
    ["ECONNREFUSED", "ENOTFOUND", "EAI_AGAIN", "ECONNRESET", "ERR_NETWORK"].includes(
      err.code
    )
  ) {
    return res.status(503).json({
      success: false,
      error: "Execution service unavailable",
      detail: "The code execution service could not be reached. Please try again later.",
    });
  }

  if (
    err.code === "ECONNABORTED" ||
    err.code === "ETIMEDOUT" ||
    err.message?.toLowerCase().includes("timeout")
  ) {
    return res.status(504).json({
      success: false,
      error: "Execution timed out",
      detail: "The code execution service did not respond in time. Please try again.",
    });
  }

  if (err.response) {
    const statusCode = err.response.status >= 500 ? 502 : 400;
    return res.status(statusCode).json({
      success: false,
      error: "Execution service rejected the request",
      detail: typeof err.response.data?.message === "string"
        ? err.response.data.message
        : "The execution service could not process this request.",
    });
  }

  return res.status(502).json({
    success: false,
    error: "Execution failed",
    detail: "The code execution service returned an unexpected response.",
  });
}

// ─── Controllers ─────────────────────────────────────────────────────────────

/**
 * GET /api/execute/runtimes
 * Returns the raw list of runtimes installed in Piston.
 */
const getRuntimes = async (req, res) => {
  try {
    const runtimes = await pistonService.getRuntimes();
    return res.json({
      success: true,
      mode: pistonService.PISTON_MODE,
      count: runtimes.length,
      runtimes,
    });
  } catch (err) {
    return handlePistonError(err, res, "getRuntimes");
  }
};

/**
 * POST /api/execute
 *
 * Request body:
 *   { language: string, code: string, stdin?: string }
 *
 * Response (success):
 *   { success, language, version, stdout, stderr, compileOutput,
 *     exitCode, runtime, memory, status }
 *
 * Response (error):
 *   { success: false, error: string, detail?: string }
 */
const executeCode = async (req, res) => {
  const { language, code, stdin } = req.body || {};

  // ── Validation ────────────────────────────────────────────────────────────

  if (!language || typeof language !== "string") {
    return res.status(400).json({
      success: false,
      error: "Validation failed",
      detail: "`language` is required and must be a string",
    });
  }

  if (!code || typeof code !== "string") {
    return res.status(400).json({
      success: false,
      error: "Validation failed",
      detail: "`code` is required and must be a string",
    });
  }

  if (code.trim().length === 0) {
    return res.status(400).json({
      success: false,
      error: "Validation failed",
      detail: "`code` must not be empty",
    });
  }

  if (stdin !== undefined && typeof stdin !== "string") {
    return res.status(400).json({
      success: false,
      error: "Validation failed",
      detail: "`stdin` must be a string if provided",
    });
  }

  // ── Language mapping ──────────────────────────────────────────────────────

  const langConfig = getLanguageConfig(language);

  if (!langConfig) {
    return res.status(400).json({
      success: false,
      error: `Unsupported language: "${language}"`,
      detail: `Supported languages: ${getSupportedLanguages().join(", ")}`,
    });
  }

  // ── Execute ───────────────────────────────────────────────────────────────

  console.log(`[executeController] execute request — language="${language}" codeLen=${code.length}`);

  try {
    const result = await pistonService.executeCode({
      pistonLanguage: langConfig.pistonLanguage,
      fileExtension: langConfig.fileExtension,
      defaultVersion: langConfig.defaultVersion,
      code,
      stdin: stdin || "",
    });

    const status = resolveStatus(result);

    console.log(
      `[executeController] execute done — status="${status}" exitCode=${result.exitCode} runtime=${result.runtime}ms`
    );

    return res.json({
      success: true,
      language,
      displayName: langConfig.displayName,
      version: result.version,
      stdout: result.stdout,
      stderr: result.stderr,
      compileOutput: result.compileOutput,
      exitCode: result.exitCode,
      runtime: result.runtime,
      memory: result.memory,
      status,
    });
  } catch (err) {
    return handlePistonError(err, res, "execute");
  }
};

module.exports = { executeCode, getRuntimes };
