const test = require("node:test");
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");

process.env.NODE_ENV = "test";
process.env.PISTON_MODE = "public";
process.env.PISTON_API_URL = "https://piston.test/api/v2/piston";
process.env.PISTON_API_KEY = "test-piston-key";

const axios = require("axios");
const pistonService = require("../services/pistonService");

test("Piston service requests runtimes and execution with configured endpoint, key, and stdin", async (t) => {
  const requests = [];
  t.mock.method(axios, "get", async (url, config) => {
    requests.push({ method: "get", url, config });
    return {
      data: [
        { language: "javascript", version: "18.15.0", aliases: ["js"] },
        { language: "python", version: "3.10.0", aliases: ["py"] },
        { language: "c++", version: "10.2.0", aliases: ["cpp"] },
      ],
    };
  });
  t.mock.method(axios, "post", async (url, payload, config) => {
    requests.push({ method: "post", url, payload, config });
    return {
      data: {
        compile: { code: 0, output: "" },
        run: { code: 0, stdout: "input received\n", stderr: "", memory: 1024 },
      },
    };
  });
  pistonService.invalidateRuntimeCache();

  const result = await pistonService.executeCode({
    pistonLanguage: "javascript",
    fileExtension: "js",
    defaultVersion: "18.15.0",
    code: 'process.stdout.write(require("fs").readFileSync(0, "utf8"));',
    stdin: "hello",
  });

  assert.equal(pistonService.BASE_URL, "https://piston.test/api/v2/piston");
  assert.equal(requests[0].url, "https://piston.test/api/v2/piston/runtimes");
  assert.equal(requests[1].url, "https://piston.test/api/v2/piston/execute");
  assert.equal(requests[0].config.headers.Authorization, "test-piston-key");
  assert.equal(requests[1].config.headers.Authorization, "test-piston-key");
  assert.equal(requests[1].payload.stdin, "hello");
  assert.equal(requests[1].payload.version, "18.15.0");
  assert.equal(result.stdout, "input received\n");
  assert.equal(result.exitCode, 0);
});

test("Piston service distinguishes compile and runtime timeout results", async (t) => {
  let executeResult = {
    compile: { code: 1, output: "syntax error" },
  };
  t.mock.method(axios, "get", async () => ({
    data: [{ language: "c++", version: "10.2.0", aliases: ["cpp"] }],
  }));
  t.mock.method(axios, "post", async () => ({ data: executeResult }));
  pistonService.invalidateRuntimeCache();

  const compileFailure = await pistonService.executeCode({
    pistonLanguage: "c++",
    fileExtension: "cpp",
    defaultVersion: "10.2.0",
    code: "int main( {",
    stdin: "",
  });
  assert.equal(compileFailure.compileFailed, true);
  assert.equal(compileFailure.compileOutput, "syntax error");
  assert.equal(compileFailure.exitCode, 1);

  executeResult = { run: { code: null, status: "TO", message: "time limit exceeded" } };
  const timeout = await pistonService.executeCode({
    pistonLanguage: "c++",
    fileExtension: "cpp",
    defaultVersion: "10.2.0",
    code: "while(true) {}",
    stdin: "",
  });
  assert.equal(timeout.runStatus, "TO");
  assert.match(timeout.stderr, /runtime time limit/i);
});

test("production requires an explicit remote Piston API URL instead of falling back to localhost", () => {
  const env = { ...process.env };
  env.NODE_ENV = "production";
  env.PISTON_MODE = "docker";
  env.PISTON_URL = "http://localhost:2000";
  delete env.PISTON_API_URL;
  delete env.PISTON_PUBLIC_URL;
  const result = spawnSync(
    process.execPath,
    [
      "-e",
      'const service=require("./services/pistonService"); service.getRuntimes().catch(error=>{console.log(JSON.stringify({code:error.code,base:service.BASE_URL,mode:service.PISTON_MODE}));});',
    ],
    { cwd: __dirname + "/..", env, encoding: "utf8" }
  );

  assert.equal(result.status, 0, result.stderr);
  const config = JSON.parse(result.stdout.trim());
  assert.equal(config.code, "PISTON_CONFIG_ERROR");
  assert.equal(config.base, "");
  assert.equal(config.mode, "unconfigured");
});

test("production rejects a loopback Piston API URL", async () => {
  const env = { ...process.env };
  env.NODE_ENV = "production";
  env.PISTON_MODE = "docker";
  env.PISTON_API_URL = "http://localhost:2000/api/v2";
  const result = spawnSync(
    process.execPath,
    [
      "-e",
      'const service=require("./services/pistonService"); service.getRuntimes().catch(error=>{console.log(JSON.stringify({code:error.code,base:service.BASE_URL}));});',
    ],
    { cwd: __dirname + "/..", env, encoding: "utf8" }
  );

  assert.equal(result.status, 0, result.stderr);
  const config = JSON.parse(result.stdout.trim());
  assert.equal(config.code, "PISTON_CONFIG_ERROR");
  assert.equal(config.base, "");
});

test("production uses an explicitly configured remote Piston API v2 root", () => {
  const env = { ...process.env };
  env.NODE_ENV = "production";
  env.PISTON_MODE = "docker";
  env.PISTON_API_URL = "https://piston.example.test/api/v2";
  const result = spawnSync(
    process.execPath,
    [
      "-e",
      'const service=require("./services/pistonService"); console.log(JSON.stringify({base:service.BASE_URL,mode:service.PISTON_MODE,error:service.CONFIG_ERROR}));',
    ],
    { cwd: __dirname + "/..", env, encoding: "utf8" }
  );

  assert.equal(result.status, 0, result.stderr);
  const config = JSON.parse(result.stdout.trim());
  assert.equal(config.base, "https://piston.example.test/api/v2");
  assert.equal(config.mode, "external");
  assert.equal(config.error, null);
});
