"use client";

import * as React from "react";
import Link from "next/link";
import { CheckCircle2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { createFeedback } from "@/app/actions/feedback";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input, Select, Textarea } from "@/components/ui/input";
import { useActionFailureMessage } from "@/components/ui/use-form-action";
import { FEEDBACK_KINDS, FEEDBACK_MODULES, MAX_IMAGES, TEXT_MAX, TITLE_MAX, moduleForPath } from "@/lib/feedback/feedback";
import type { FeedbackKind, FeedbackModule } from "@/lib/db/types";
import { cn } from "@/lib/utils";
import { ImagePicker, addImages, imageFilesOf, type PickedImage } from "./image-picker";
import { uploadFeedbackImages } from "./upload-images";

type Errors = Partial<Record<"kind" | "title" | "description" | "module", string[]>>;

/** Page the dialog was opened on (path + query), read once when it mounts. */
function currentPage(): string {
  return window.location.pathname + window.location.search;
}

function browserContext() {
  return {
    userAgent: navigator.userAgent,
    viewport: `${window.innerWidth}x${window.innerHeight}`,
    screen: `${window.screen.width}x${window.screen.height}@${window.devicePixelRatio}`,
    language: navigator.language,
  };
}

/**
 * The "Gửi góp ý / báo lỗi" form (F1). Mounted only while the dialog is open
 * (Dialog renders its children only then), so reading window here is safe.
 */
export function FeedbackForm({ onClose }: { onClose: () => void }) {
  const t = useTranslations("Feedback");
  const failureMessage = useActionFailureMessage();
  const [page] = React.useState(currentPage);
  const [kind, setKind] = React.useState<FeedbackKind>("bug");
  const [moduleId, setModuleId] = React.useState<FeedbackModule>(() => moduleForPath(page));
  const [includePage, setIncludePage] = React.useState(true);
  const [images, setImages] = React.useState<PickedImage[]>([]);
  const [imageError, setImageError] = React.useState<string | null>(null);
  const [errors, setErrors] = React.useState<Errors>({});
  const [error, setError] = React.useState<string | null>(null);
  const [pending, setPending] = React.useState(false);
  const [sent, setSent] = React.useState<{ id: string; number: number; failed: number } | null>(null);

  function onImageError(key: "errImageType" | "errImageSize" | "errImages" | null) {
    setImageError(key ? t(key, { max: MAX_IMAGES }) : null);
  }

  function onPaste(e: React.ClipboardEvent<HTMLFormElement>) {
    const files = imageFilesOf(e.clipboardData);
    if (files.length === 0 || pending) return;
    e.preventDefault();
    const { next, error: key } = addImages(images, files);
    onImageError(key);
    setImages(next);
  }

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const fd = new FormData(e.currentTarget);
    setPending(true);
    setError(null);
    setErrors({});
    try {
      const result = await createFeedback({
        kind,
        title: String(fd.get("title") ?? ""),
        description: String(fd.get("description") ?? ""),
        module: moduleId,
        page: includePage ? page : null,
        context: browserContext(),
      });
      if (!result.id || result.number === undefined) {
        setErrors((result.fieldErrors ?? {}) as Errors);
        setError(result.error ?? null);
        return;
      }
      const { failed } = await uploadFeedbackImages(
        result.id,
        null,
        images.map((i) => i.file),
      );
      setSent({ id: result.id, number: result.number, failed });
    } catch (err) {
      setError(failureMessage(err));
    } finally {
      setPending(false);
    }
  }

  if (sent) {
    return (
      <div className="space-y-4">
        <div className="flex items-start gap-3 rounded-lg bg-green-50 px-4 py-3 text-green-800">
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
          <div>
            <p role="status" className="font-semibold">
              {t("sent", { number: sent.number })}
            </p>
            <p className="text-sm">{t("sentHint")}</p>
          </div>
        </div>
        {sent.failed > 0 && <Alert tone="error">{t("imagesFailed", { count: sent.failed })}</Alert>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            {t("close")}
          </Button>
          <Link
            href={`/feedback/${sent.id}`}
            onClick={onClose}
            className="inline-flex h-10 items-center rounded-md bg-primary px-4 text-sm font-medium text-white hover:bg-primary-hover"
          >
            {t("viewTicket")}
          </Link>
        </div>
      </div>
    );
  }

  const isBug = kind === "bug";
  return (
    <form onSubmit={onSubmit} onPaste={onPaste} noValidate className="space-y-4">
      {error && <Alert tone="error">{error}</Alert>}

      <fieldset>
        <legend className="mb-1.5 text-sm font-medium text-slate-700">{t("kind")}</legend>
        <div className="grid grid-cols-3 gap-1 rounded-lg bg-slate-100 p-1">
          {FEEDBACK_KINDS.map((k) => (
            <label
              key={k}
              className={cn(
                "flex cursor-pointer items-center justify-center rounded-md px-2 py-1.5 text-center text-sm font-medium has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-primary",
                kind === k ? "bg-white text-primary shadow-sm" : "text-slate-600 hover:text-slate-900",
              )}
            >
              <input
                type="radio"
                name="kind"
                value={k}
                checked={kind === k}
                onChange={() => setKind(k)}
                className="sr-only"
              />
              {t(`kind_${k}`)}
            </label>
          ))}
        </div>
      </fieldset>

      <Field label={t("title")} error={errors.title?.[0]}>
        <Input
          name="title"
          required
          maxLength={TITLE_MAX}
          placeholder={isBug ? t("titlePlaceholderBug") : t("titlePlaceholder")}
          disabled={pending}
        />
      </Field>

      <Field label={t("description")} error={errors.description?.[0]}>
        <Textarea
          name="description"
          rows={5}
          maxLength={TEXT_MAX}
          placeholder={isBug ? t("descriptionPlaceholderBug") : t("descriptionPlaceholder")}
          disabled={pending}
        />
      </Field>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("module")} error={errors.module?.[0]}>
          <Select
            name="module"
            value={moduleId}
            onChange={(e) => setModuleId(e.currentTarget.value as FeedbackModule)}
            disabled={pending}
          >
            {FEEDBACK_MODULES.map((m) => (
              <option key={m} value={m}>
                {t(`module_${m}`)}
              </option>
            ))}
          </Select>
        </Field>
        <div className="min-w-0">
          <label className="flex items-center gap-2 text-sm font-medium text-slate-700 sm:mt-7">
            <input
              type="checkbox"
              checked={includePage}
              onChange={(e) => setIncludePage(e.currentTarget.checked)}
              disabled={pending}
              className="h-4 w-4 rounded border-slate-300 text-primary"
            />
            {t("includePage")}
          </label>
          <p className={cn("mt-1 truncate font-mono text-xs", includePage ? "text-slate-500" : "text-slate-300 line-through")} title={page}>
            {page}
          </p>
        </div>
      </div>

      <div>
        <p className="mb-1.5 text-sm font-medium text-slate-700">{t("images")}</p>
        <ImagePicker
          images={images}
          onChange={setImages}
          error={imageError}
          onError={onImageError}
          disabled={pending}
        />
      </div>

      <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
        <Button variant="secondary" onClick={onClose} disabled={pending}>
          {t("cancel")}
        </Button>
        <Button type="submit" loading={pending}>
          {pending ? t("sending") : t("send")}
        </Button>
      </div>
    </form>
  );
}
