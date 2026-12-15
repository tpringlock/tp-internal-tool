"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import {
  assignFeedback,
  commentFeedback,
  deleteFeedback,
  markFeedbackSeen,
  setFeedbackStatus,
} from "@/app/actions/feedback";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Select, Textarea } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { useActionFailureMessage, useFormAction } from "@/components/ui/use-form-action";
import { ImagePicker, addImages, imageFilesOf, type PickedImage } from "@/components/feedback/image-picker";
import { uploadFeedbackImages } from "@/components/feedback/upload-images";
import { FEEDBACK_STATUSES, MAX_IMAGES, TEXT_MAX } from "@/lib/feedback/feedback";
import type { FeedbackStatus } from "@/lib/db/types";
import type { FormState } from "@/app/actions/auth";

/** Clears the creator's "Có cập nhật" dot once the ticket is on screen. */
export function MarkSeen({ id }: { id: string }) {
  React.useEffect(() => {
    void markFeedbackSeen(id);
  }, [id]);
  return null;
}

function useSuccessToast(state: FormState) {
  const { toast } = useToast();
  React.useEffect(() => {
    if (state.success) toast(state.success, { tone: "success" });
    if (state.error) toast(state.error, { tone: "error" });
  }, [state, toast]);
}

/** Status select: the handler and admins (trigger feedback_tickets_guard). */
export function StatusForm({ id, status }: { id: string; status: FeedbackStatus }) {
  const t = useTranslations("Feedback");
  const [state, formProps, pending] = useFormAction(setFeedbackStatus, {});
  useSuccessToast(state);
  return (
    <form {...formProps} className="space-y-1.5">
      <input type="hidden" name="id" value={id} />
      <label htmlFor="feedback-status" className="block text-sm font-medium text-slate-700">
        {t("status")}
      </label>
      <div className="flex gap-2">
        <Select id="feedback-status" name="status" defaultValue={status} key={status} disabled={pending}>
          {FEEDBACK_STATUSES.map((s) => (
            <option key={s} value={s}>
              {t(`status_${s}`)}
            </option>
          ))}
        </Select>
        <Button type="submit" variant="secondary" loading={pending}>
          {t("save")}
        </Button>
      </div>
    </form>
  );
}

/** Handler select: admins only. Any active account may handle a ticket. */
export function AssignForm({
  id,
  assigneeId,
  people,
}: {
  id: string;
  assigneeId: string | null;
  people: { id: string; full_name: string }[];
}) {
  const t = useTranslations("Feedback");
  const [state, formProps, pending] = useFormAction(assignFeedback, {});
  useSuccessToast(state);
  return (
    <form {...formProps} className="space-y-1.5">
      <input type="hidden" name="id" value={id} />
      <label htmlFor="feedback-assignee" className="block text-sm font-medium text-slate-700">
        {t("assignee")}
      </label>
      <div className="flex gap-2">
        <Select
          id="feedback-assignee"
          name="assignee_id"
          defaultValue={assigneeId ?? ""}
          key={assigneeId ?? ""}
          disabled={pending}
        >
          <option value="">{t("noAssignee")}</option>
          {people.map((p) => (
            <option key={p.id} value={p.id}>
              {p.full_name}
            </option>
          ))}
        </Select>
        <Button type="submit" variant="secondary" loading={pending}>
          {t("save")}
        </Button>
      </div>
    </form>
  );
}

/** Delete with confirmation: admins only. */
export function DeleteTicket({ id, number }: { id: string; number: number }) {
  const t = useTranslations("Feedback");
  const [open, setOpen] = React.useState(false);
  const [pending, startTransition] = React.useTransition();
  return (
    <>
      <Button variant="ghost" size="sm" onClick={() => setOpen(true)} className="text-red-600 hover:bg-red-600">
        <Trash2 className="h-4 w-4" aria-hidden />
        {t("deleteTicket")}
      </Button>
      <Dialog open={open} onClose={() => setOpen(false)} title={t("deleteTicket")}>
        <p className="text-sm text-slate-700">{t("deleteConfirm", { number })}</p>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setOpen(false)} disabled={pending}>
            {t("cancel")}
          </Button>
          <Button
            variant="danger"
            loading={pending}
            onClick={() => {
              const fd = new FormData();
              fd.set("id", id);
              startTransition(() => deleteFeedback(fd));
            }}
          >
            {t("deleteTicket")}
          </Button>
        </div>
      </Dialog>
    </>
  );
}

/** Reply box with up to MAX_IMAGES screenshots (paste, drop or pick). */
export function CommentForm({ ticketId }: { ticketId: string }) {
  const t = useTranslations("Feedback");
  const router = useRouter();
  const failureMessage = useActionFailureMessage();
  const [body, setBody] = React.useState("");
  const [images, setImages] = React.useState<PickedImage[]>([]);
  const [imageError, setImageError] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [pending, setPending] = React.useState(false);

  function onImageError(key: "errImageType" | "errImageSize" | "errImages" | null) {
    setImageError(key ? t(key, { max: MAX_IMAGES }) : null);
  }

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    setPending(true);
    setError(null);
    try {
      const result = await commentFeedback({ ticketId, body });
      if (!result.id) {
        setError(result.fieldErrors?.body?.[0] ?? result.error ?? t("errSaveFailed"));
        return;
      }
      const { failed } = await uploadFeedbackImages(
        ticketId,
        result.id,
        images.map((i) => i.file),
      );
      images.forEach((i) => URL.revokeObjectURL(i.url));
      setImages([]);
      setBody("");
      if (failed > 0) setError(t("imagesFailed", { count: failed }));
      router.refresh();
    } catch (err) {
      setError(failureMessage(err));
    } finally {
      setPending(false);
    }
  }

  return (
    <form
      onSubmit={onSubmit}
      onPaste={(e) => {
        const files = imageFilesOf(e.clipboardData);
        if (files.length === 0 || pending) return;
        e.preventDefault();
        const { next, error: key } = addImages(images, files);
        onImageError(key);
        setImages(next);
      }}
      noValidate
      className="space-y-3"
    >
      {error && <Alert tone="error">{error}</Alert>}
      <label htmlFor="feedback-comment" className="sr-only">
        {t("comment")}
      </label>
      <Textarea
        id="feedback-comment"
        rows={3}
        maxLength={TEXT_MAX}
        value={body}
        onChange={(e) => setBody(e.currentTarget.value)}
        placeholder={t("commentPlaceholder")}
        disabled={pending}
      />
      <ImagePicker images={images} onChange={setImages} error={imageError} onError={onImageError} disabled={pending} />
      <div className="flex justify-end">
        <Button type="submit" loading={pending} disabled={!body.trim()}>
          {t("sendComment")}
        </Button>
      </div>
    </form>
  );
}
