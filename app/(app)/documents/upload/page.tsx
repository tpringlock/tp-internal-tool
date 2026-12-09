import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { requireUser } from "@/lib/auth/dal";
import { canManageContent } from "@/lib/auth/roles";
import { createClient } from "@/lib/supabase/server";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert } from "@/components/ui/alert";
import {
  ADMIN_ZONE_NAME,
  canUploadToFolder,
  folderLabel,
  folderPath,
  indexFolders,
  isDocumentZone,
} from "@/lib/documents/folders";
import { loadAllFolders, loadFolderAccess } from "@/lib/documents/folders-server";
import { UploadForm, type UploadFolder } from "./upload-form";
import { ModuleEyebrow } from "@/components/page-title";

/**
 * Upload (C1 + C2): pick the folder, the type and the file. Only folders the
 * user may upload into are offered; the server checks again. `?folder=`
 * preselects a folder; `?client=` (and `?zone=`) the partner's only folder.
 */
export default async function UploadPage({
  searchParams,
}: {
  searchParams: Promise<{ folder?: string; client?: string; zone?: string }>;
}) {
  const sp = await searchParams;
  const user = await requireUser();
  const canManage = canManageContent(user.profile.role);
  const supabase = await createClient();
  const t = await getTranslations("Documents");
  const tf = await getTranslations("DocFolders");

  const [all, access] = await Promise.all([loadAllFolders(supabase), loadFolderAccess(supabase, user)]);
  const index = indexFolders(all);
  const zoneName = { admin: tf("zoneAdmin"), customer: tf("zoneCustomer"), supplier: tf("zoneSupplier") };

  const folders: UploadFolder[] = all
    .filter((f) => canUploadToFolder(access, f) && !f.projectArchived)
    .map((f) => {
      const path = folderPath(index, f.id);
      const top = path[0] ?? f;
      return {
        id: f.id,
        zone: f.zone,
        clientId: f.client_id,
        path: path.map(folderLabel).join(" › "),
        place: f.zone === "admin" ? zoneName.admin : `${zoneName[f.zone]} · ${f.clientName ?? ""}`,
        // Canonical name segments (lib/documents/folders.ts namingSegments).
        clientName: f.zone === "admin" ? ADMIN_ZONE_NAME : (f.clientName ?? ""),
        projectName: f.project_id ? (top.projectName ?? folderLabel(top)) : folderLabel(top),
      };
    })
    .sort((a, b) => a.place.localeCompare(b.place, "vi") || a.path.localeCompare(b.path, "vi"));

  // Preselect: ?folder=, else the partner's only folder in the zone.
  let defaultFolderId = folders.some((f) => f.id === sp.folder) ? sp.folder! : "";
  if (!defaultFolderId && sp.client) {
    const zone = isDocumentZone(sp.zone) ? sp.zone : null;
    const own = folders.filter((f) => f.clientId === sp.client && (!zone || f.zone === zone));
    if (own.length === 1) defaultFolderId = own[0].id;
  }

  // Content managers can create a customer project inline while uploading.
  let customers: { id: string; name: string }[] | undefined;
  if (canManage) {
    const { data } = await supabase.from("clients").select("id, name").eq("is_customer", true).order("name");
    customers = data ?? undefined;
  }
  const defaultClientId = customers?.some((c) => c.id === sp.client) && sp.zone !== "supplier" ? sp.client! : "";

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div>
        <Link href="/documents" className="text-sm text-slate-500 underline hover:text-slate-900">
          ← {t("title")}
        </Link>
        <ModuleEyebrow id="documents" className="mt-3" />
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">{t("uploadTitle")}</h1>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{t("guidelines")}</CardTitle>
        </CardHeader>
        <CardBody className="text-sm text-slate-600">
          <ul className="list-disc space-y-1 pl-5">
            <li>{t("guidelineSigned")}</li>
            <li>{t("guidelinePdf")}</li>
            <li>{t("guidelineProjects")}</li>
            <li>
              {t("guidelineNaming")}
              <span className="font-mono"> Tên khách hàng_Loại tài liệu_Dự án</span>.
            </li>
          </ul>
        </CardBody>
      </Card>

      <Card>
        <CardBody>
          {folders.length === 0 && !canManage ? (
            <Alert tone="info">{t("noActiveProjects")}</Alert>
          ) : (
            <UploadForm
              folders={folders}
              defaultFolderId={defaultFolderId}
              customers={customers}
              defaultClientId={defaultClientId}
            />
          )}
        </CardBody>
      </Card>
    </div>
  );
}
