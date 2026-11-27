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
    icon: "database",
    label: "Role Split",
    value: "Customer = Controller",
    detail:
      "Workspace owners act as Data Controllers for team messages, tasks, and files; NexSyncHub processes them on their behalf.",
  },
  {
    icon: "shield",
    label: "Subprocessors",
    value: "7 verified providers",
    detail:
      "MongoDB, AWS (S3 & Rekognition), Upstash Redis, OpenAI, Stripe, Resend, and Cloudflare Turnstile.",
  },
  {
    icon: "lock",
    label: "Technical Controls",
    value: "RBAC, CSP, signed URLs",
    detail:
      "Role checks, 5-minute presigned media URLs, rate limits, and audit/security logging protect workspace boundaries.",
  },
  {
    icon: "file",
    label: "Lifecycle",
    value: "Workspace deletion API",
    detail:
      "Workspace owners can delete workspaces directly; support-assisted exports or removals are handled via Support Center.",
  },
];

const sections: LegalSection[] = [
  {
    id: "scope-and-roles",
    number: "01",
    title: "Scope & Controller / Processor Responsibilities",
    summary:
      "This Data Processing Addendum (DPA) applies when organizations or teams use NexSyncHub workspaces to process personal data of workspace members.",
    content: (
      <>
        <ul>
          <li>
            <strong>Workspace Owner as Data Controller:</strong> For content
            created inside a workspace—including channel messages, tasks,
            comments, Media Hub files, invites, and workspace audit events—the
            workspace organization/owner determines the purposes and means of
            processing.
          </li>
          <li>
            <strong>NexSyncHub as Data Processor:</strong> NexSyncHub processes
            workspace data solely to provide, secure, moderate, and maintain the
            collaboration service in accordance with our{" "}
            <Link
              href="/terms"
              className="text-indigo-300 underline decoration-indigo-400/40 underline-offset-4 hover:text-indigo-200"
            >
              Terms &amp; Conditions
            </Link>{" "}
            and{" "}
            <Link
              href="/privacy"
              className="text-indigo-300 underline decoration-indigo-400/40 underline-offset-4 hover:text-indigo-200"
            >
              Privacy Policy
            </Link>
            .
          </li>
          <li>
            <strong>Platform-level security processing:</strong> NexSyncHub acts
            independently as controller where strictly required for platform
            security, brute-force mitigation, Stripe billing compliance, and
            automated Trust &amp; Safety moderation.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: "subprocessors",
    number: "02",
    title: "Authorized Subprocessors",
    summary:
      "The following infrastructure providers actively process specific categories of data to operate NexSyncHub.",
    content: (
      <LegalTable
        headers={["Subprocessor", "Service Function", "Data Processed"]}
        rows={[
          [
            "MongoDB",
            "Primary Operational Database & Vector Index",
            "User profiles, workspaces, memberships, channels, messages, tasks, support tickets, audit/security logs, and documentation chunks",
          ],
          [
            "Amazon Web Services (S3)",
            "Private File & Media Storage",
            "Chat attachments, workspace logos, profile avatars, support attachments, and quarantined moderation evidence",
          ],
          [
            "Amazon Web Services (Rekognition)",
            "Automated Image Safety Scanning",
            "Image buffers submitted during upload for explicit/violent content label detection",
          ],
          [
            "Upstash Redis",
            "Ephemeral Cache & Rate Limiting",
            "Short-lived S3 presigned URLs (4 min), failed-login lock counters (30 min), AI query cache/rate limits, maintenance flag",
          ],
          [
            "OpenAI",
            "AI Assistance & Safety Classification",
            "User-initiated task/support prompts, documentation RAG queries, and keyword-flagged workspace names",
          ],
          [
            "Stripe",
            "Billing & Subscription Management",
            "Workspace billing contact email, plan selection, customer/subscription IDs, payment status, and invoices",
          ],
          [
            "Resend",
            "Transactional & Opt-In Email Delivery",
            "Recipient email address, verification/OTP links, task/billing/ticket notifications, and verified newsletter digests",
          ],
          [
            "Cloudflare (Turnstile)",
            "Bot & Abuse Prevention",
            "Interactive verification challenge tokens on login, registration, and password-reset endpoints",
          ],
        ]}
      />
    ),
  },
  {
    id: "technical-organizational-measures",
    number: "03",
    title: "Technical & Organizational Safeguards",
    content: (
      <>
        <p>
          NexSyncHub maintains concrete technical controls matching our current
          production architecture:
        </p>
        <ul>
          <li>
            <strong>Access &amp; credential controls:</strong> Bcrypt password
            and OTP hashing, signed NextAuth JWT session cookies, IP/email
            rate-limiting on failed logins, and Turnstile bot protection.
          </li>
          <li>
            <strong>Tenant authorization:</strong> Every workspace API checks
            authenticated session identity and workspace{" "}
            <code>Membership</code> roles (<code>OWNER</code>,{" "}
            <code>ADMIN</code>, <code>MEMBER</code>) before returning or
            mutating workspace resources.
          </li>
          <li>
            <strong>Media &amp; transport isolation:</strong> Files remain
            private in AWS S3 behind 5-minute presigned URLs, protected by strict
            nonce-based Content Security Policy headers and TLS in transit.
          </li>
          <li>
            <strong>Auditability:</strong> Workspace actions emit entries in{" "}
            <code>AuditLog</code>, while authentication, rate-limit, and safety
            events emit entries in <code>SecurityLog</code>.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: "data-subject-requests-and-deletion",
    number: "04",
    title: "Data Subject Assistance, Deletion & Breach Notice",
    content: (
      <>
        <ul>
          <li>
            <strong>Self-service deletion:</strong> Workspace owners can remove
            members, delete channels, or delete an entire workspace (which deletes
            its channels, messages, tasks, and memberships).
          </li>
          <li>
            <strong>Support-assisted requests:</strong> To fulfill a data
            subject access, correction, export, or account-erasure request,
            controllers or users may open an{" "}
            <strong>Account Support</strong> ticket at{" "}
            <Link
              href="/support-center"
              className="text-indigo-300 underline decoration-indigo-400/40 underline-offset-4 hover:text-indigo-200"
            >
              Support Center
            </Link>{" "}
            or email{" "}
            <a
              href="mailto:support@karanart.com"
              className="text-indigo-300 underline decoration-indigo-400/40 underline-offset-4 hover:text-indigo-200"
            >
              support@karanart.com
            </a>
            .
          </li>
          <li>
            <strong>Incident notification:</strong> If NexSyncHub becomes aware
            of a confirmed security breach affecting customer workspace data, we
            will notify affected workspace owners without undue delay using
            their registered account email and support channels, including
            known scope and remediation steps.
          </li>
        </ul>
        <LegalCallout title="Need a Countersigned Copy?" tone="indigo">
          Teams evaluating NexSyncHub Pro or Business who require billing or
          compliance documentation can contact{" "}
          <a
            href="mailto:support@karanart.com"
            className="text-indigo-200 underline underline-offset-4"
          >
            support@karanart.com
          </a>{" "}
          with their workspace ID.
        </LegalCallout>
      </>
    ),
  },
];

export default function DpaPage() {
  return (
    <LegalPageShell
      activeHref="/dpa"
      eyebrow="Legal · Data Processing Addendum"
      title="Data Processing Addendum (DPA)"
      subtitle="Controller and processor terms, technical security safeguards, and the live list of infrastructure subprocessors powering NexSyncHub."
      lastUpdated="November 28, 2026"
      scope="Workspaces processing team or organization personal data"
      highlights={highlights}
      sections={sections}
      cta={{
        eyebrow: "Compliance & team billing",
        title: "Evaluating NexSyncHub for your team or organization?",
        description:
          "Reach out via Support Center with your workspace details if you have questions about subprocessors, workspace deletion, or billing controls.",
        primaryLabel: "Contact Support",
        primaryHref: "/support-center",
        secondaryLabel: "Explore Data Safety",
        secondaryHref: "/data-safety",
      }}
    />
  );
}
