import { Metadata } from "next";

export const metadata: Metadata = {
  title: "Terms & Conditions",
  description:
    "Terms and Conditions governing NexSyncHub accounts, workspaces, roles, AI usage credits, Stripe subscriptions, content moderation, and support workflows.",
  alternates: {
    canonical: "https://www.nexsynchub.com/terms",
  },
};

export default function TermsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
