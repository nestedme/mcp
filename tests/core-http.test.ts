import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import {
  ApiError,
  formatApiError,
  HttpClient,
  jsonResource,
  markdownResource,
  okJson,
  READ_ONLY_ANNOTATIONS,
  redactSecrets,
  runTool,
  templateVar,
  userPrompt,
} from "../packages/core/src/index.js";
import { withEnv } from "./env.js";

let server: ReturnType<typeof Bun.serve>;
let baseUrl: string;
let flakyGetAttempts = 0;
let flakyPostAttempts = 0;
let rateLimitedAttempts = 0;

beforeAll(() => {
  server = Bun.serve({
    port: 0,
    async fetch(req) {
      const url = new URL(req.url);

      if (url.pathname === "/echo") {
        const bodyText = await req.text();
        return Response.json(
          {
            method: req.method,
            query: Object.fromEntries(url.searchParams.entries()),
            auth: req.headers.get("authorization"),
            custom: req.headers.get("x-custom"),
            contentType: req.headers.get("content-type"),
            body: bodyText ? JSON.parse(bodyText) : null,
          },
          {
            headers: {
              "x-rate-limit-limit": "100",
              "x-rate-limit-remaining": "97",
              "x-rate-limit-reset": "1764883200",
            },
          },
        );
      }

      if (url.pathname === "/created-restli") {
        return new Response(null, {
          status: 201,
          headers: { "x-restli-id": "urn:li:share:12345" },
        });
      }

      if (url.pathname === "/no-content") {
        return new Response(null, { status: 204 });
      }

      if (url.pathname === "/binary") {
        const buf = new Uint8Array(await req.arrayBuffer());
        return Response.json({
          length: buf.byteLength,
          contentType: req.headers.get("content-type"),
        });
      }

      if (url.pathname === "/flaky-get") {
        flakyGetAttempts += 1;
        if (flakyGetAttempts < 2) {
          return Response.json({ error: "temporary" }, { status: 503 });
        }
        return Response.json({ ok: true, attempts: flakyGetAttempts });
      }

      if (url.pathname === "/flaky-post") {
        flakyPostAttempts += 1;
        return Response.json({ error: "server error" }, { status: 503 });
      }

      if (url.pathname === "/rate-limited-short") {
        rateLimitedAttempts += 1;
        if (rateLimitedAttempts < 2) {
          return Response.json(
            { detail: "slow down" },
            { status: 429, headers: { "retry-after": "0" } },
          );
        }
        return Response.json({ recovered: true });
      }

      if (url.pathname === "/rate-limited-long") {
        return Response.json(
          { detail: "Too Many Requests" },
          {
            status: 429,
            headers: {
              "retry-after": "60",
              "x-rate-limit-remaining": "0",
              "x-rate-limit-reset": "1764883500",
            },
          },
        );
      }

      if (url.pathname === "/forbidden") {
        return Response.json(
          { title: "Forbidden", detail: "Missing scope for super-secret-tok" },
          { status: 403 },
        );
      }

      return Response.json({ error: "not found" }, { status: 404 });
    },
  });
  baseUrl = `http://127.0.0.1:${server.port}`;
});

afterAll(() => {
  server.stop(true);
});

describe("HttpClient", () => {
  it("sends query params, JSON body, headers, and tracks rate limits", async () => {
    const client = new HttpClient({
      baseUrl,
      defaultHeaders: () => ({
        Authorization: "Bearer super-secret-tok",
        "X-Custom": "yes",
      }),
      secrets: () => ["super-secret-tok"],
    });

    const res = await client.post<{
      method: string;
      query: Record<string, string>;
      auth: string;
      custom: string;
      body: { hello: string };
    }>("/echo", {
      query: { ids: ["1", "2"], skip: undefined, active: true },
      json: { hello: "world" },
    });

    expect(res.method).toBe("POST");
    expect(res.query).toEqual({ ids: "1,2", active: "true" });
    expect(res.auth).toBe("Bearer super-secret-tok");
    expect(res.custom).toBe("yes");
    expect(res.body).toEqual({ hello: "world" });

    const limits = client.getRateLimits();
    expect(limits["POST /echo"]?.limit).toBe(100);
    expect(limits["POST /echo"]?.remaining).toBe(97);
  });

  it("captures x-restli-id on 201 empty responses and handles 204", async () => {
    const client = new HttpClient({ baseUrl });
    const created = await client.post<{
      ok: boolean;
      status: number;
      id?: string;
    }>("/created-restli");
    expect(created).toEqual({
      ok: true,
      status: 201,
      id: "urn:li:share:12345",
    });

    const deleted = await client.delete<{ ok: boolean; status: number }>(
      "/no-content",
    );
    expect(deleted).toEqual({ ok: true, status: 204 });
  });

  it("uploads binary payloads with explicit Content-Type", async () => {
    const client = new HttpClient({ baseUrl });
    const data = new Uint8Array([1, 2, 3, 4]);
    const res = await client.put<{ length: number; contentType: string }>(
      "/binary",
      { binary: { data, contentType: "image/png" } },
    );
    expect(res).toEqual({ length: 4, contentType: "image/png" });
  });

  it("retries safe GET 5xx and short 429, but never retries POST", async () => {
    flakyGetAttempts = 0;
    flakyPostAttempts = 0;
    rateLimitedAttempts = 0;

    const client = new HttpClient({ baseUrl, maxRetries: 2 });

    const getRes = await client.get<{ ok: boolean; attempts: number }>(
      "/flaky-get",
    );
    expect(getRes.ok).toBe(true);
    expect(getRes.attempts).toBe(2);

    const recovered = await client.get<{ recovered: boolean }>(
      "/rate-limited-short",
    );
    expect(recovered.recovered).toBe(true);

    await expect(client.post("/flaky-post")).rejects.toBeInstanceOf(ApiError);
    expect(flakyPostAttempts).toBe(1);

    await expect(client.get("/rate-limited-long")).rejects.toBeInstanceOf(
      ApiError,
    );
  });

  it("redacts secrets in ApiError and formatApiError", async () => {
    const client = new HttpClient({
      baseUrl,
      secrets: () => ["super-secret-tok"],
    });

    let caught: unknown;
    try {
      await client.get("/forbidden");
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(ApiError);
    const formatted = formatApiError(
      caught,
      {
        platform: "TestPlatform",
        on403: "Grant the required scope.",
      },
      ["super-secret-tok"],
    );
    expect(formatted).toContain("403");
    expect(formatted).toContain("Grant the required scope.");
    expect(formatted).not.toContain("super-secret-tok");
    expect(formatted).toContain("[REDACTED]");
  });
});

describe("results and helpers", () => {
  it("formats okJson, resources, prompts, templateVar, and runTool", async () => {
    expect(READ_ONLY_ANNOTATIONS.readOnlyHint).toBe(true);
    expect(redactSecrets("token=abc123", ["abc123"])).toBe("token=[REDACTED]");
    expect(okJson({ a: 1 }).content[0].text).toContain('"a": 1');
    expect(jsonResource("x://me", { id: "1" }).contents[0].mimeType).toBe(
      "application/json",
    );
    expect(markdownResource("x://ref", "# Hi").contents[0].mimeType).toBe(
      "text/markdown",
    );
    expect(userPrompt("hello").messages[0].role).toBe("user");
    expect(templateVar({ id: "abc%2F1" }, "id")).toBe("abc/1");

    const credSpec = {
      requiredEnv: ["TEST_CORE_TOKEN"],
      help: "Set TEST_CORE_TOKEN.",
    };

    await withEnv("TEST_CORE_TOKEN", "", async () => {
      const blocked = await runTool(credSpec, async () => okJson({ ok: true }));
      expect(blocked.isError).toBe(true);
      expect(blocked.content[0].text).toContain("TEST_CORE_TOKEN");
    });

    await withEnv("TEST_CORE_TOKEN", "live-token", async () => {
      const ok = await runTool(credSpec, async () => okJson({ ok: true }));
      expect(ok.isError).toBeUndefined();
      expect(JSON.parse(ok.content[0].text)).toEqual({ ok: true });
    });
  });
});
