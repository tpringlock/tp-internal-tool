import Link from "next/link";
import { FileTypeIcon } from "@/components/file-type-icon";
import { ArrowLeft } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { requireUser } from "@/lib/auth/dal";
import { createClient } from "@/lib/supabase/server";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import { Card, CardBody } from "@/components/ui/card";
import { Pagination } from "@/components/ui/pagination";
import { DOC_TYPES } from "@/lib/documents/constants";
import { formatBytes, formatDateTime } from "@/lib/format";
import type { DocType, DocumentZone } from "@/lib/db/types";
import { ADMIN_ZONE_NAME } from "@/lib/documents/folders";
import { ModuleEyebrow } from "@/components/page-title";

const PAGE_SIZE = 25;

interface DocRow {
  id: string;
  canonical_name: string;
  mime_type: string;
  doc_type: DocType;
  created_at: string;
  file_size: number;
  document_folders: {
    zone: DocumentZone;
    name: string | null;
    clients: { name: string } | null;
    projects: { name: string } | null;
  } | null;
  uploader: { full_name: string } | null;
}

export default async function DocumentsListPage({
  searchParams,
}: {
  searchParams: Promise<{
    project?: string;
    type?: string;
    q?: string;
    page?: string;
  }>;
}) {
  await requireUser();
  const { project = "", type = "", q = "", page = "1" } = await searchParams;
  const pageNum = Math.max(1, Number(page) || 1);
  const from = (pageNum - 1) * PAGE_SIZE;
  const supabase = await createClient();
  const t = await getTranslations("Documents");
  const dt = await getTranslations("DocTypes");

  let query = supabase
    .from("documents")
    .select(
      `id, canonical_name, doc_type, created_at, file_size, mime_type,
       document_folders ( zone, name, clients ( name ), projects ( name ) ),
       uploader:profiles!documents_uploaded_by_fkey ( full_name )`,
      { count: "exact" },
    )
    .order("created_at", { ascending: false })
    .range(from, from + PAGE_SIZE - 1);

  if (project) query = query.eq("project_id", project);
  if (type) query = query.eq("doc_type", type as DocType);
  if (q) query = query.ilike("canonical_name", `%${q}%`);

  // The project filter options and the page of documents are independent.
  const [{ data: projectOptions }, { data, count }] = await Promise.all([
    supabase.from("projects").select("id, name").order("name"),
    query,
  ]);
  const documents = (data ?? []) as unknown as DocRow[];
  const total = count ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const hrefForPage = (p: number) => {
    const sp = new URLSearchParams();
    if (project) sp.set("project", project);
    if (type) sp.set("type", type);
    if (q) sp.set("q", q);
    sp.set("page", String(p));
    return `/documents/list?${sp.toString()}`;
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <Link
            href="/documents"
            className="inline-flex items-center gap-1 text-sm text-slate-500 underline-offset-2 hover:text-slate-900 hover:underline"
          >
            <ArrowLeft className="h-4 w-4" />
            {t("backToFolders")}
          </Link>
          <ModuleEyebrow id="documents" className="mt-3" />
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            {t("title")}
          </h1>
          <p className="text-sm text-slate-500">{t("subtitle")}</p>
        </div>
        <Link href="/documents/upload">
          <Button>{t("uploadDocument")}</Button>
        </Link>
      </div>

      <Card>
        <CardBody>
          <form className="flex flex-wrap items-end gap-3" method="get">
            <div className="w-full sm:min-w-48 sm:flex-1">
              <label htmlFor="page-project" className="mb-1 block text-xs font-medium text-slate-500">
                {t("project")}
              </label>
              <Select id="page-project" name="project" defaultValue={project}>
                <option value="">{t("allProjects")}</option>
                {(projectOptions ?? []).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </Select>
            </div>
            <div className="w-full sm:min-w-48 sm:flex-1">
              <label htmlFor="page-type" className="mb-1 block text-xs font-medium text-slate-500">
                {t("type")}
              </label>
              <Select id="page-type" name="type" defaultValue={type}>
                <option value="">{t("allTypes")}</option>
                {DOC_TYPES.map((docType) => (
                  <option key={docType.value} value={docType.value}>
                    {dt(docType.value)}
                  </option>
                ))}
              </Select>
            </div>
            <div className="w-full sm:min-w-48 sm:flex-1">
              <label htmlFor="page-q" className="mb-1 block text-xs font-medium text-slate-500">
                {t("search")}
              </label>
              <Input id="page-q" name="q" defaultValue={q} placeholder={t("fileNamePlaceholder")} />
            </div>
            <Button type="submit" variant="secondary" className="w-full sm:w-auto">
              {t("filter")}
            </Button>
          </form>
        </CardBody>
      </Card>

      <Card>
        <CardBody className="overflow-x-auto p-0">
          {documents.length === 0 ? (
            <p className="px-5 py-6 text-sm text-slate-500">
              {t("noDocuments")}
            </p>
          ) : (
            <table className="responsive-table w-full text-sm">
              <thead>
                <tr className="border-b border-slate-100 text-left text-slate-500">
                  <th className="px-5 py-3 font-medium">{t("colName")}</th>
                  <th className="px-5 py-3 font-medium">{t("type")}</th>
                  <th className="px-5 py-3 font-medium">{t("project")}</th>
                  <th className="px-5 py-3 font-medium">{t("colUploadedBy")}</th>
                  <th className="px-5 py-3 font-medium">{t("colDate")}</th>
                  <th className="px-5 py-3" />
                </tr>
              </thead>
              <tbody>
                {documents.map((d) => (
                  <tr
                    key={d.id}
                    className="border-b border-slate-50 last:border-0"
                  >
                    <td data-label={t("colName")} className="px-5 py-3">
                      <Link
                        href={`/documents/${d.id}`}
                        className="inline-flex items-start gap-2 font-medium text-slate-900 underline-offset-2 hover:underline"
                      >
                        <FileTypeIcon mimeType={d.mime_type} className="mt-0.5" />
                        <span className="min-w-0 [overflow-wrap:anywhere]">{d.canonical_name}</span>
                      </Link>
                      <div className="text-xs text-slate-500">
                        {formatBytes(d.file_size)}
                      </div>
                    </td>
                    <td data-label={t("type")} className="px-5 py-3 text-slate-600">
                      {dt(d.doc_type)}
                    </td>
                    <td
                      data-label={t("project")}
                      className="px-5 py-3 text-slate-600"
                    >
                      {d.document_folders?.name ?? d.document_folders?.projects?.name ?? "—"}
                      <div className="text-xs text-slate-500">
                        {d.document_folders?.zone === "admin"
                          ? ADMIN_ZONE_NAME
                          : d.document_folders?.clients?.name}
                      </div>
                    </td>
                    <td
                      data-label={t("colUploadedBy")}
                      className="px-5 py-3 text-slate-600"
                    >
                      {d.uploader?.full_name ?? "—"}
                    </td>
                    <td
                      data-label={t("colDate")}
                      className="px-5 py-3 text-slate-600"
                    >
                      {formatDateTime(d.created_at)}
                    </td>
                    <td className="px-5 py-3 text-right">
                      <a
                        href={`/api/documents/${d.id}?dl=1`}
                        className="text-sm font-medium text-slate-700 underline hover:text-slate-900"
                      >
                        {t("download")}
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </CardBody>
      </Card>

      <Pagination
        page={pageNum}
        totalPages={totalPages}
        total={total}
        hrefForPage={hrefForPage}
      />
    </div>
  );
}
