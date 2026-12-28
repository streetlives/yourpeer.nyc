// Copyright (c) 2024 Streetlives, Inc.
//
// Use of this source code is governed by an MIT-style
// license that can be found in the LICENSE file or at
// https://opensource.org/licenses/MIT.

import { LanguageTranslationProvider } from "@/components/language-translation-context";
import "./globals.css";
import { GoogleAnalytics, GoogleTagManager } from "@next/third-parties/google";
import type { Metadata, Viewport } from "next";
import { CookiesProvider } from "next-client-cookies/server";
import Script from "next/script";
import { headers } from "next/headers";
import { Toaster } from "sonner";
import QueryClientProvider from "@/app/QueryClientProvider";
import GTProdGuardScript from "@/components/gt-prod-guard-script";
import { AiSearchEnabledProvider } from "@/components/ai-search-context";
import { isAiSearchEnabled } from "@/components/feature-flags";
import { inter } from "./fonts";

export const viewport: Viewport = {
  themeColor: "#FFD54F",
};

export const metadata: Metadata = {
  manifest: "/manifest.webmanifest",
};

const GOOGLE_ANALYTICS_MEASUREMENT_ID = process.env
  .GOOGLE_ANALYTICS_MEASUREMENT_ID as string;

const NEXT_PUBLIC_GOOGLE_TAG_MANAGER_API_KEY = process.env
  .NEXT_PUBLIC_GOOGLE_TAG_MANAGER_API_KEY as string;

// Only these hosts may report to the GA4 property. Everything else that
// serves this app - localhost, test.yourpeer.nyc, the Heroku previews, and
// any clone of this public repo - was contaminating analytics, so it loads
// no analytics at all.
const ANALYTICS_HOSTS = new Set(["yourpeer.nyc", "feedback.yourpeer.nyc"]);

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const host = ((await headers()).get("host") ?? "").toLowerCase();
  const isAnalyticsHost = ANALYTICS_HOSTS.has(host);

  return (
    <html lang="en" className={inter.className}>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com"></link>
        <link
          rel="preconnect"
          href="https://fonts.gstatic.com"
          crossOrigin="anonymous"
        />
        <GTProdGuardScript />
      </head>

      {isAnalyticsHost && (
        <>
          <Script
            src={`https://www.googletagmanager.com/gtag/js?id=${NEXT_PUBLIC_GOOGLE_TAG_MANAGER_API_KEY}`}
            strategy="afterInteractive"
          />
          <Script id="google-analytics" strategy="afterInteractive">
            {`
          window.dataLayer = window.dataLayer || [];
          function gtag(){window.dataLayer.push(arguments);}
          gtag('js', new Date());

          gtag('config', '${NEXT_PUBLIC_GOOGLE_TAG_MANAGER_API_KEY}');
        `}
          </Script>
        </>
      )}

      <body>
        <CookiesProvider>
          <LanguageTranslationProvider>
            <AiSearchEnabledProvider enabled={isAiSearchEnabled()}>
              <QueryClientProvider>{children}</QueryClientProvider>
            </AiSearchEnabledProvider>
          </LanguageTranslationProvider>
        </CookiesProvider>
        <Toaster />
        {isAnalyticsHost && (
          <>
            <GoogleAnalytics gaId={GOOGLE_ANALYTICS_MEASUREMENT_ID} />
            <GoogleTagManager gtmId="GTM-ND2QBSQH" />
          </>
        )}
      </body>
    </html>
  );
}
