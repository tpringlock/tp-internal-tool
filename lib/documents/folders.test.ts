import { describe, expect, it } from "vitest";
import {
  canCreateSubfolder,
  canCreateTopFolder,
  canRenameFolder,
  canShareDocument,
  canUploadToFolder,
  canViewFolder,
  checkFolderName,
  descendantIds,
  folderLabel,
  folderNameKey,
  folderPath,
  folderPathLabel,
  indexFolders,
  namingSegments,
  rollupStats,
  type FolderAccess,
  type FolderNode,
} from "./folders";

const f = (id: string, parent: string | null, extra: Partial<FolderNode> = {}): FolderNode => ({
  id,
  zone: "admin",
  client_id: null,
  project_id: null,
  parent_id: parent,
  name: id,
  depth: 1,
  ...extra,
});

// Hành chính: hc > phap-che > chung-tu ; nhan-su
const tree = [
  f("phap-che", null),
  f("chung-tu", "phap-che", { depth: 2 }),
  f("hop-dong-lao-dong", "chung-tu", { depth: 3 }),
  f("nhan-su", null),
];

describe("folder tree", () => {
  const index = indexFolders(tree);

  it("indexes children sorted by name", () => {
    expect(index.children.get("")?.map((x) => x.id)).toEqual(["nhan-su", "phap-che"]);
    expect(index.children.get("phap-che")?.map((x) => x.id)).toEqual(["chung-tu"]);
  });

  it("builds the path from the top-level folder", () => {
    expect(folderPath(index, "hop-dong-lao-dong").map((x) => x.id)).toEqual([
      "phap-che",
      "chung-tu",
      "hop-dong-lao-dong",
    ]);
    expect(folderPathLabel(index, "chung-tu")).toBe("phap-che / chung-tu");
    expect(folderPath(index, "missing")).toEqual([]);
  });

  it("lists descendants including the folder itself", () => {
    expect(descendantIds(index, "phap-che").sort()).toEqual(["chung-tu", "hop-dong-lao-dong", "phap-che"]);
  });

  it("rolls document counts up to every ancestor", () => {
    const totals = rollupStats(
      index,
      new Map([
        ["chung-tu", { docs: 2, bytes: 20 }],
        ["hop-dong-lao-dong", { docs: 1, bytes: 5 }],
        ["nhan-su", { docs: 4, bytes: 1 }],
      ]),
    );
    expect(totals.get("phap-che")).toEqual({ docs: 3, bytes: 25 });
    expect(totals.get("chung-tu")).toEqual({ docs: 3, bytes: 25 });
    expect(totals.get("hop-dong-lao-dong")).toEqual({ docs: 1, bytes: 5 });
    expect(totals.get("nhan-su")).toEqual({ docs: 4, bytes: 1 });
  });

  it("survives a cycle in bad data", () => {
    const bad = indexFolders([f("a", "b"), f("b", "a")]);
    expect(folderPath(bad, "a").map((x) => x.id)).toEqual(["b", "a"]);
    expect(rollupStats(bad, new Map([["a", { docs: 1, bytes: 1 }]])).get("a")?.docs).toBe(1);
  });

  it("labels a project root with the project name", () => {
    expect(folderLabel({ name: null, projectName: "Senci" })).toBe("Senci");
    expect(folderLabel({ name: "Nghiệm thu", projectName: "Senci" })).toBe("Nghiệm thu");
  });
});

describe("folder names", () => {
  it("normalizes and checks names", () => {
    expect(folderNameKey("  Hồ   sơ  Chứng từ ")).toBe("hồ sơ chứng từ");
    expect(checkFolderName("   ")).toBe("empty");
    expect(checkFolderName("a".repeat(121))).toBe("too_long");
    expect(checkFolderName("Pháp/chế")).toBe("invalid");
    expect(checkFolderName("Pháp chế")).toBe("ok");
  });
});

describe("namingSegments", () => {
  it("keeps partner + project for project folders", () => {
    expect(
      namingSegments({ zone: "customer", clientName: "Việt Panel", projectName: "Senci", topFolderName: "Senci" }),
    ).toEqual({ clientName: "Việt Panel", projectName: "Senci" });
  });
  it("uses the top-level folder outside projects", () => {
    expect(
      namingSegments({ zone: "supplier", clientName: "Thép ABC", projectName: null, topFolderName: "Hồ sơ năng lực" }),
    ).toEqual({ clientName: "Thép ABC", projectName: "Hồ sơ năng lực" });
    expect(namingSegments({ zone: "admin", clientName: null, projectName: null, topFolderName: "Pháp chế" })).toEqual({
      clientName: "Hành chính",
      projectName: "Pháp chế",
    });
  });
});

describe("folder permissions (mirror of 0052)", () => {
  const user = (role: FolderAccess["role"], extra: Partial<FolderAccess> = {}): FolderAccess => ({
    role,
    isActive: true,
    adminZoneUploader: false,
    memberProjects: new Set(),
    ...extra,
  });
  const hc = { zone: "admin" as const, project_id: null, parent_id: null, depth: 1 };
  const projectRoot = { zone: "customer" as const, project_id: "p1", parent_id: null, depth: 1 };
  const projectSub = { zone: "customer" as const, project_id: "p1", parent_id: "root", depth: 2 };
  const supplierTop = { zone: "supplier" as const, project_id: null, parent_id: null, depth: 1 };

  it("lets every active account view Hành chính but only granted users upload", () => {
    for (const role of ["employee", "accountant", "billing_viewer", "manager"] as const) {
      expect(canViewFolder(user(role), hc)).toBe(true);
      expect(canUploadToFolder(user(role), hc)).toBe(false);
      expect(canCreateTopFolder(user(role), "admin")).toBe(false);
      expect(canShareDocument(user(role), hc)).toBe(false);
    }
    expect(canUploadToFolder(user("employee", { adminZoneUploader: true }), hc)).toBe(true);
    expect(canCreateTopFolder(user("manager", { adminZoneUploader: true }), "admin")).toBe(true);
    expect(canShareDocument(user("employee", { adminZoneUploader: true }), hc)).toBe(true);
    expect(canUploadToFolder(user("admin"), hc)).toBe(true);
    expect(canViewFolder(user("employee", { isActive: false }), hc)).toBe(false);
    expect(canUploadToFolder(user("admin", { isActive: false }), hc)).toBe(false);
  });

  it("keeps project folders to content managers and members", () => {
    const member = user("employee", { memberProjects: new Set(["p1"]) });
    expect(canViewFolder(user("employee"), projectSub)).toBe(false);
    expect(canViewFolder(member, projectSub)).toBe(true);
    expect(canUploadToFolder(member, projectSub)).toBe(true);
    expect(canShareDocument(member, projectSub)).toBe(true);
    expect(canViewFolder(user("manager"), projectSub)).toBe(true);
    expect(canShareDocument(user("manager"), projectSub)).toBe(false);
    expect(canRenameFolder(member, projectRoot)).toBe(false);
    expect(canRenameFolder(member, projectSub)).toBe(true);
  });

  it("keeps partner-level folders to admins and managers", () => {
    expect(canViewFolder(user("accountant"), supplierTop)).toBe(false);
    expect(canViewFolder(user("manager"), supplierTop)).toBe(true);
    expect(canCreateTopFolder(user("manager"), "supplier")).toBe(true);
    expect(canCreateTopFolder(user("employee"), "customer")).toBe(false);
  });

  it("stops subfolders at the depth limit", () => {
    expect(canCreateSubfolder(user("admin"), { ...hc, depth: 5 })).toBe(true);
    expect(canCreateSubfolder(user("admin"), { ...hc, depth: 6 })).toBe(false);
  });
});
