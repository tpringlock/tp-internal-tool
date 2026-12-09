"use client";

import { useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Pencil, Plus } from "lucide-react";
import { deleteProjects } from "@/app/actions/projects";
import { savePartnerSite } from "@/app/actions/partners";
import type { FormState } from "@/app/actions/auth";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input, Select } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { useFormAction } from "@/components/ui/use-form-action";
import { DeleteProjectButton } from "@/app/(app)/admin/projects/delete-project-button";

export interface PartnerSiteContract {
  id: string;
  code: string;
  contract_no: string;
  active: boolean;
}

export interface PartnerSite {
  id: string;
  name: string;
  code: string;
  status: "active" | "archived";
  address: string | null;
  /** Billing contracts linked to the site (B4); empty when the viewer cannot see billing. */
  contracts: PartnerSiteContract[];
}

/**
 * Construction sites (projects) of a partner, B4: address, status and the
 * billing contracts linked to each. Editors (admin, manager, accountant) add
 * and edit sites here; content managers also get the admin project page
 * (members, documents); admins delete, one by one or in a batch.
 */
export function PartnerSites({
  partnerId,
  sites,
  canEdit,
  canManage,
  canDelete,
  showContracts,
}: {
  partnerId: string;
  sites: PartnerSite[];
  canEdit: boolean;
  canManage: boolean;
  canDelete: boolean;
  showContracts: boolean;
}) {
  const t = useTranslations("Partners");
  const ta = useTranslations("Admin");
  const { toast } = useToast();
  const [editing, setEditing] = useState<PartnerSite | "new" | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [confirming, setConfirming] = useState(false);
  const [, deleteProps, deleting] = useFormAction<FormState>(deleteProjects, {}, {
    onResult: (result) => {
      if (result.success || result.error) {
        setConfirming(false);
        setSelected(new Set());
      }
      if (result.success) toast(result.success, { tone: "success" });
      if (result.error) toast(result.error, { tone: "error" });
    },
  });

  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <div>
      {canEdit && (
        <div className="border-b border-slate-100 px-5 py-3">
          <Button size="sm" variant="secondary" onClick={() => setEditing("new")}>
            <Plus className="h-4 w-4" aria-hidden />
            {t("addSite")}
          </Button>
        </div>
      )}

      {sites.length === 0 ? (
        <p className="px-5 py-4 text-sm text-slate-500">{t("noProjects")}</p>
      ) : (
        <table className="responsive-table w-full text-sm">
          <thead>
            <tr className="border-b border-slate-100 text-left text-slate-500">
              {canDelete && (
                <th className="w-10 px-5 py-3">
                  <input
                    type="checkbox"
                    aria-label={ta("selectAllProjects")}
                    checked={selected.size === sites.length}
                    onChange={() => setSelected(selected.size === sites.length ? new Set() : new Set(sites.map((s) => s.id)))}
                    className="h-4 w-4 accent-red-600"
                  />
                </th>
              )}
              <th className="px-5 py-3 font-medium">{t("siteName")}</th>
              <th className="px-5 py-3 font-medium">{t("siteCode")}</th>
              <th className="px-5 py-3 font-medium">{t("siteStatus")}</th>
              {showContracts && <th className="px-5 py-3 font-medium">{t("siteContracts")}</th>}
              <th className="px-5 py-3" />
            </tr>
          </thead>
          <tbody>
            {sites.map((s) => (
              <tr key={s.id} className="border-b border-slate-50 align-top last:border-0">
                {canDelete && (
                  <td className="px-5 py-3">
                    <input
                      type="checkbox"
                      aria-label={s.name}
                      checked={selected.has(s.id)}
                      onChange={() => toggle(s.id)}
                      className="h-4 w-4 accent-red-600"
                    />
                  </td>
                )}
                <td data-label={t("siteName")} className="min-w-0 px-5 py-3">
                  <span className="font-medium text-slate-900">{s.name}</span>
                  {s.address && <span className="block break-words text-xs text-slate-500">{s.address}</span>}
                </td>
                <td data-label={t("siteCode")} className="px-5 py-3 font-mono text-xs text-slate-600">
                  {s.code}
                </td>
                <td data-label={t("siteStatus")} className="px-5 py-3">
                  {s.status === "active" ? (
                    <span className="text-green-700">{t("siteActive")}</span>
                  ) : (
                    <span className="text-slate-500">{t("siteArchived")}</span>
                  )}
                </td>
                {showContracts && (
                  <td data-label={t("siteContracts")} className="px-5 py-3">
                    {s.contracts.length === 0 ? (
                      <span className="text-slate-400">—</span>
                    ) : (
                      <ul className="space-y-0.5">
                        {s.contracts.map((c) => (
                          <li key={c.id}>
                            <Link href={`/billing/contracts/${c.id}`} className="font-mono text-xs text-primary hover:underline">
                              {c.code}
                            </Link>
                            {(c.contract_no || !c.active) && (
                              <span className="text-xs text-slate-500">
                                {c.contract_no ? ` · ${c.contract_no}` : ""}
                                {c.active ? "" : ` · ${t("inactive")}`}
                              </span>
                            )}
                          </li>
                        ))}
                      </ul>
                    )}
                  </td>
                )}
                <td className="px-5 py-3 text-right">
                  <div className="flex items-center justify-end gap-3">
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => setEditing(s)}
                        className="inline-flex items-center gap-1 text-sm font-medium text-slate-700 underline hover:text-slate-900"
                      >
                        <Pencil className="h-3.5 w-3.5" aria-hidden />
                        {t("editSite")}
                      </button>
                    )}
                    {canManage && (
                      <Link
                        href={`/admin/projects/${s.id}`}
                        className="text-sm font-medium text-slate-700 underline hover:text-slate-900"
                      >
                        {ta("manage")}
                      </Link>
                    )}
                    {canDelete && <DeleteProjectButton projectId={s.id} projectName={s.name} />}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {canDelete && sites.length > 0 && (
        <div className="border-t border-slate-100 px-5 py-3">
          <Button variant="danger" size="sm" disabled={selected.size === 0} onClick={() => setConfirming(true)}>
            {ta("deleteSelected", { count: selected.size })}
          </Button>
        </div>
      )}

      <Dialog open={confirming} onClose={() => setConfirming(false)} title={ta("deleteSelected", { count: selected.size })}>
        <p className="text-sm text-slate-600">{ta("confirmDeleteProjectsBody", { count: selected.size })}</p>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="secondary" size="sm" onClick={() => setConfirming(false)}>
            {ta("cancel")}
          </Button>
          <form {...deleteProps}>
            {[...selected].map((id) => (
              <input key={id} type="hidden" name="ids" value={id} />
            ))}
            <Button variant="danger" size="sm" type="submit" loading={deleting}>
              {ta("confirmDelete")}
            </Button>
          </form>
        </div>
      </Dialog>

      <Dialog
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={editing === "new" ? t("addSite") : t("editSite")}
      >
        {editing !== null && (
          <SiteForm
            partnerId={partnerId}
            site={editing === "new" ? null : editing}
            onSaved={(message) => {
              setEditing(null);
              toast(message, { tone: "success" });
            }}
          />
        )}
      </Dialog>
    </div>
  );
}

function SiteForm({
  partnerId,
  site,
  onSaved,
}: {
  partnerId: string;
  site: PartnerSite | null;
  onSaved: (message: string) => void;
}) {
  const t = useTranslations("Partners");
  const [state, formProps, pending] = useFormAction<FormState>(savePartnerSite, {}, {
    onResult: (result) => {
      if (result.success) onSaved(result.success);
    },
  });
  const err = (f: string) => state.fieldErrors?.[f]?.[0];

  return (
    <form {...formProps} className="space-y-4">
      {site && <input type="hidden" name="id" value={site.id} />}
      <input type="hidden" name="client_id" value={partnerId} />
      {state.error && <Alert tone="error">{state.error}</Alert>}
      <Field label={t("siteName")} htmlFor="site_name" error={err("name")}>
        <Input id="site_name" name="name" defaultValue={site?.name} required maxLength={120} />
      </Field>
      <Field label={t("siteCode")} htmlFor="site_code" error={err("code")} hint={t("siteCodeHint")}>
        <Input id="site_code" name="code" defaultValue={site?.code} required maxLength={20} className="font-mono uppercase" />
      </Field>
      <Field label={t("siteAddress")} htmlFor="site_address" error={err("address")}>
        <Input id="site_address" name="address" defaultValue={site?.address ?? ""} maxLength={500} />
      </Field>
      <Field label={t("siteStatus")} htmlFor="site_status" error={err("status")}>
        <Select id="site_status" name="status" defaultValue={site?.status ?? "active"}>
          <option value="active">{t("siteActive")}</option>
          <option value="archived">{t("siteArchived")}</option>
        </Select>
      </Field>
      <div className="flex justify-end">
        <Button type="submit" loading={pending}>
          {site ? t("save") : t("addSite")}
        </Button>
      </div>
    </form>
  );
}
