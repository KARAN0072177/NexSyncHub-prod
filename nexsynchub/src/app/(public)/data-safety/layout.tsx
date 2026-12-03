import { Metadata } from "next";

export const metadata: Metadata = {
  title: "Data Safety",
  description:
    "Technical overview of how NexSyncHub secures credentials, sessions, workspace RBAC, private S3 media, AI moderation evidence, and security logs.",
  alternates: {
    canonical: "https://www.nexsynchub.com/data-safety",
  },
};

export default function DataSafetyLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
