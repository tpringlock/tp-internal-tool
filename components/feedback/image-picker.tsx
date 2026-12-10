"use client";

import * as React from "react";
import { ImagePlus, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { MAX_IMAGES, checkImage } from "@/lib/feedback/feedback";
import { cn } from "@/lib/utils";

export interface PickedImage {
  id: string;
  file: File;
  url: string;
}

/** Image files out of a paste or drop (screenshots come in as files). */
export function imageFilesOf(data: DataTransfer | null): File[] {
  if (!data) return [];
  return [...data.files].filter((f) => f.type.startsWith("image/"));
}

/**
 * Add pasted / dropped / picked screenshots to the list, checking type, size
 * and the limit. Returns the new list and an error key for what was refused.
 */
export function addImages(
  current: PickedImage[],
  files: File[],
): { next: PickedImage[]; error: "errImageType" | "errImageSize" | "errImages" | null } {
  let error: "errImageType" | "errImageSize" | "errImages" | null = null;
  const next = [...current];
  for (const file of files) {
    const check = checkImage(file);
    if (!check.ok) {
      error = check.reason === "size" ? "errImageSize" : "errImageType";
      continue;
    }
    if (next.length >= MAX_IMAGES) {
      error = "errImages";
      break;
    }
    next.push({ id: crypto.randomUUID(), file, url: URL.createObjectURL(file) });
  }
  return { next, error };
}

/**
 * Screenshot list with thumbnails, a drop zone and a file button. Pasting is
 * handled by the parent form (onPaste anywhere in it) through addImages.
 */
export function ImagePicker({
  images,
  onChange,
  error,
  onError,
  disabled,
}: {
  images: PickedImage[];
  onChange: (next: PickedImage[]) => void;
  error: string | null;
  onError: (key: "errImageType" | "errImageSize" | "errImages" | null) => void;
  disabled?: boolean;
}) {
  const t = useTranslations("Feedback");
  const inputRef = React.useRef<HTMLInputElement>(null);
  const [over, setOver] = React.useState(false);
  const hintId = React.useId();

  // Release the preview URLs when the picker goes away.
  const latest = React.useRef(images);
  React.useEffect(() => {
    latest.current = images;
  });
  React.useEffect(() => () => latest.current.forEach((i) => URL.revokeObjectURL(i.url)), []);

  function add(files: File[]) {
    const { next, error: key } = addImages(images, files);
    onError(key);
    if (next.length !== images.length) onChange(next);
  }

  function remove(id: string) {
    const gone = images.find((i) => i.id === id);
    if (gone) URL.revokeObjectURL(gone.url);
    onError(null);
    onChange(images.filter((i) => i.id !== id));
  }

  return (
    <div className="space-y-2">
      <div
        onDragOver={(e) => {
          if (disabled) return;
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          if (!disabled) add(imageFilesOf(e.dataTransfer));
        }}
        className={cn(
          "flex flex-wrap items-center gap-2 rounded-lg border border-dashed px-3 py-3 text-sm text-slate-500",
          over ? "border-primary bg-primary/5" : "border-slate-300",
        )}
      >
        <span>{t("dropImages")}</span>
        <button
          type="button"
          disabled={disabled || images.length >= MAX_IMAGES}
          onClick={() => inputRef.current?.click()}
          aria-describedby={hintId}
          className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1 font-medium text-slate-700 hover:border-primary hover:text-primary disabled:cursor-not-allowed disabled:opacity-50"
        >
          <ImagePlus className="h-4 w-4" aria-hidden />
          {t("pickImages")}
        </button>
        <input
          ref={inputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          multiple
          hidden
          onChange={(e) => {
            add([...(e.currentTarget.files ?? [])]);
            e.currentTarget.value = "";
          }}
        />
      </div>
      <p id={hintId} className="text-xs text-slate-500">
        {t("imagesHint", { max: MAX_IMAGES })}
      </p>
      {error && (
        <p role="alert" className="text-xs font-medium text-red-600">
          {error}
        </p>
      )}
      {images.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {images.map((img) => (
            <li key={img.id} className="relative">
              {/* Local preview of a picked file (object URL). */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={img.url}
                alt={img.file.name}
                className="h-20 w-28 rounded-md border border-slate-200 object-cover"
              />
              <button
                type="button"
                onClick={() => remove(img.id)}
                disabled={disabled}
                aria-label={t("removeImage", { name: img.file.name })}
                className="absolute -right-2 -top-2 flex h-6 w-6 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 shadow-sm hover:text-red-600"
              >
                <X className="h-3.5 w-3.5" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
