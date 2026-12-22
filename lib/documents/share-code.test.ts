import { describe, expect, it } from "vitest";
import { HERO_COUNT, heroIndex, isShareDays, isShortCode, shareStatus, sharedFileHref, shortShareUrl, telHref, websiteHref, zaloHref } from "./share-code";

describe("isShortCode", () => {
  it("accepts 12 base62 characters", () => {
    expect(isShortCode("7Hq2Kx9mPa4R")).toBe(true);
    expect(isShortCode("000000000000")).toBe(true);
  });
  it.each(["", "7Hq2Kx9mPa4", "7Hq2Kx9mPa4RR", "7Hq2Kx9mPa4-", "7Hq2Kx9mPa4 ", "../etc/passw", null, 12])(
    "rejects %s",
    (code) => {
      expect(isShortCode(code)).toBe(false);
    },
  );
});

describe("shortShareUrl", () => {
  it("joins origin and code", () => {
    expect(shortShareUrl("https://internal.ringlocktp.vn", "7Hq2Kx9mPa4R")).toBe(
      "https://internal.ringlocktp.vn/s/7Hq2Kx9mPa4R",
    );
    expect(shortShareUrl("http://localhost:3000/", "abc")).toBe("http://localhost:3000/s/abc");
  });
});

describe("heroIndex", () => {
  it("is stable and within range", () => {
    const codes = ["7Hq2Kx9mPa4R", "000000000000", "zzzzzzzzzzzz", "AbCdEfGhIjKl"];
    for (const c of codes) {
      const i = heroIndex(c);
      expect(i).toBe(heroIndex(c));
      expect(i).toBeGreaterThanOrEqual(1);
      expect(i).toBeLessThanOrEqual(HERO_COUNT);
    }
  });
  it("uses every picture across codes", () => {
    const seen = new Set<number>();
    for (let n = 0; n < 50; n++) seen.add(heroIndex(`code${String(n).padStart(8, "0")}`));
    expect([...seen].sort()).toEqual(Array.from({ length: HERO_COUNT }, (_, i) => i + 1));
  });
});

describe("shareStatus", () => {
  const now = Date.parse("2026-12-09T10:00:00Z");
  it("revoked wins over expiry", () => {
    expect(shareStatus({ expires_at: "2026-12-20T00:00:00Z", revoked_at: "2026-12-01T00:00:00Z" }, now)).toBe("revoked");
  });
  it("expired after expires_at", () => {
    expect(shareStatus({ expires_at: "2026-12-09T09:59:59Z", revoked_at: null }, now)).toBe("expired");
  });
  it("active before expires_at", () => {
    expect(shareStatus({ expires_at: "2026-12-09T10:00:01Z", revoked_at: null }, now)).toBe("active");
  });
});

describe("isShareDays", () => {
  it("only the offered durations", () => {
    expect([1, 3, 7, 14, 30].every(isShareDays)).toBe(true);
    expect([0, 2, 31, 40, Number.NaN].some(isShareDays)).toBe(false);
  });
});

describe("contact links", () => {
  it("tel strips spaces and dots", () => {
    expect(telHref("024 3325.0143")).toBe("tel:02433250143");
    expect(telHref("+84 24 3325 0143")).toBe("tel:+842433250143");
  });
  it("website gets https when bare", () => {
    expect(websiteHref("ringlocktp.vn")).toBe("https://ringlocktp.vn");
    expect(websiteHref("http://ringlocktp.vn")).toBe("http://ringlocktp.vn");
  });
  it("zalo: phone to zalo.me, link kept", () => {
    expect(zaloHref("0912 345 678")).toBe("https://zalo.me/0912345678");
    expect(zaloHref("https://zalo.me/1234")).toBe("https://zalo.me/1234");
  });
});

describe("sharedFileHref", () => {
  it("builds view and download addresses", () => {
    expect(sharedFileHref("/api/s/abc", null)).toBe("/api/s/abc");
    expect(sharedFileHref("/api/s/abc", null, true)).toBe("/api/s/abc?dl=1");
    expect(sharedFileHref("/api/s/abc", "d1")).toBe("/api/s/abc?doc=d1");
    expect(sharedFileHref("/api/s/abc", "d1", true)).toBe("/api/s/abc?doc=d1&dl=1");
  });
});
