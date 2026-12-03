import { Metadata } from "next";

export const metadata: Metadata = {
  title: "Cookie Policy",
  description:
    "Detailed inventory of essential authentication cookies, security protections, and browser localStorage/sessionStorage keys used by NexSyncHub.",
  alternates: {
    canonical: "https://www.nexsynchub.com/cookies",
  },
};

export default function CookiesLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
