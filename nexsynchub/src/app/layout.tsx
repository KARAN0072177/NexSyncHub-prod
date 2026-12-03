import type { Metadata } from "next";
import { headers } from "next/headers";

import {
  DM_Sans,
  Geist,
  Geist_Mono,
  JetBrains_Mono,
  Sora,
  Syne,
} from "next/font/google";

import "./globals.css";

import AuthProvider
  from "@/providers/SessionProvider";

import { Analytics } from "@vercel/analytics/next";

import GlobalBanProvider
  from "@/components/providers/GlobalBanProvider";

import GlobalAnnouncement
  from "@/components/global/GlobalAnnouncement";

import DesktopNotificationProvider
  from "@/providers/DesktopNotificationProvider";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const sora = Sora({
  variable: "--font-sora",
  subsets: ["latin"],
});

const dmSans = DM_Sans({
  variable: "--font-dm-sans",
  subsets: ["latin"],
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains-mono",
  subsets: ["latin"],
});

const syne = Syne({
  variable: "--font-syne",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  metadataBase: new URL("https://www.nexsynchub.com"),
  title: {
    default: "NexSyncHub | Real-time Collaboration Workspace",
    template: "%s | NexSyncHub",
  },
  description: "NexSyncHub brings chat, tasks, documents, and workspaces into one calm, fast, and focused environment. Built for teams that ship.",
  keywords: [
    "collaboration",
    "team workspace",
    "real-time chat",
    "task management",
    "media hub",
    "moderation",
    "activity timeline",
    "developer tools",
    "productivity",
  ],
  authors: [{ name: "NexSyncHub Team" }],
  creator: "NexSyncHub",
  publisher: "NexSyncHub",
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-video-preview": -1,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
  openGraph: {
    type: "website",
    locale: "en_US",
    url: "https://www.nexsynchub.com",
    title: "NexSyncHub | Real-time Collaboration Workspace",
    description: "NexSyncHub brings chat, tasks, documents, and workspaces into one calm, fast, and focused environment. Built for teams that ship.",
    siteName: "NexSyncHub",
    images: [
      {
        url: "https://www.nexsynchub.com/og-image.png",
        width: 1200,
        height: 630,
        alt: "NexSyncHub Team Workspace",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "NexSyncHub | Real-time Collaboration Workspace",
    description: "NexSyncHub brings chat, tasks, documents, and workspaces into one calm, fast, and focused environment. Built for teams that ship.",
    images: ["https://www.nexsynchub.com/og-image.png"],
  },
  icons: {
    icon: "/favicon.ico",
    shortcut: "/favicon.ico",
    apple: "/favicon.ico",
  },
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  await headers();

  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} ${sora.variable} ${dmSans.variable} ${jetbrainsMono.variable} ${syne.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <AuthProvider>

          <GlobalBanProvider>

            <GlobalAnnouncement />

            <DesktopNotificationProvider>
              {/* 🔥 MAIN CONTENT */}
              <main className="flex-1">

                {children}
                <Analytics />

              </main>
            </DesktopNotificationProvider>

          </GlobalBanProvider>

        </AuthProvider>

      </body>

    </html>

  );

}