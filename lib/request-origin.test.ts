import { describe, expect, it } from "vitest";
import { originFromHeaders } from "./request-origin";

const from = (h: Record<string, string>) => (name: string) => h[name] ?? null;
const FALLBACK = "https://tp-internal-tool.vercel.app/";

describe("originFromHeaders", () => {
  it("uses the domain the visitor has open", () => {
    expect(originFromHeaders(from({ "x-forwarded-host": "noibo.example.vn", "x-forwarded-proto": "https" }), FALLBACK)).toBe(
      "https://noibo.example.vn",
    );
    expect(originFromHeaders(from({ host: "Noibo.Example.vn" }), FALLBACK)).toBe("https://noibo.example.vn");
  });

  it("prefers x-forwarded-host and takes the first of a proxy list", () => {
    expect(
      originFromHeaders(from({ "x-forwarded-host": "a.example.vn, b.internal", host: "c.internal", "x-forwarded-proto": "https,http" }), FALLBACK),
    ).toBe("https://a.example.vn");
  });

  it("uses http on localhost unless the proxy says otherwise", () => {
    expect(originFromHeaders(from({ host: "localhost:3000" }), FALLBACK)).toBe("http://localhost:3000");
    expect(originFromHeaders(from({ host: "localhost:3000", "x-forwarded-proto": "https" }), FALLBACK)).toBe("https://localhost:3000");
  });

  it("falls back to the configured site URL on a missing or odd host", () => {
    expect(originFromHeaders(from({}), FALLBACK)).toBe("https://tp-internal-tool.vercel.app");
    expect(originFromHeaders(from({ host: "evil.com/path" }), FALLBACK)).toBe("https://tp-internal-tool.vercel.app");
    expect(originFromHeaders(from({ host: "user@evil.com" }), FALLBACK)).toBe("https://tp-internal-tool.vercel.app");
    expect(originFromHeaders(from({ host: "a b" }), FALLBACK)).toBe("https://tp-internal-tool.vercel.app");
  });

  it("ignores an unknown protocol", () => {
    expect(originFromHeaders(from({ host: "noibo.example.vn", "x-forwarded-proto": "javascript" }), FALLBACK)).toBe(
      "https://noibo.example.vn",
    );
  });
});
