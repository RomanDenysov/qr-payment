/// <reference types="bun" />

import { afterEach, beforeEach, expect, spyOn, test } from "bun:test";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerTools } from "./tools";

interface ToolResult {
  content: Record<string, string>[];
  isError?: boolean;
}
type Handler = (args: Record<string, unknown>) => Promise<ToolResult>;

// Records the handlers instead of starting a server: the tests at the
// repository root run without this package's own dependencies.
const tools = new Map<string, Handler>();
registerTools({
  registerTool: (name: string, _config: unknown, handler: Handler) =>
    tools.set(name, handler),
} as unknown as McpServer);

async function call(name: string, args: Record<string, unknown> = {}) {
  const handler = tools.get(name);
  if (!handler) {
    throw new Error(`No tool ${name}`);
  }
  const { content, isError } = await handler(args);
  return { content, isError, text: content[0].text };
}

let api: ReturnType<typeof spyOn<typeof globalThis, "fetch">>;
beforeEach(() => {
  api = spyOn(globalThis, "fetch");
});
afterEach(() => {
  api.mockRestore();
});

const SUCCESS = {
  success: true,
  data: "data:image/png;base64,AAAA",
  format: "png",
  iban: "SK3112000000198742637541",
  currency: "EUR",
  warnings: ["recipientName is missing."],
};

test("validate_iban recommends a format by country", async () => {
  const cases = {
    "sk31 1200 0000 1987 4263 7541": "bysquare",
    CZ6508000000192000145399: "spayd",
    DE89370400440532013000: "epc",
    // Turkey uses IBAN but is not in SEPA
    TR330006100519786457841326: "none",
  };
  for (const [iban, format] of Object.entries(cases)) {
    // biome-ignore lint/performance/noAwaitInLoops: nothing to gain from running these in parallel
    const { isError, text } = await call("validate_iban", { iban });
    expect(isError).toBeUndefined();
    expect(text).toContain(`Recommended format: ${format}`);
  }
});

test("validate_iban says what is wrong", async () => {
  const cases = {
    SK3112000000198742637542: "check digits",
    SK311200000019874263754: "has 24 characters, this one has 23",
    CZ65080000001920001453AB: "format",
    XX3112000000198742637541: "not a country",
    "": "not a country",
  };
  for (const [iban, problem] of Object.entries(cases)) {
    // biome-ignore lint/performance/noAwaitInLoops: nothing to gain from running these in parallel
    const { isError, text } = await call("validate_iban", { iban });
    expect(isError).toBe(true);
    expect(text).toContain(problem);
  }
});

test("generate_qr sends the filled fields and returns the image", async () => {
  api.mockResolvedValueOnce(Response.json(SUCCESS));
  const { content, text } = await call("generate_qr", {
    iban: SUCCESS.iban,
    amount: 5,
    margin: 0,
    paymentNote: "",
    bic: undefined,
  });

  const [[, init]] = api.mock.calls;
  expect(JSON.parse(String(init?.body))).toEqual({
    iban: SUCCESS.iban,
    amount: 5,
    margin: 0,
  });
  expect(init?.signal).toBeInstanceOf(AbortSignal);
  expect(text).toContain("Warning: recipientName is missing.");
  expect(content[1]).toEqual({
    type: "image",
    data: "AAAA",
    mimeType: "image/png",
  });
});

test("generate_qr explains a failed request", async () => {
  const cases: [Response | Error, string][] = [
    [
      Response.json(
        {
          success: false,
          error: {
            code: "VALIDATION_ERROR",
            message: "Validation failed.",
            issues: [{ path: "iban", message: "Invalid IBAN" }],
          },
        },
        { status: 400 }
      ),
      "Error: Validation failed.\n  - iban: Invalid IBAN",
    ],
    [new Response("<html>", { status: 502 }), "HTTP 502"],
    [Response.json({ hello: 1 }), "Invalid response"],
    [new DOMException("timed out", "TimeoutError"), "did not answer within"],
    [new TypeError("fetch failed"), "Network error: fetch failed"],
  ];
  for (const [answer, expected] of cases) {
    if (answer instanceof Response) {
      api.mockResolvedValueOnce(answer);
    } else {
      api.mockRejectedValueOnce(answer);
    }
    // biome-ignore lint/performance/noAwaitInLoops: each call takes the answer queued above
    const { isError, text } = await call("generate_qr", { iban: SUCCESS.iban });
    expect(isError).toBe(true);
    expect(text).toContain(expected);
  }
});
