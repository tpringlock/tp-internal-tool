import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { getTranslations } from "next-intl/server";
import { heroIndex } from "@/lib/documents/share-code";
import { BRAND_BLUE, BRAND_NAVY } from "@/lib/documents/share-brand";
import { resolveShare } from "@/lib/documents/share-resolve";
import { shareDisplayName } from "@/lib/documents/share-metadata";
import { formatBytes } from "@/lib/format";

// Preview picture of a short link in Zalo / Facebook (C4). Built per request:
// a revoked link must stop showing its file name. Not logged.
export const dynamic = "force-dynamic";
export const alt = "Ringlock TP";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

// Files read at runtime; next.config.ts lists them in outputFileTracingIncludes,
// so the dynamic path is kept out of Turbopack's file tracing.
const file = (...p: string[]) => readFile(join(/*turbopackIgnore: true*/ process.cwd(), ...p));
const dataUrl = (buf: Buffer, mime: string) => `data:${mime};base64,${buf.toString("base64")}`;

/** At most ~3 lines at 44px in 608px; longer names end with "…". */
function clip(text: string, max = 66): string {
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

export default async function Image({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const [share, t, regular, bold, logo] = await Promise.all([
    resolveShare("code", code),
    getTranslations("ShareSite"),
    file("assets/fonts/BeVietnamPro-Regular.ttf"),
    file("assets/fonts/BeVietnamPro-Bold.ttf"),
    file("public/logo-tp.png"),
  ]);
  const hero = await file("public/share-hero", `hero-${heroIndex(share?.code ?? code)}.jpg`);

  const title = share ? clip(shareDisplayName(share)) : t("slogan");
  const detail = !share
    ? ""
    : share.kind === "file"
      ? formatBytes(share.file.fileSize)
      : t("filesCount", { count: share.files.length });

  return new ImageResponse(
    (
      <div style={{ display: "flex", width: "100%", height: "100%", background: "#ffffff", fontFamily: "Be Vietnam Pro" }}>
        <div style={{ display: "flex", flexDirection: "column", width: 720, padding: "56px 56px 48px", justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
            {/* eslint-disable-next-line jsx-a11y/alt-text -- ImageResponse (satori) needs <img>, decorative */}
            <img src={dataUrl(logo, "image/png")} width={72} height={72} />
            <div style={{ display: "flex", flexDirection: "column" }}>
              <span style={{ fontSize: 30, fontWeight: 700, color: BRAND_NAVY }}>{t("brandName")}</span>
              <span style={{ fontSize: 20, color: "#64748b" }}>{t("eyebrow")}</span>
            </div>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
            <span style={{ fontSize: 44, fontWeight: 700, lineHeight: 1.2, color: "#0f172a" }}>{title}</span>
            {detail && <span style={{ fontSize: 26, color: BRAND_BLUE, fontWeight: 700 }}>{detail}</span>}
          </div>
          <span style={{ fontSize: 24, color: BRAND_NAVY }}>{t("slogan")}</span>
        </div>
        <div style={{ display: "flex", position: "relative", width: 480, height: "100%" }}>
          {/* eslint-disable-next-line jsx-a11y/alt-text -- ImageResponse (satori) needs <img>, decorative */}
          <img src={dataUrl(hero, "image/jpeg")} width={480} height={630} style={{ objectFit: "cover" }} />
          <div
            style={{
              position: "absolute",
              inset: 0,
              display: "flex",
              background: `linear-gradient(180deg, rgba(11,118,186,0.35), rgba(10,47,76,0.85))`,
            }}
          />
        </div>
      </div>
    ),
    {
      ...size,
      fonts: [
        { name: "Be Vietnam Pro", data: regular, weight: 400, style: "normal" },
        { name: "Be Vietnam Pro", data: bold, weight: 700, style: "normal" },
      ],
    },
  );
}
