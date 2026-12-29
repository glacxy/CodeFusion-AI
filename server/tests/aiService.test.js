const test = require("node:test");
const assert = require("node:assert/strict");

process.env.GROQ_API_KEY = "test-groq-key";

const axios = require("axios");
const aiService = require("../services/aiService");

const validExplanation = {
  simpleExplanation: "It prints a greeting.",
  purpose: "Demonstrates console output.",
  logicBreakdown: "The program calls console.log.",
  example: "Run the file with Node.js.",
  expectedOutput: "Hello",
  importantFunctions: [],
  importantVariables: [],
  algorithms: [],
  keyConcepts: ["Function call"],
};

test("code explanations call Groq and return validated beginner-friendly fields", async (t) => {
  let requestUrl;
  let requestBody;
  let requestConfig;
  t.mock.method(axios, "post", async (url, body, config) => {
    requestUrl = url;
    requestBody = body;
    requestConfig = config;
    return {
      data: {
        choices: [{ message: { content: JSON.stringify(validExplanation) } }],
      },
    };
  });

  const result = await aiService.explainCode('console.log("Hello")', "javascript");

  assert.equal(requestUrl, "https://api.groq.com/openai/v1/chat/completions");
  assert.equal(requestBody.model, "llama-3.3-70b-versatile");
  assert.match(requestConfig.headers.Authorization, /^Bearer test-groq-key$/);
  assert.deepEqual(result, validExplanation);
});

test("code explanations map Groq rate limits and malformed responses explicitly", async (t) => {
  let mockResponse = {
    data: { choices: [{ message: { content: "not JSON" } }] },
  };
  let mockError;
  t.mock.method(axios, "post", async () => {
    if (mockError) throw mockError;
    return mockResponse;
  });

  mockError = new Error("Too many requests");
  mockError.response = { status: 429 };
  await assert.rejects(aiService.explainCode("code", "javascript"), {
    statusCode: 429,
  });

  mockError = null;
  mockResponse = {
    data: { choices: [{ message: { content: "not JSON" } }] },
  };
  await assert.rejects(aiService.explainCode("code", "javascript"), {
    statusCode: 502,
  });
});
