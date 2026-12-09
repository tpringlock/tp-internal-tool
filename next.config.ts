import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const nextConfig: NextConfig = {
  experimental: {
    serverActions: {
      // Academy PDFs are still posted through a server action (25MB,
      // lib/academy/constants.ts) plus multipart overhead; the framework
      // default of 1MB rejects bigger bodies before the action's own size
      // check can run. Documents (C1) go straight to Storage instead. On
      // Vercel a function body is capped at 4.5 MB whatever this says.
      bodySizeLimit: "26mb",
    },
  },
  // The HSTT routes read the standard Excel template from disk at runtime.
  outputFileTracingIncludes: {
    "/api/billing/calculations/**": ["./docs/hstt/hstt-template.xlsx"],
    "/api/billing/hstt-templates/**": ["./docs/hstt/hstt-template.xlsx"],
    // Share link preview image (C4): font, logo and band pictures.
    "/s/**": ["./assets/fonts/*.ttf", "./public/logo-tp.png", "./public/share-hero/*.jpg"],
  },
};

// Points at the default ./i18n/request.ts request-config module.
const withNextIntl = createNextIntlPlugin();

export default withNextIntl(nextConfig);
