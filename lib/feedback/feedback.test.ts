import { describe, expect, it } from "vitest";
import {
  IMAGE_MAX_BYTES,
  canChangeStatus,
  checkImage,
  checkUploadedImage,
  cleanContext,
  feedbackErrorKey,
  feedbackStoragePath,
  hasUpdate,
  imageFileName,
  moduleForPath,
  safePagePath,
  sniffImage,
} from "./feedback";

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16]);
const WEBP = new Uint8Array([...Buffer.from("RIFF"), 1, 2, 3, 4, ...Buffer.from("WEBPVP8 ")]);
const PDF = new Uint8Array([...Buffer.from("%PDF-1.7\n")]);

describe("moduleForPath", () => {
  it("maps portal areas", () => {
    expect(moduleForPath("/documents/clients/abc")).toBe("documents");
    expect(moduleForPath("/billing/contracts/1?tab=hstt")).toBe("billing");
    expect(moduleForPath("/partners")).toBe("partners");
    expect(moduleForPath("/admin/users")).toBe("admin");
    expect(moduleForPath("/academy")).toBe("academy");
  });
  it("falls back to other", () => {
    expect(moduleForPath("/")).toBe("other");
    expect(moduleForPath("/profile")).toBe("other");
    expect(moduleForPath("/feedback/1")).toBe("other");
  });
});

describe("safePagePath", () => {
  it("keeps portal paths with query", () => {
    expect(safePagePath("/billing/alerts?kho=A")).toBe("/billing/alerts?kho=A");
  });
  it("rejects anything that could leave the portal", () => {
    expect(safePagePath("https://evil.example/x")).toBeNull();
    expect(safePagePath("//evil.example/x")).toBeNull();
    expect(safePagePath("/\\evil.example")).toBeNull();
    expect(safePagePath("javascript:alert(1)")).toBeNull();
    expect(safePagePath("/a\nb")).toBeNull();
    expect(safePagePath("/" + "a".repeat(1000))).toBeNull();
    expect(safePagePath(42)).toBeNull();
  });
});

describe("images", () => {
  it("sniffs png, jpeg, webp", () => {
    expect(sniffImage(PNG)).toBe("image/png");
    expect(sniffImage(JPEG)).toBe("image/jpeg");
    expect(sniffImage(WEBP)).toBe("image/webp");
    expect(sniffImage(PDF)).toBeNull();
    expect(sniffImage(new Uint8Array())).toBeNull();
  });
  it("checks declared type and size", () => {
    expect(checkImage({ type: "image/png", size: 10 })).toEqual({ ok: true, mime: "image/png" });
    expect(checkImage({ type: "image/gif", size: 10 })).toEqual({ ok: false, reason: "type" });
    expect(checkImage({ type: "image/png", size: 0 })).toEqual({ ok: false, reason: "empty" });
    expect(checkImage({ type: "image/png", size: IMAGE_MAX_BYTES + 1 })).toEqual({ ok: false, reason: "size" });
  });
  it("checks uploaded bytes against the extension", () => {
    expect(checkUploadedImage("png", 100, PNG)).toEqual({ ok: true, mime: "image/png" });
    expect(checkUploadedImage("jpg", 100, JPEG)).toEqual({ ok: true, mime: "image/jpeg" });
    expect(checkUploadedImage("png", 100, PDF)).toEqual({ ok: false, reason: "type" });
    expect(checkUploadedImage("png", 100, JPEG)).toEqual({ ok: false, reason: "type" });
    expect(checkUploadedImage("pdf", 100, PDF)).toEqual({ ok: false, reason: "type" });
    expect(checkUploadedImage("png", IMAGE_MAX_BYTES + 1, PNG)).toEqual({ ok: false, reason: "size" });
  });
  it("names pasted images", () => {
    expect(imageFileName("image.png", "image/png", 0)).toBe("anh-chup-1.png");
    expect(imageFileName("", "image/jpeg", 2)).toBe("anh-chup-3.jpg");
    expect(imageFileName("Lỗi bảng giá.png", "image/png", 0)).toBe("Lỗi bảng giá.png");
    expect(imageFileName("a/b\\c.png", "image/png", 0)).toBe("abc.png");
    expect(feedbackStoragePath("t", "f", "webp")).toBe("t/f.webp");
  });
});

describe("tickets", () => {
  it("has an update after the creator last looked", () => {
    expect(hasUpdate({ last_activity_at: "2026-12-10T05:00:00Z", creator_seen_at: "2026-12-10T04:00:00Z" })).toBe(true);
    expect(hasUpdate({ last_activity_at: "2026-12-10T04:00:00Z", creator_seen_at: "2026-12-10T04:00:00Z" })).toBe(false);
  });
  it("lets admins and the handler change the status", () => {
    expect(canChangeStatus({ id: "a", role: "admin" }, { assignee_id: null })).toBe(true);
    expect(canChangeStatus({ id: "m", role: "manager" }, { assignee_id: "m" })).toBe(true);
    expect(canChangeStatus({ id: "m", role: "manager" }, { assignee_id: null })).toBe(false);
    expect(canChangeStatus({ id: "e", role: "employee" }, { assignee_id: "x" })).toBe(false);
  });
  it("maps errors", () => {
    expect(feedbackErrorKey("42501")).toBe("errNotAllowed");
    expect(feedbackErrorKey(undefined)).toBe("errSaveFailed");
  });
  it("keeps only short browser details", () => {
    expect(cleanContext({ userAgent: " UA ", viewport: "375x812", evil: "x", screen: 5 })).toEqual({
      userAgent: "UA",
      viewport: "375x812",
    });
    expect(cleanContext(null)).toEqual({});
    expect(cleanContext({ userAgent: "x".repeat(500) }).userAgent).toHaveLength(400);
  });
});
