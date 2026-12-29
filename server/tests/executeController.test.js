const test = require("node:test");
const assert = require("node:assert/strict");
const pistonService = require("../services/pistonService");
const { executeCode } = require("../controllers/executeController");

const makeResponse = () => ({
  statusCode: 200,
  status(statusCode) {
    this.statusCode = statusCode;
    return this;
  },
  json(body) {
    this.body = body;
    return this;
  },
});

const requestFor = (language, code, stdin = "") => ({
  body: { language, code, stdin },
});

test("controller returns runtime results, including standard input, for the Output panel", async (t) => {
  let executionRequest;
  t.mock.method(pistonService, "executeCode", async (request) => {
    executionRequest = request;
    return {
      stdout: "received stdin",
      stderr: "",
      compileOutput: "",
      exitCode: 0,
      runtime: 21,
      memory: 1,
      version: "18.15.0",
      runStatus: null,
      compileFailed: false,
    };
  });

  const response = makeResponse();
  await executeCode(requestFor("javascript", "console.log('test')", "hello"), response);

  assert.equal(response.statusCode, 200);
  assert.equal(executionRequest.stdin, "hello");
  assert.equal(response.body.stdout, "received stdin");
  assert.equal(response.body.status, "Accepted");
});

test("controller reports compile and runtime errors with usable Output panel fields", async (t) => {
  let result = {
    stdout: "",
    stderr: "",
    compileOutput: "expected expression",
    exitCode: 1,
    runtime: 10,
    memory: 0,
    version: "10.2.0",
    compileFailed: true,
  };
  t.mock.method(pistonService, "executeCode", async () => result);

  const compileResponse = makeResponse();
  await executeCode(requestFor("cpp", "int main( {"), compileResponse);
  assert.equal(compileResponse.body.status, "Compilation Error");
  assert.equal(compileResponse.body.compileOutput, "expected expression");

  result = {
    stdout: "",
    stderr: "division by zero",
    compileOutput: "",
    exitCode: 1,
    runtime: 10,
    memory: 0,
    version: "3.10.0",
    compileFailed: false,
  };
  const runtimeResponse = makeResponse();
  await executeCode(requestFor("python", "print(1 / 0)"), runtimeResponse);
  assert.equal(runtimeResponse.body.status, "Runtime Error");
  assert.equal(runtimeResponse.body.stderr, "division by zero");
});

test("controller rejects empty code and unsupported languages without calling Piston", async (t) => {
  t.mock.method(pistonService, "executeCode", async () => {
    throw new Error("Piston must not be called for invalid input");
  });

  const emptyCodeResponse = makeResponse();
  await executeCode(requestFor("javascript", "   "), emptyCodeResponse);
  assert.equal(emptyCodeResponse.statusCode, 400);
  assert.match(emptyCodeResponse.body.detail, /empty/);

  const unsupportedResponse = makeResponse();
  await executeCode(requestFor("unknown", "print(1)"), unsupportedResponse);
  assert.equal(unsupportedResponse.statusCode, 400);
  assert.match(unsupportedResponse.body.error, /Unsupported language/);
});

test("controller sanitizes Piston network failures", async (t) => {
  t.mock.method(pistonService, "executeCode", async () => {
    const error = new Error("connect ECONNREFUSED 127.0.0.1:2000");
    error.code = "ECONNREFUSED";
    throw error;
  });

  const response = makeResponse();
  await executeCode(requestFor("javascript", "console.log(1)"), response);

  assert.equal(response.statusCode, 503);
  assert.equal(response.body.error, "Execution service unavailable");
  assert.doesNotMatch(response.body.detail, /localhost|127\.0\.0\.1/);
});
