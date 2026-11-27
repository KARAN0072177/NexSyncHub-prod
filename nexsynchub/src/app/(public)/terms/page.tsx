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
    icon: "scale",
    label: "Workspace Scope",
    value: "Workspace-owned plans",
    detail:
      "Subscriptions, AI credit quotas, channels, tasks, and files belong to each workspace rather than a single personal profile.",
  },
  {
    icon: "sparkles",
    label: "AI Quotas",
    value: "50 / 1,000 / 5,000 credits",
    detail:
      "Monthly AI credits and 5-hour burst limits apply per workspace tier (Free, Pro, Business) and reset each cycle without rollover.",
  },
  {
    icon: "shield",
    label: "Safety Enforcement",
    value: "Automated + admin review",
    detail:
      "Uploaded images and workspace names are checked against community safety rules; violations may be blocked or reviewed by Trust & Safety.",
  },
  {
    icon: "lock",
    label: "Access & Appeals",
    value: "RBAC + Support appeal",
    detail:
      "Workspace owners manage member roles; platform suspensions or bans include reason notices and can be appealed via Support Center.",
  },
];

const sections: LegalSection[] = [
  {
    id: "acceptance-eligibility",
    number: "01",
    title: "Acceptance & Account Eligibility",
    summary:
      "Using NexSyncHub means agreeing to these Terms on behalf of yourself and, if you create or manage a workspace, your organization.",
    content: (
      <>
        <p>
          These Terms &amp; Conditions govern your access to and use of{" "}
          <strong>NexSyncHub</strong> (including public pages, authenticated
          dashboards, real-time channels, Media Hub, tasks, AI tools, and the
          Support Center).
        </p>
        <ul>
          <li>
            <strong>Verified registration:</strong> Creating an account requires
            a unique email address, a unique username, password credentials, and
            Cloudflare Turnstile verification. New accounts must complete email
            verification before signing in.
          </li>
          <li>
            <strong>Account responsibility:</strong> You are responsible for
            safeguarding your password and any activity performed under your
            session. Failed login attempts are rate-limited by IP address and
            email to prevent brute-force abuse.
          </li>
          <li>
            <strong>Registration availability:</strong> Platform administrators
            may temporarily disable new registrations or enable maintenance mode
            during operational updates.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: "workspaces-roles",
    number: "02",
    title: "Workspaces, Channels & Role Permissions",
    summary:
      "Workspaces are collaborative containers with explicit Owner, Admin, and Member permissions.",
    content: (
      <>
        <p>
          Workspaces organize channels, messages, tasks, files, invites, and
          audit logs. Permissions inside a workspace follow the{" "}
          <strong>Membership</strong> role assigned to each user:
        </p>
        <ul>
          <li>
            <strong>Owner:</strong> Controls workspace settings, workspace-level
            Stripe billing, member promotions/removals, channel management, and
            permanent workspace deletion. Deleting a workspace removes its
            channels, messages, tasks, and memberships and writes an audit event.
          </li>
          <li>
            <strong>Admin:</strong> Manages channels, invites, members (within
            workspace rules), tasks, and workspace moderation/operations.
          </li>
          <li>
            <strong>Member:</strong> Participates in workspace channels, uploads
            files to Media Hub, collaborates on tasks and comments, and views
            relevant workspace activity.
          </li>
          <li>
            <strong>Invites &amp; discovery:</strong> Workspaces may generate
            time-limited cryptographic invite tokens or allow joining via
            workspace discovery where permitted.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: "acceptable-use-moderation",
    number: "03",
    title: "Acceptable Use & Content Moderation",
    summary:
      "NexSyncHub actively screens image uploads and flagged workspace names to keep shared workspaces safe.",
    content: (
      <>
        <p>
          You retain ownership of the messages, tasks, and files you submit to
          NexSyncHub. However, you agree not to upload, publish, or organize
          content that is unlawful, abusive, fraudulent, or explicit.
        </p>
        <ul>
          <li>
            <strong>Prohibited workspace names &amp; content:</strong> Sexual or
            pornographic material, graphic violence, terrorism or extremism,
            illegal criminal operations, drug trafficking, hate groups, scams,
            and fraud are strictly prohibited.
          </li>
          <li>
            <strong>Automated upload checks:</strong> Images uploaded as chat
            attachments, profile avatars, workspace avatars, or support ticket
            attachments are scanned on upload via AWS Rekognition for explicit
            nudity, sexual activity, and graphic violence. Blocked files are
            rejected immediately and logged for review.
          </li>
          <li>
            <strong>Account restrictions &amp; bans:</strong> Platform
            administrators (<code>admin</code> and <code>super_admin</code>) may
            issue temporary suspensions (with an expiration timestamp) or
            permanent account restrictions when terms or safety rules are
            violated. Affected users receive a notice detailing the reason and
            may submit an appeal through{" "}
            <Link
              href="/support-center"
              className="text-indigo-300 underline decoration-indigo-400/40 underline-offset-4 hover:text-indigo-200"
            >
              Support Center
            </Link>
            .
          </li>
        </ul>
      </>
    ),
  },
  {
    id: "ai-features-quotas",
    number: "04",
    title: "AI Features, Accuracy & Credit Quotas",
    summary:
      "AI assistance is metered per workspace and intended to support—not replace—human judgment.",
    content: (
      <>
        <p>
          NexSyncHub integrates OpenAI-powered assistance across task
          description enhancement, support request refinement, and knowledge
          assistant queries. By using AI features, you acknowledge:
        </p>
        <LegalTable
          headers={[
            "Workspace Plan",
            "Monthly AI Credits",
            "5-Hour Burst Limit",
            "Rollover Policy",
          ]}
          rows={[
            ["Free", "50 credits / month", "10 credits", "Resets monthly (no rollover)"],
            ["Pro", "1,000 credits / month", "150 credits", "Resets monthly (no rollover)"],
            ["Business", "5,000 credits / month", "700 credits", "Resets monthly (no rollover)"],
          ]}
        />
        <ul>
          <li>
            <strong>Credit consumption:</strong> Specific AI operations deduct
            configured credit amounts (for example, 1 credit for task
            enhancement or support request enhancement, up to 5–15 credits for
            workspace summaries, digests, or reports).
          </li>
          <li>
            <strong>No guarantee of perfection:</strong> AI-generated task
            outlines, summaries, and documentation answers may contain omissions
            or inaccuracies. Teams should review AI output before relying on it
            for operational, legal, or financial decisions.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: "billing-subscriptions",
    number: "05",
    title: "Billing, Subscriptions & Cancellation",
    summary:
      "Paid tiers (Pro and Business) are billed per workspace through Stripe Checkout and managed in the Stripe Customer Portal.",
    content: (
      <>
        <ul>
          <li>
            <strong>Payment processing:</strong> All paid subscriptions are
            processed securely by <strong>Stripe</strong>. NexSyncHub stores
            Stripe identifiers (such as customer, subscription, and price IDs),
            plan status, and billing period boundaries—never raw card numbers.
          </li>
          <li>
            <strong>Upgrades &amp; renewals:</strong> Upgrading a workspace plan
            immediately updates the workspace quota to the new tier. Upon
            monthly renewal (<code>invoice.payment_succeeded</code>), the
            workspace&apos;s monthly AI credits reset to its plan maximum.
          </li>
          <li>
            <strong>Cancellation:</strong> Workspace owners may cancel or
            downgrade at any time through the Stripe Customer Portal. When
            canceled, paid access continues through the end of the active
            billing period (<code>cancelAtPeriodEnd</code>), after which the
            workspace returns to the <strong>Free</strong> tier.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: "service-availability-liability",
    number: "06",
    title: "Service Availability, Changes & Disclaimers",
    content: (
      <>
        <p>
          NexSyncHub is provided on an &ldquo;as is&rdquo; and &ldquo;as
          available&rdquo; basis. While we design for reliable real-time
          messaging, presigned file access, and database persistence, temporary
          interruptions may occur during maintenance windows, third-party
          infrastructure outages (cloud storage, database, WebSocket transport,
          Stripe, or AI APIs), or security mitigation.
        </p>
        <LegalCallout title="Limitation of Liability" tone="indigo">
          To the maximum extent permitted by applicable law, NexSyncHub and its
          operators are not liable for indirect, incidental, special, or
          consequential damages—including loss of workspace data, interruption of
          business operations, or reliance on AI-generated outputs—arising from
          use of the platform.
        </LegalCallout>
        <p>
          We may update these Terms from time to time as features evolve. The
          &ldquo;Last updated&rdquo; date at the top of this page reflects the
          most recent revision. Continued use of NexSyncHub after updates take
          effect constitutes acceptance of the revised Terms.
        </p>
      </>
    ),
  },
];

export default function TermsPage() {
  return (
    <LegalPageShell
      activeHref="/terms"
      eyebrow="Legal · Terms & Conditions"
      title="Terms & Conditions"
      subtitle="Clear rules for using NexSyncHub workspaces, channels, Media Hub, AI credits, Stripe subscriptions, and safety enforcement."
      lastUpdated="November 28, 2026"
      scope="All NexSyncHub users, workspaces, and public services"
      highlights={highlights}
      sections={sections}
      cta={{
        eyebrow: "Questions or appeals",
        title: "Need clarification on workspace rules or an account notice?",
        description:
          "Submit a support ticket with your account or workspace context so our team can review and respond inside a tracked case thread.",
        primaryLabel: "Open Support Center",
        primaryHref: "/support-center",
        secondaryLabel: "Read Privacy Policy",
        secondaryHref: "/privacy",
      }}
    />
  );
}
