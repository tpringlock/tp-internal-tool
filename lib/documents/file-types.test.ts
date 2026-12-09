import { describe, expect, it } from "vitest";
import {
  DOCUMENT_ACCEPT,
  DOCUMENT_MIME_TYPES,
  MAX_DOCUMENT_SIZE,
  checkDocumentFile,
  dispositionFor,
  extensionOf,
  fileTypeByMime,
  matchesSignature,
} from "./file-types";
import { readFileSync } from "node:fs";

const bytes = (...parts: (number[] | string)[]) =>
  new Uint8Array(parts.flatMap((p) => (typeof p === "string" ? [...p].map((c) => c.charCodeAt(0)) : p)));

const HEADS = {
  pdf: bytes("%PDF-1.7\n"),
  jpg: bytes([0xff, 0xd8, 0xff, 0xe0, 0, 0x10], "JFIF"),
  png: bytes([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d], "IHDR"),
  webp: bytes("RIFF", [0x24, 0, 0, 0], "WEBPVP8 "),
  heic: bytes([0, 0, 0, 0x18], "ftypheic", [0, 0, 0, 0], "mif1heic"),
  heicMif1: bytes([0, 0, 0, 0x1c], "ftypmif1", [0, 0, 0, 0], "mif1miafheic"),
  ole: bytes([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0]),
  zip: bytes([0x50, 0x4b, 0x03, 0x04, 0x14, 0, 0x06, 0]),
  rar4: bytes("Rar!", [0x1a, 0x07, 0x00]),
  rar5: bytes("Rar!", [0x1a, 0x07, 0x01, 0x00]),
  exe: bytes("MZ", [0x90, 0, 3, 0]),
  html: bytes("<!DOCTYPE html><html>"),
  svg: bytes('<svg xmlns="http://www.w3.org/2000/svg">'),
  mp4: bytes([0, 0, 0, 0x18], "ftypisom", [0, 0, 2, 0], "isomiso2"),
};

describe("checkDocumentFile", () => {
  it("accepts every listed type with matching first bytes", () => {
    const cases: [string, Uint8Array][] = [
      ["hop-dong.PDF", HEADS.pdf],
      ["anh.jpg", HEADS.jpg],
      ["anh.jpeg", HEADS.jpg],
      ["anh.png", HEADS.png],
      ["anh.webp", HEADS.webp],
      ["IMG_0001.HEIC", HEADS.heic],
      ["IMG_0002.heic", HEADS.heicMif1],
      ["van-ban.doc", HEADS.ole],
      ["van-ban.docx", HEADS.zip],
      ["bang.xls", HEADS.ole],
      ["bang.xlsx", HEADS.zip],
      ["nen.zip", HEADS.zip],
      ["nen.rar", HEADS.rar4],
      ["nen5.rar", HEADS.rar5],
    ];
    for (const [name, head] of cases) {
      expect(checkDocumentFile(name, 1000, head), name).toMatchObject({ ok: true });
    }
  });

  it("refuses renamed files, unlisted types, empty and oversized files", () => {
    expect(checkDocumentFile("virus.pdf", 1000, HEADS.exe)).toEqual({ ok: false, reason: "content" });
    expect(checkDocumentFile("trang.docx", 1000, HEADS.html)).toEqual({ ok: false, reason: "content" });
    expect(checkDocumentFile("anh.png", 1000, HEADS.svg)).toEqual({ ok: false, reason: "content" });
    expect(checkDocumentFile("anh.jpg", 1000, HEADS.png)).toEqual({ ok: false, reason: "content" });
    expect(checkDocumentFile("video.heic", 1000, HEADS.mp4)).toEqual({ ok: false, reason: "content" });
    for (const name of ["a.svg", "a.html", "a.exe", "a.js", "a", "a.pdf.exe", "a.mp4"]) {
      expect(checkDocumentFile(name, 1000), name).toEqual({ ok: false, reason: "type" });
    }
    expect(checkDocumentFile("a.pdf", 0)).toEqual({ ok: false, reason: "empty" });
    expect(checkDocumentFile("a.pdf", MAX_DOCUMENT_SIZE)).toMatchObject({ ok: true });
    expect(checkDocumentFile("a.pdf", MAX_DOCUMENT_SIZE + 1)).toEqual({ ok: false, reason: "size" });
  });

  it("matches real files of the repo", () => {
    const xlsx = new Uint8Array(readFileSync("docs/hstt/hstt-template.xlsx").subarray(0, 64));
    expect(matchesSignature("zip", xlsx)).toBe(true);
    expect(checkDocumentFile("hstt.xlsx", 1000, xlsx)).toMatchObject({ ok: true });
    expect(checkDocumentFile("hstt.pdf", 1000, xlsx)).toEqual({ ok: false, reason: "content" });
    const png = new Uint8Array(readFileSync("app/icon1.png").subarray(0, 64));
    expect(checkDocumentFile("icon.png", 1000, png)).toMatchObject({ ok: true });
  });
});

describe("types and disposition", () => {
  it("lists the 0051 MIME types once, in the migration's order", () => {
    expect(DOCUMENT_MIME_TYPES).toEqual([
      "application/pdf",
      "image/jpeg",
      "image/png",
      "image/webp",
      "image/heic",
      "application/msword",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "application/vnd.ms-excel",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "application/zip",
      "application/vnd.rar",
    ]);
    const sql = readFileSync("supabase/migrations/0051_document_file_types.sql", "utf8");
    for (const m of DOCUMENT_MIME_TYPES) expect(sql.split(`'${m}'`).length - 1, m).toBe(2);
    expect(DOCUMENT_ACCEPT).toContain(".heic");
  });

  it("only PDF and browser images open inline; everything else downloads", () => {
    expect(dispositionFor("application/pdf", false)).toBe("inline");
    expect(dispositionFor("image/png", false)).toBe("inline");
    expect(dispositionFor("image/heic", false)).toBe("attachment");
    expect(dispositionFor("application/zip", false)).toBe("attachment");
    expect(dispositionFor("text/html", false)).toBe("attachment");
    expect(dispositionFor("application/pdf", true)).toBe("attachment");
    expect(fileTypeByMime("text/html")).toBeNull();
    expect(extensionOf("Báo giá.final.XLSX ")).toBe("xlsx");
  });
});
