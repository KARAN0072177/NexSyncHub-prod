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
    icon: "lock",
    label: "Credentials",
    value: "Bcrypt + JWT sessions",
    detail:
      "Passwords and 10-minute reset OTPs are hashed with bcrypt; session tokens are signed JWTs enforced at the edge proxy.",
  },
  {
    icon: "shield",
    label: "Abuse Defense",
    value: "Turnstile + Redis locks",
    detail:
      "Auth forms require Cloudflare Turnstile verification and lock after 5 failed login attempts per IP or email for 30 minutes.",
  },
  {
    icon: "database",
    label: "Private Media",
    value: "5-min S3 presigned URLs",
    detail:
      "Uploaded files are stored in private AWS S3 buckets and fetched through expiring 300-second signed URLs.",
  },
  {
    icon: "sparkles",
    label: "Upload Safety",
    value: "Rekognition + audit trail",
    detail:
      "Images are scanned for explicit content before posting; workspace mutations and security events emit traceable logs.",
  },
];

const sections: LegalSection[] = [
  {
    id: "authentication-access-controls",
    number: "01",
    title: "Authentication, Rate Limiting & Edge Protections",
    summary:
      "Every login, registration, and password reset passes through multi-layer bot verification, hashing, and rate-limiting controls.",
    content: (
      <>
        <ul>
          <li>
            <strong>Password &amp; token hashing:</strong> Passwords are hashed
            with <code>bcryptjs</code> before storage. Email verification tokens
            (10-minute validity) and 6-digit password reset OTPs (10-minute
            validity) are stored hashed rather than in plaintext.
          </li>
          <li>
            <strong>Brute-force lockouts via Upstash Redis:</strong>{" "}
            NexSyncHub tracks failed login attempts per client IP and normalized
            email. Exceeding 5 failed attempts within a 30-minute window triggers
            a 30-minute lock and logs an{" "}
            <code>auth_login_blocked_rate_limited</code> event.
          </li>
          <li>
            <strong>Cloudflare Turnstile CAPTCHA:</strong> Auth endpoints verify
            Turnstile challenge tokens server-side against Cloudflare&apos;s
            verification API before authenticating or registering accounts.
          </li>
          <li>
            <strong>Strict Content Security Policy (CSP):</strong>{" "}
            <code>src/proxy.ts</code> generates a per-request cryptographic
            nonce, sets <code>frame-ancestors &apos;none&apos;</code> to block
            clickjacking, enforces <code>object-src &apos;none&apos;</code>, and
            permits connections only to verified application, Stripe, OpenAI,
            Cloudflare, and Socket.IO origins.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: "workspace-rbac-isolation",
    number: "02",
    title: "Workspace Isolation & Role-Based Access Control",
    summary:
      "API routes validate authenticated sessions and check workspace membership roles before reading or modifying data.",
    content: (
      <LegalTable
        headers={["Protection Layer", "Implementation in NexSyncHub", "What It Prevents"]}
        rows={[
          [
            "Edge Session Guard",
            "NextAuth JWT validation in src/proxy.ts for /dashboard, /workspace/*, and /admin/*",
            "Unauthenticated access to private workspaces and admin routes",
          ],
          [
            "Workspace Membership Check",
            "Server-side Membership queries ({ user, workspace }) on workspace, channel, task, message, and file endpoints",
            "Cross-workspace data reads or unauthorized mutations",
          ],
          [
            "Role Enforcement",
            "OWNER / ADMIN / MEMBER checks for workspace billing, deletion, member removal, and role updates; user / admin / super_admin for platform routes",
            "Privilege escalation inside workspaces or admin tooling",
          ],
          [
            "Ban & Suspension Enforcement",
            "Active ban checks during sign-in and session checks, honoring timed banExpiresAt or permanent restrictions",
            "Continued access by suspended or banned accounts",
          ],
        ]}
      />
    ),
  },
  {
    id: "media-safety-scanning",
    number: "03",
    title: "File Storage & Automated Media Safety",
    summary:
      "Files stay private in AWS S3 and images are scanned before they ever appear in chat, profiles, workspaces, or support threads.",
    content: (
      <>
        <ul>
          <li>
            <strong>Expiring presigned URLs:</strong> Files uploaded to AWS S3
            are never exposed through static public links. When an authorized
            member views Media Hub or chat attachments, the backend issues a
            signed S3 URL valid for <strong>5 minutes</strong> (cached in
            Upstash Redis for 4 minutes).
          </li>
          <li>
            <strong>Automated image moderation:</strong> Chat image attachments,
            profile avatars (JPG/PNG/WEBP up to 5MB), workspace avatars, and
            support attachments are inspected with{" "}
            <strong>AWS Rekognition</strong> (
            <code>DetectModerationLabels</code> at ≥80% confidence) for explicit
            nudity, graphic nudity, sexual activity, and graphic violence.
          </li>
          <li>
            <strong>Quarantined review &amp; 30-day evidence window:</strong>{" "}
            Rejected uploads are blocked from normal display and saved under a
            restricted <code>moderation-evidence/</code> prefix with a 30-day
            expiration timestamp (<code>evidenceExpiresAt</code>) so platform
            administrators can verify false positives or enforce repeat abuse
            rules.
          </li>
          <li>
            <strong>Workspace name safety:</strong> New workspace names undergo
            fast keyword screening followed by OpenAI{" "}
            <code>gpt-4o-mini</code> safety classification when flagged keywords
            appear.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: "ai-and-payment-safety",
    number: "04",
    title: "AI & Payment Data Boundaries",
    content: (
      <>
        <ul>
          <li>
            <strong>User-triggered AI processing:</strong> Task enhancement and
            support draft refinement run only when you explicitly press the AI
            button. Knowledge Assistant RAG queries run only against indexed
            documentation chunks matching your role&apos;s visibility scope (
            <code>public</code>, <code>authenticated</code>,{" "}
            <code>workspace</code>, and admin docs only for admins).
          </li>
          <li>
            <strong>AI rate &amp; credit caps:</strong> Knowledge queries are
            throttled in Redis (20 requests/hour for standard users, 100/hour
            for admins), and workspace AI actions enforce monthly and 5-hour
            burst credit limits to prevent runaway spend or abuse.
          </li>
          <li>
            <strong>PCI handling via Stripe:</strong> Credit card details are
            collected directly by Stripe Checkout and the Stripe Customer
            Portal. Webhook updates at <code>/api/stripe/webhook</code> are
            verified cryptographically using Stripe webhook signatures (
            <code>stripe.webhooks.constructEvent</code>).
          </li>
        </ul>
      </>
    ),
  },
  {
    id: "honest-disclosure-and-reporting",
    number: "05",
    title: "Security Transparency & Vulnerability Reporting",
    content: (
      <>
        <LegalCallout title="Realistic Security Posture" tone="amber">
          NexSyncHub uses transport encryption (HTTPS/WSS), hashed credentials,
          RBAC, signed S3 URLs, CSP headers, and audit/security logs. Chat
          messages are stored encrypted at rest by our database host so search,
          activity timelines, and workspace continuity work across devices—they
          are <strong>not</strong> end-to-end encrypted (E2EE) zero-knowledge
          messages.
        </LegalCallout>
        <p>
          If you discover a security bug, broken access control, or suspicious
          workspace activity, please report it immediately via the{" "}
          <Link
            href="/support-center"
            className="text-indigo-300 underline decoration-indigo-400/40 underline-offset-4 hover:text-indigo-200"
          >
            Support Center
          </Link>{" "}
          (select <strong>Bug Report</strong> or{" "}
          <strong>Workspace Report</strong>) or email{" "}
          <a
            href="mailto:support@karanart.com"
            className="text-indigo-300 underline decoration-indigo-400/40 underline-offset-4 hover:text-indigo-200"
          >
            support@karanart.com
          </a>
          .
        </p>
      </>
    ),
  },
];

export default function DataSafetyPage() {
  return (
    <LegalPageShell
      activeHref="/data-safety"
      eyebrow="Legal · Data Safety"
      title="Data Safety & Security Architecture"
      subtitle="An honest, engineering-grounded view of how NexSyncHub protects accounts, files, AI prompts, payments, and workspaces in production."
      lastUpdated="November 28, 2026"
      scope="All data stored or processed across NexSyncHub services"
      highlights={highlights}
      sections={sections}
      cta={{
        eyebrow: "Report an issue",
        title: "Spotted a safety concern, unsafe file, or security bug?",
        description:
          "Send details directly to our Trust & Safety and engineering team through the Support Center so it enters a tracked review queue.",
        primaryLabel: "Report via Support Center",
        primaryHref: "/support-center",
        secondaryLabel: "View DPA & Subprocessors",
        secondaryHref: "/dpa",
      }}
    />
  );
}
