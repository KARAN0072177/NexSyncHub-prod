import { Metadata } from "next";

export const metadata: Metadata = {
  title: "Data Processing Addendum (DPA)",
  description:
    "Data Processing Addendum outlining controller/processor roles, technical safeguards, deletion practices, and NexSyncHub's live infrastructure subprocessors.",
  alternates: {
    canonical: "https://www.nexsynchub.com/dpa",
  },
};

export default function DpaLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
