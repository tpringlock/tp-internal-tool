import { Be_Vietnam_Pro } from "next/font/google";
import { getTranslations } from "next-intl/server";
import { Globe, Mail, MapPin, MessageCircle, Phone } from "lucide-react";
import { cn } from "@/lib/utils";
import { heroSrc, telHref, websiteHref, zaloHref } from "@/lib/documents/share-code";
import { loadPublicContact, SHARE_STATS } from "@/lib/documents/share-brand";

// Served from our own domain (next/font downloads it at build time).
const shareFont = Be_Vietnam_Pro({
  subsets: ["latin", "vietnamese"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
});

/**
 * Ringlock TP frame of the public share pages (C4): white header with logo
 * and hotline, a project photo band with the title, the page content as a
 * card over the band's lower edge, "About Ringlock TP" and the contact
 * footer from the company profile. Printing keeps the content and contact.
 */
export async function ShareShell({
  code,
  title,
  subtitle,
  children,
}: {
  /** Link code: picks the band picture (always the same one per link). */
  code: string;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  const t = await getTranslations("ShareSite");
  const contact = await loadPublicContact();
  const companyName = contact?.companyName || t("companyFallback");
  const phone = contact?.phone ?? "";

  const contactRows = [
    { key: "address", label: t("contactAddress"), value: contact?.address, Icon: MapPin, href: null },
    { key: "phone", label: t("contactPhone"), value: phone, Icon: Phone, href: phone ? telHref(phone) : null },
    { key: "email", label: t("contactEmail"), value: contact?.email, Icon: Mail, href: contact?.email ? `mailto:${contact.email}` : null },
    { key: "website", label: t("contactWebsite"), value: contact?.website, Icon: Globe, href: contact?.website ? websiteHref(contact.website) : null },
    { key: "zalo", label: t("contactZalo"), value: contact?.zalo, Icon: MessageCircle, href: contact?.zalo ? zaloHref(contact.zalo) : null },
  ].filter((r) => r.value);

  return (
    <div className={cn(shareFont.className, "flex min-h-full flex-1 flex-col bg-slate-50 text-slate-800")}>
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center gap-3 px-4 py-3">
          {/* eslint-disable-next-line @next/next/no-img-element -- small static logo */}
          <img src="/logo-tp.png" alt="" width={40} height={40} className="h-10 w-10 shrink-0" />
          <div className="min-w-0">
            <p className="text-base font-bold leading-tight text-[#0a2f4c]">{t("brandName")}</p>
            <p className="truncate text-xs text-slate-500">{companyName}</p>
          </div>
          {phone && (
            <a
              href={telHref(phone)}
              aria-label={t("callHotline", { phone })}
              className="ml-auto inline-flex h-10 shrink-0 items-center gap-2 rounded-full bg-primary px-4 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-primary-hover print:hidden"
            >
              <Phone className="h-4 w-4" aria-hidden />
              <span className="hidden sm:inline">{phone}</span>
              <span className="sm:hidden">{t("hotline")}</span>
            </a>
          )}
        </div>
      </header>

      <section
        className="relative bg-[#0a2f4c] bg-cover bg-center print:hidden"
        style={{ backgroundImage: `url(${heroSrc(code)})` }}
      >
        <div className="absolute inset-0 bg-gradient-to-r from-[#0a2f4c]/95 via-[#0a2f4c]/80 to-[#0b76ba]/60" aria-hidden />
        <div className="relative mx-auto max-w-5xl px-4 pb-24 pt-10 text-white sm:pb-28 sm:pt-14">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-sky-100">{t("eyebrow")}</p>
          <h1 className="mt-3 max-w-3xl break-words text-3xl font-bold leading-tight [overflow-wrap:anywhere] sm:text-4xl">
            {title}
          </h1>
          {subtitle && <p className="mt-2 text-base text-sky-50">{subtitle}</p>}
        </div>
      </section>

      <main className="relative mx-auto -mt-16 w-full max-w-5xl flex-1 px-4 print:mt-4">{children}</main>

      <section className="mx-auto mt-12 w-full max-w-5xl px-4 print:hidden">
        <div className="rounded-2xl border border-slate-200 bg-white px-5 py-6 shadow-sm sm:px-8">
          <h2 className="text-lg font-bold text-[#0a2f4c]">{t("aboutTitle")}</h2>
          <p className="mt-1 text-sm text-slate-600">{t("aboutPromise")}</p>
          <dl className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-4">
            {SHARE_STATS.map((s) => (
              <div key={s.key} className="flex flex-col-reverse rounded-xl bg-slate-50 px-4 py-3">
                <dt className="text-sm text-slate-600">{t(s.key)}</dt>
                <dd className="text-2xl font-bold text-primary">{s.value}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <footer className="mt-12 bg-[#0a2f4c] text-sky-50">
        <div className="mx-auto grid max-w-5xl gap-6 px-4 py-8 sm:grid-cols-[minmax(0,1fr)_auto]">
          <div className="min-w-0">
            <p className="font-bold text-white">{companyName}</p>
            <p className="mt-1 text-sm text-sky-100">{t("slogan")}</p>
            {contactRows.length > 0 && (
              <ul className="mt-4 space-y-2 text-sm">
                {contactRows.map((r) => (
                  <li key={r.key} className="flex min-w-0 items-start gap-2">
                    <r.Icon className="mt-0.5 h-4 w-4 shrink-0 text-sky-200" aria-hidden />
                    <span className="sr-only">{r.label}: </span>
                    {r.href ? (
                      <a
                        href={r.href}
                        className="min-w-0 break-words underline-offset-2 [overflow-wrap:anywhere] hover:underline"
                        {...(r.key === "website" || r.key === "zalo" ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                      >
                        {r.value}
                      </a>
                    ) : (
                      <span className="min-w-0 break-words">{r.value}</span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
          <p className="self-end text-xs text-sky-200 sm:text-right">{t("privateNote")}</p>
        </div>
      </footer>
    </div>
  );
}

/** Expired, revoked or unknown link: same frame, no file names. */
export async function ShareGone() {
  const t = await getTranslations("ShareSite");
  const contact = await loadPublicContact();
  const phone = contact?.phone ?? "";
  return (
    <ShareShell code="" title={t("slogan")}>
      <div className="rounded-2xl border border-slate-200 bg-white px-6 py-10 text-center shadow-sm">
        <h2 className="text-lg font-bold text-[#0a2f4c]">{t("goneTitle")}</h2>
        <p className="mt-2 text-sm text-slate-600">{t("goneBody")}</p>
        {phone && (
          <a
            href={telHref(phone)}
            className="mt-5 inline-flex h-10 items-center gap-2 rounded-full bg-primary px-5 text-sm font-semibold text-white hover:bg-primary-hover"
          >
            <Phone className="h-4 w-4" aria-hidden />
            {t("callHotline", { phone })}
          </a>
        )}
      </div>
    </ShareShell>
  );
}
