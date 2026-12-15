import { describe, expect, it } from "vitest";
import {
  BUNDLE_MAX_FILES,
  bundleErrorKey,
  bundleScopeKey,
  checkBundleName,
  checkBundleSelection,
  defaultBundleName,
  filterSharedFiles,
  groupFilesByFolder,
} from "./share-bundles";

describe("bundleScopeKey", () => {
  it("one key per zone + partner, Hành chính has no partner", () => {
    expect(bundleScopeKey("customer", "c1")).toBe("customer:c1");
    expect(bundleScopeKey("supplier", "c1")).toBe("supplier:c1");
    expect(bundleScopeKey("admin", null)).toBe("admin");
    expect(bundleScopeKey("admin", "ignored")).toBe("admin");
  });
});

describe("checkBundleSelection", () => {
  const s = (scope: string) => ({ scope });
  it("empty", () => expect(checkBundleSelection([])).toBe("empty"));
  it("same scope", () => expect(checkBundleSelection([s("customer:a"), s("customer:a")])).toBe("ok"));
  it("two partners", () => expect(checkBundleSelection([s("customer:a"), s("customer:b")])).toBe("mixed"));
  it("customer and supplier of one partner", () =>
    expect(checkBundleSelection([s("customer:a"), s("supplier:a")])).toBe("mixed"));
  it("customer and Hành chính", () => expect(checkBundleSelection([s("customer:a"), s("admin")])).toBe("mixed"));
  it("at most 100 files", () => {
    expect(checkBundleSelection(Array.from({ length: BUNDLE_MAX_FILES }, () => s("admin")))).toBe("ok");
    expect(checkBundleSelection(Array.from({ length: BUNDLE_MAX_FILES + 1 }, () => s("admin")))).toBe("too_many");
  });
});

describe("defaultBundleName", () => {
  it("joins non-empty parts", () => {
    expect(defaultBundleName(["Hợp đồng", "VIỆT PANEL"])).toBe("Hợp đồng – VIỆT PANEL");
    expect(defaultBundleName([null, " VIỆT  PANEL ", ""])).toBe("VIỆT PANEL");
  });
  it("drops a repeated part", () => {
    expect(defaultBundleName(["Hành chính", "Hành chính"])).toBe("Hành chính");
  });
  it("cuts to 160 characters", () => {
    expect(defaultBundleName(["x".repeat(200)])).toHaveLength(160);
  });
});

describe("checkBundleName", () => {
  it("checks trimmed length", () => {
    expect(checkBundleName("  ")).toBe("empty");
    expect(checkBundleName("Bộ hồ sơ")).toBe("ok");
    expect(checkBundleName(` ${"x".repeat(160)} `)).toBe("ok");
    expect(checkBundleName("x".repeat(161))).toBe("too_long");
  });
});

describe("groupFilesByFolder", () => {
  it("groups in order of first appearance", () => {
    const files = [
      { id: "1", group: "B" },
      { id: "2", group: "A" },
      { id: "3", group: "B" },
    ];
    expect(groupFilesByFolder(files)).toEqual([
      { group: "B", files: [files[0], files[2]] },
      { group: "A", files: [files[1]] },
    ]);
  });
});

describe("filterSharedFiles", () => {
  const files = [
    { name: "HĐ thuê giàn giáo.pdf", group: "Dự án Cầu Giấy › Hợp đồng" },
    { name: "Bảng giá 2026.xlsx", group: "Báo giá" },
  ];
  it("matches name or folder without accents", () => {
    expect(filterSharedFiles(files, "gian giao")).toEqual([files[0]]);
    expect(filterSharedFiles(files, "bao gia")).toEqual([files[1]]);
    expect(filterSharedFiles(files, "cau giay")).toEqual([files[0]]);
    expect(filterSharedFiles(files, "")).toEqual(files);
    expect(filterSharedFiles(files, "khong co")).toEqual([]);
  });
});

describe("bundleErrorKey", () => {
  it("maps the RPC error codes", () => {
    expect(bundleErrorKey("22023")).toBe("errInput");
    expect(bundleErrorKey("42501")).toBe("errNotAllowed");
    expect(bundleErrorKey("P0001")).toBe("errMixed");
    expect(bundleErrorKey("PGRST202")).toBe("errCreateFailed");
    expect(bundleErrorKey(undefined)).toBe("errCreateFailed");
  });
});
