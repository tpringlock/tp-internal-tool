"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { revokeFolderShareLink } from "@/app/actions/folder-shares";
import { revokeShareBundle } from "@/app/actions/share-bundles";
import { revokeShareLink } from "@/app/actions/shares";
import { ActionForm } from "@/components/ui/action-form";
import { Button } from "@/components/ui/button";

const REVOKE = { file: revokeShareLink, folder: revokeFolderShareLink, bundle: revokeShareBundle } as const;

/** Copy the short link and revoke it (admin list of every share link, C4 + C6). */
export function ShareRowActions({
  kind,
  id,
  url,
  active,
  entityId,
}: {
  kind: keyof typeof REVOKE;
  id: string;
  url: string;
  active: boolean;
  /** Document (file link) or partner (folder link): the revoke action revalidates its page. */
  entityId: string | null;
}) {
  const t = useTranslations("Shares");
  const [copied, setCopied] = useState(false);
  if (!active) return null;
  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      <Button
        variant="secondary"
        size="sm"
        onClick={async () => {
          await navigator.clipboard.writeText(url);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        }}
      >
        {copied ? t("copied") : t("copy")}
      </Button>
      <ActionForm action={REVOKE[kind]}>
        <input type="hidden" name="id" value={id} />
        {kind === "file" && entityId && <input type="hidden" name="document_id" value={entityId} />}
        {kind === "folder" && entityId && <input type="hidden" name="client_id" value={entityId} />}
        <Button type="submit" variant="danger" size="sm">
          {t("revoke")}
        </Button>
      </ActionForm>
    </div>
  );
}
