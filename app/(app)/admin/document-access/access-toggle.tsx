"use client";

import { useTranslations } from "next-intl";
import { setAdminZoneUploader } from "@/app/actions/document-folders";
import type { FormState } from "@/app/actions/auth";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { useFormAction } from "@/components/ui/use-form-action";

/** Grant / withdraw the Hành chính upload right of one user. */
export function AccessToggle({ userId, name, granted }: { userId: string; name: string; granted: boolean }) {
  const t = useTranslations("DocAccess");
  const { toast } = useToast();
  const [, formProps, pending] = useFormAction<FormState>(setAdminZoneUploader, {}, {
    onResult: (result) => {
      if (result.success) toast(result.success, { tone: "success" });
      if (result.error) toast(result.error, { tone: "error" });
    },
  });
  return (
    <form {...formProps} className="flex flex-wrap items-center gap-3">
      <input type="hidden" name="user_id" value={userId} />
      <input type="hidden" name="grant" value={granted ? "off" : "on"} />
      <span className={granted ? "font-medium text-emerald-700" : "text-slate-500"}>
        {granted ? t("statusGranted") : t("statusNone")}
      </span>
      <Button
        type="submit"
        size="sm"
        variant={granted ? "secondary" : "primary"}
        loading={pending}
        aria-label={granted ? t("revokeFor", { name }) : t("grantFor", { name })}
      >
        {granted ? t("revoke") : t("grant")}
      </Button>
    </form>
  );
}
