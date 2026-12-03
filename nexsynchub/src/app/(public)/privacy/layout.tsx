import { Metadata } from "next";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description:
    "How NexSyncHub collects, processes, shares, and protects account data, workspace activity, uploaded files, AI prompts, security logs, and billing records.",
  alternates: {
    canonical: "https://www.nexsynchub.com/privacy",
  },
};

export default function PrivacyLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
