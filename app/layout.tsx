import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { getLocale, getTranslations } from "next-intl/server";
import { ToastProvider } from "@/components/ui/toast";
import { ClientMessages } from "@/components/client-messages";
import { isTestEnvironment } from "@/lib/dev/target";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

// Anything not wired to the production database (dev-internal, local) is
// marked as a test environment: tab title prefix + banner on every page.
const TEST_ENV = isTestEnvironment(process.env.NEXT_PUBLIC_SUPABASE_URL);

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Common");
  return {
    title: TEST_ENV ? t("devTitle", { title: t("title") }) : t("title"),
    description: t("description"),
    // Internal tool: keep every page (share links included) out of search
    // engines. See also app/robots.ts.
    robots: { index: false, follow: false },
  };
}

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const locale = await getLocale();
  const t = await getTranslations("Common");

  return (
    <html
      lang={locale}
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <head>
        <meta name="apple-mobile-web-app-title" content="TP Tools" />
      </head>
      <body className="min-h-full flex flex-col">
        {TEST_ENV && (
          <div
            role="note"
            className="bg-amber-400 px-3 py-1 text-center text-xs font-semibold text-amber-950"
          >
            {t("devBanner")}
          </div>
        )}
        <ClientMessages>
          <ToastProvider>{children}</ToastProvider>
        </ClientMessages>
      </body>
    </html>
  );
}
