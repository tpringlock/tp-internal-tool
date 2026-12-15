import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Download, FileSpreadsheet, Plus, Upload } from "lucide-react";
import { requirePartnerViewer } from "@/lib/auth/dal";
import { canEditPartners } from "@/lib/auth/roles";
import { createClient } from "@/lib/supabase/server";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Pagination } from "@/components/ui/pagination";
import { pageTitleClass } from "@/components/page-title";
import { cn } from "@/lib/utils";

const PAGE_SIZE = 50;
type RoleFilter = "" | "customer" | "supplier";
const RELATIONS = ["rents_to_tp", "rents_from_tp", "trades_with_tp"] as const;
type Relation = (typeof RELATIONS)[number];

const linkButton =
  "inline-flex h-9 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-sm font-medium text-slate-700 hover:border-primary hover:text-primary";

/** Partner catalogue (B2, 0050): customers and suppliers shared by Documents and Billing. */
export default async function PartnersPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; q?: string; role?: string; rel?: string }>;
}) {
  const user = await requirePartnerViewer();
  const canEdit = canEditPartners(user.profile.role);
  const sp = await searchParams;
  const pageNum = Math.max(1, Number(sp.page) || 1);
  const role: RoleFilter = sp.role === "customer" || sp.role === "supplier" ? sp.role : "";
  const rel = RELATIONS.find((r) => r === sp.rel) ?? null;
  const term = (sp.q ?? "").trim();
  const from = (pageNum - 1) * PAGE_SIZE;

  const supabase = await createClient();
  let query = supabase
    .from("clients")
    .select("id, code, name, tax_code, is_customer, is_supplier, rents_to_tp, rents_from_tp, trades_with_tp", {
      count: "exact",
    })
    .order("code")
    .range(from, from + PAGE_SIZE - 1);
  if (role === "customer") query = query.eq("is_customer", true);
  if (role === "supplier") query = query.eq("is_supplier", true);
  // A relation only exists on suppliers (0050 check), so it implies the supplier role.
  if (rel) query = query.eq(rel, true);
  if (term) {
    // Strip PostgREST or() delimiters so user input can't break the filter.
    const like = `%${term.replace(/[,()]/g, " ")}%`;
    query = query.or(`name.ilike.${like},code.ilike.${like},tax_code.ilike.${like},short_name.ilike.${like}`);
  }
  const { data, count } = await query;
  const partners = data ?? [];
  const total = count ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const hrefForPage = (p: number) => {
    const qs = new URLSearchParams();
    if (term) qs.set("q", term);
    if (role) qs.set("role", role);
    if (rel) qs.set("rel", rel);
    qs.set("page", String(p));
    return `/partners?${qs.toString()}`;
  };
  const t = await getTranslations("Partners");

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className={pageTitleClass}>{t("title")}</h1>
          <p className="mt-1.5 text-sm text-slate-500">{t("subtitle")}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a href="/api/partners/export" className={linkButton}>
            <Download className="h-4 w-4" aria-hidden />
            {t("export")}
          </a>
          <a href="/api/partners/template" className={linkButton}>
            <FileSpreadsheet className="h-4 w-4" aria-hidden />
            {t("template")}
          </a>
          {canEdit && (
            <>
              <Link href="/partners/import" className={linkButton}>
                <Upload className="h-4 w-4" aria-hidden />
                {t("import")}
              </Link>
              <Link
                href="/partners/new"
                className="inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-3 text-sm font-medium text-white hover:bg-primary-hover"
              >
                <Plus className="h-4 w-4" aria-hidden />
                {t("add")}
              </Link>
            </>
          )}
        </div>
      </div>

      <Card>
        <CardBody>
          <form className="flex flex-wrap items-end gap-3" method="get">
            <div className="w-full sm:min-w-48 sm:flex-1">
              <label htmlFor="partner-search" className="mb-1 block text-xs font-medium text-slate-500">
                {t("search")}
              </label>
              <Input id="partner-search" name="q" defaultValue={term} placeholder={t("searchPlaceholder")} />
            </div>
            <div className="w-full sm:w-48">
              <label htmlFor="partner-role" className="mb-1 block text-xs font-medium text-slate-500">
                {t("roleFilter")}
              </label>
              <Select id="partner-role" name="role" defaultValue={role}>
                <option value="">{t("roleAll")}</option>
                <option value="customer">{t("roleCustomer")}</option>
                <option value="supplier">{t("roleSupplier")}</option>
              </Select>
            </div>
            <div className="w-full sm:w-48">
              <label htmlFor="partner-rel" className="mb-1 block text-xs font-medium text-slate-500">
                {t("relationFilter")}
              </label>
              <Select id="partner-rel" name="rel" defaultValue={rel ?? ""}>
                <option value="">{t("roleAll")}</option>
                {RELATIONS.map((r) => (
                  <option key={r} value={r}>
                    {t(`fields.${r}`)}
                  </option>
                ))}
              </Select>
            </div>
            <Button type="submit" variant="secondary" className="w-full sm:w-auto">
              {t("filter")}
            </Button>
          </form>
        </CardBody>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t("count", { count: total })}</CardTitle>
        </CardHeader>
        <CardBody className="p-0">
          {partners.length === 0 ? (
            <p className="px-5 py-6 text-sm text-slate-500">
              {term || role || rel ? t("noMatch") : t("empty")}{" "}
              {(term || role || rel) && (
                <Link href="/partners" className="font-medium text-primary underline hover:text-primary-hover">
                  {t("clearFilter")}
                </Link>
              )}
            </p>
          ) : (
            <table className="responsive-table w-full text-sm">
              <thead>
                <tr className="border-b border-slate-100 text-left text-slate-500">
                  <th className="px-5 py-3 font-medium">{t("fields.code")}</th>
                  <th className="px-5 py-3 font-medium">{t("fields.name")}</th>
                  <th className="px-5 py-3 font-medium">{t("fields.tax_code")}</th>
                  <th className="px-5 py-3 font-medium">{t("role")}</th>
                </tr>
              </thead>
              <tbody>
                {partners.map((p) => (
                  <tr key={p.id} className="border-b border-slate-50 last:border-0">
                    <td data-label={t("fields.code")} className="px-5 py-3 font-mono text-slate-700">
                      <Link href={`/partners/${p.id}`} className="hover:text-primary hover:underline">
                        {p.code}
                      </Link>
                    </td>
                    <td data-label={t("fields.name")} title={p.name} className="px-5 py-3 md:max-w-md md:truncate">
                      <Link href={`/partners/${p.id}`} className="font-medium text-slate-900 hover:text-primary">
                        {p.name}
                      </Link>
                    </td>
                    <td data-label={t("fields.tax_code")} className="px-5 py-3 font-mono text-slate-600">
                      {p.tax_code ?? "—"}
                    </td>
                    <td data-label={t("role")} className="px-5 py-3">
                      <span className="flex flex-wrap gap-1">
                        {p.is_customer && <RoleBadge label={t("roleCustomer")} />}
                        {p.is_supplier && <RoleBadge label={t("roleSupplier")} supplier />}
                      </span>
                      {p.is_supplier && RELATIONS.some((r) => p[r]) && (
                        <span className="mt-1 block text-xs text-slate-500">
                          {RELATIONS.filter((r: Relation) => p[r])
                            .map((r) => t(`fields.${r}`))
                            .join(" · ")}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </CardBody>
      </Card>

      <Pagination page={pageNum} totalPages={totalPages} total={total} hrefForPage={hrefForPage} />
    </div>
  );
}

function RoleBadge({ label, supplier = false }: { label: string; supplier?: boolean }) {
  return (
    <span
      className={cn(
        "rounded-full px-2 py-0.5 text-xs font-medium",
        supplier ? "bg-amber-50 text-amber-800" : "bg-sky-50 text-sky-800",
      )}
    >
      {label}
    </span>
  );
}
