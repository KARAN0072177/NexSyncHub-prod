"use client";

import Link from "next/link";
import LegalPageShell, {
  LegalCallout,
  LegalTable,
  type LegalHighlight,
  type LegalSection,
} from "@/components/legal/LegalPageShell";

const highlights: LegalHighlight[] = [
  {
    icon: "shield",
    label: "No Ad Tracking",
    value: "Zero ad-tech resale",
    detail:
      "We do not sell user profiles, workspace chat messages, or uploaded files to advertisers or third-party data brokers.",
  },
  {
    icon: "database",
    label: "Purpose-Bound",
    value: "Workspace operations only",
    detail:
      "Data is collected to authenticate sessions, run real-time collaboration, process Stripe billing, and prevent abuse.",
  },
  {
    icon: "lock",
    label: "Media Privacy",
    value: "Short-lived signed URLs",
    detail:
      "Files in AWS S3 are private by default and served via 5-minute presigned URLs rather than open public directory listings.",
  },
  {
    icon: "file",
    label: "User Control",
    value: "Opt-in email & deletion",
    detail:
      "Newsletter updates require double opt-in verification with one-click unsubscribe; workspace owners can delete workspaces.",
  },
];

const sections: LegalSection[] = [
  {
    id: "data-we-collect",
    number: "01",
    title: "Information We Collect",
    summary:
      "We only collect data required to operate accounts, workspaces, file sharing, AI features, billing, and platform security.",
    content: (
      <>
        <LegalTable
          headers={["Category", "Specific Data Stored", "Where It Is Used"]}
          rows={[
            [
              "Account & Profile",
              "Email address, unique username, bcrypt-hashed password, display name, bio, avatar S3 key, role, verification/ban status",
              "Authentication, profile display, member attribution, and moderation notices",
            ],
            [
              "Workspace Collaboration",
              "Workspaces, memberships & roles, channel names, chat messages, emoji reactions, tasks, comments, invites, read receipts, notifications",
              "Real-time chat, task tracking, Media Hub, and workspace Activity Timelines",
            ],
            [
              "Uploaded Files",
              "Chat attachments, workspace logos, profile avatars, and support attachments (metadata + AWS S3 object keys)",
              "Media Hub previews, chat sharing, profiles, and support investigation",
            ],
            [
              "Security & Audit Logs",
              "Request IP address, browser User-Agent, login/logout/reset/ban actions, failed attempt counters, and unsafe media evidence keys",
              "Rate limiting, brute-force protection, Trust & Safety review, and workspace audit trails",
            ],
            [
              "Support & Newsletter",
              "Support ticket subject, category, description, replies; newsletter email, double opt-in verification status, frequency & topic preferences",
              "Resolving support cases and delivering opted-in intelligence digests",
            ],
            [
              "Billing & AI Usage",
              "Stripe customer/subscription/price IDs, workspace plan tier, billing period dates, and per-feature AI credit consumption logs",
              "Managing Pro/Business subscriptions and enforcing monthly/burst AI quotas",
            ],
          ]}
        />
      </>
    ),
  },
  {
    id: "how-we-use-data",
    number: "02",
    title: "How We Use Information",
    content: (
      <>
        <ul>
          <li>
            <strong>Delivering the workspace:</strong> Maintaining live
            Socket.IO connections, syncing unread channel counts, storing tasks
            and attachments, and generating activity timelines and desktop/in-app
            notifications.
          </li>
          <li>
            <strong>Authentication &amp; fraud prevention:</strong> Validating
            Turnstile CAPTCHA challenges, verifying email addresses, sending
            10-minute password reset OTPs, and temporarily locking IPs/emails
            after repeated failed logins.
          </li>
          <li>
            <strong>Automated &amp; human safety moderation:</strong> Scanning
            image uploads via AWS Rekognition and checking flagged workspace
            names to keep communities free of explicit or illegal material.
          </li>
          <li>
            <strong>Optional AI assistance:</strong> Sending user-initiated
            prompts (task drafts, support drafts, or documentation questions)
            to OpenAI only when you trigger an AI feature.
          </li>
          <li>
            <strong>Transactional &amp; opted-in email:</strong> Sending account
            verification, OTP resets, task assignment alerts, Stripe billing
            receipts, ticket updates, and verified newsletter digests via
            Resend.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: "third-party-processors",
    number: "03",
    title: "Infrastructure & Service Providers",
    summary:
      "NexSyncHub relies on specialized infrastructure providers strictly to deliver product capabilities.",
    content: (
      <>
        <p>
          We share only the minimum data each provider needs to perform its
          function:
        </p>
        <ul>
          <li>
            <strong>MongoDB:</strong> Primary database storage for users,
            workspaces, channels, messages, tasks, logs, and vector-indexed
            documentation chunks.
          </li>
          <li>
            <strong>Amazon Web Services (S3 &amp; Rekognition):</strong> Private
            object storage for media uploads and automated explicit-content
            image scanning.
          </li>
          <li>
            <strong>Upstash Redis:</strong> Ephemeral caching for signed file
            URLs (4-minute TTL), login rate-limit windows (30 minutes), AI query
            caching/throttling, and maintenance-mode state.
          </li>
          <li>
            <strong>OpenAI:</strong> Processing user-triggered task
            enhancements, support refinements, knowledge-base embeddings/answers,
            and flagged workspace-name checks.
          </li>
          <li>
            <strong>Stripe:</strong> Processing checkout sessions, billing
            portal changes, invoices, and subscription webhooks.
          </li>
          <li>
            <strong>Resend:</strong> Delivering transactional system emails and
            double-opt-in newsletter messages.
          </li>
          <li>
            <strong>Cloudflare Turnstile:</strong> Verifying human interaction
            on login, registration, and password-reset forms.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: "visibility-within-workspaces",
    number: "04",
    title: "Visibility Inside Workspaces & Admin Portals",
    content: (
      <>
        <p>
          When you collaborate inside a workspace, other members of that
          workspace can view your username, display name, avatar, workspace
          role, online presence status, messages, uploaded files, tasks, and
          audit/activity entries associated with your actions.
        </p>
        <p>
          Authorized platform administrators (<code>admin</code> and{" "}
          <code>super_admin</code>) can view support tickets, security logs,
          moderation alerts (including quarantined unsafe media evidence), and
          aggregate platform usage metrics strictly for support, security
          enforcement, and operational stability.
        </p>
      </>
    ),
  },
  {
    id: "retention-and-deletion",
    number: "05",
    title: "Data Retention & Your Rights",
    content: (
      <>
        <ul>
          <li>
            <strong>Active account &amp; workspace data:</strong> Retained for
            as long as your account or workspace remains active so chat history,
            tasks, and Media Hub archives remain accessible.
          </li>
          <li>
            <strong>Workspace deletion:</strong> Workspace owners can
            permanently delete a workspace from workspace settings, which
            removes its channels, messages, tasks, and memberships from the
            database.
          </li>
          <li>
            <strong>Security &amp; moderation logs:</strong> Ephemeral login
            rate-limit keys expire automatically after 30 minutes. Quarantined
            moderation evidence records carry a 30-day expiration marker (
            <code>evidenceExpiresAt</code>) and may be purged earlier by a{" "}
            <code>super_admin</code>.
          </li>
          <li>
            <strong>Newsletter unsubscribe:</strong> Every newsletter email
            includes a unique one-click unsubscribe token to opt out immediately
            without signing in.
          </li>
          <li>
            <strong>Access, correction, or account removal:</strong> You can
            update your profile details and avatar directly in dashboard
            settings, or submit an account deletion / data export request
            through{" "}
            <Link
              href="/support-center"
              className="text-indigo-300 underline decoration-indigo-400/40 underline-offset-4 hover:text-indigo-200"
            >
              Support Center
            </Link>{" "}
            or by emailing{" "}
            <a
              href="mailto:support@karanart.com"
              className="text-indigo-300 underline decoration-indigo-400/40 underline-offset-4 hover:text-indigo-200"
            >
              support@karanart.com
            </a>
            .
          </li>
        </ul>
        <LegalCallout title="No Sale of Personal Information" tone="emerald">
          NexSyncHub does not sell, rent, or trade your personal information or
          workspace content to third parties for advertising or marketing lists.
        </LegalCallout>
      </>
    ),
  },
];

export default function PrivacyPage() {
  return (
    <LegalPageShell
      activeHref="/privacy"
      eyebrow="Legal · Privacy Policy"
      title="Privacy Policy"
      subtitle="A practical breakdown of what NexSyncHub collects when you sign in, collaborate in workspaces, upload files, or use AI and billing features."
      lastUpdated="November 28, 2026"
      scope="Public visitors, workspace members, and newsletter subscribers"
      highlights={highlights}
      sections={sections}
      cta={{
        eyebrow: "Privacy requests",
        title: "Need to export, correct, or remove your account data?",
        description:
          "Reach out through the Support Center under Account Support to request profile data removal or ask questions about stored logs.",
        primaryLabel: "Contact Support",
        primaryHref: "/support-center",
        secondaryLabel: "Review Data Safety",
        secondaryHref: "/data-safety",
      }}
    />
  );
}
