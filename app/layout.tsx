/**
 * Copyright 2026 Circle Internet Group, Inc.  All rights reserved.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 *
 * SPDX-License-Identifier: Apache-2.0
 */

import type { Metadata } from "next";
import { Geist } from "next/font/google";
import { Suspense } from "react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Toaster } from "sonner";
import "./globals.css";

const configuredAppUrl = process.env.NEXT_PUBLIC_APP_URL;
const isLocalAppUrl =
  configuredAppUrl?.includes("localhost") ||
  configuredAppUrl?.includes("127.0.0.1");

const defaultUrl =
  configuredAppUrl && !isLocalAppUrl
    ? configuredAppUrl
    : process.env.RAILWAY_PUBLIC_DOMAIN
      ? `https://${process.env.RAILWAY_PUBLIC_DOMAIN}`
      : process.env.VERCEL_URL
        ? `https://${process.env.VERCEL_URL}`
        : process.env.NODE_ENV === "production"
          ? "https://obolus-web-production.up.railway.app"
          : "http://localhost:3000";

export const metadata: Metadata = {
  metadataBase: new URL(defaultUrl),
  title: {
    default: "Obolus — Verified context for AI agents",
    template: "%s | Obolus",
  },
  description:
    "AI agents buy fresh context, pay creators through x402 on Arc, and publish quote-verified receipts with Gateway proof.",
  openGraph: {
    title: "Obolus — Verified context for AI agents",
    description:
      "AI agents buy fresh context, pay creators through x402 on Arc, and publish quote-verified receipts with Gateway proof.",
    url: defaultUrl,
    siteName: "Obolus",
    images: [
      {
        url: "/og-image.avif",
        width: 1200,
        height: 630,
        type: "image/avif",
        alt: "Obolus research payment receipt preview",
      },
      {
        url: "/og-image.png",
        width: 1200,
        height: 630,
        type: "image/png",
        alt: "Obolus research payment receipt preview",
      },
    ],
    locale: "en_US",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Obolus — Verified context for AI agents",
    description:
      "AI agents buy fresh context, pay creators through x402 on Arc, and publish quote-verified receipts with Gateway proof.",
    creator: "@obolusxyz",
    site: "@obolusxyz",
    images: [
      {
        url: "/og-image.avif",
        alt: "Obolus research payment receipt preview",
      },
      {
        url: "/og-image.png",
        alt: "Obolus research payment receipt preview",
      },
    ],
  },
};

const geistSans = Geist({
  variable: "--font-geist-sans",
  display: "swap",
  subsets: ["latin"],
});

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className={`${geistSans.className} antialiased`}>
        <TooltipProvider>
          <Suspense>{children}</Suspense>
        </TooltipProvider>
        <Toaster richColors position="bottom-right" />
      </body>
    </html>
  );
}
