"use client";

import LegalPageShell, {
  LegalCallout,
  LegalTable,
  type LegalHighlight,
  type LegalSection,
} from "@/components/legal/LegalPageShell";

const highlights: LegalHighlight[] = [
  {
    icon: "cookie",
    label: "Essential Only",
    value: "Session & CSRF cookies",
    detail:
      "HTTP cookies are limited to NextAuth authentication, CSRF validation, callback routing, and security/payment flows.",
  },
  {
    icon: "shield",
    label: "Zero Ad Pixels",
    value: "No tracking beacons",
    detail:
      "NexSyncHub does not load Google Ads, Meta Pixel, behavioral retargeting scripts, or cross-site ad cookies.",
  },
  {
    icon: "lock",
    label: "Local Preferences",
    value: "Browser-only UI state",
    detail:
      "Notification mute toggles, banner dismissals, and remembered quick-switch accounts stay locally in your browser.",
  },
  {
    icon: "database",
    label: "Full Transparency",
    value: "Exact keys listed",
    detail:
      "Every cookie family and browser storage key actively read or written by the application is documented below.",
  },
];

const sections: LegalSection[] = [
  {
    id: "how-we-use-cookies",
    number: "01",
    title: "How NexSyncHub Uses Cookies & Browser Storage",
    summary:
      "We keep browser persistence minimal: strictly necessary cookies for authentication and security, plus lightweight local storage for interface state.",
    content: (
      <>
        <p>
          Unlike ad-supported sites, NexSyncHub only uses cookies and browser
          storage (<code>localStorage</code> and <code>sessionStorage</code>)
          that are necessary to keep your account signed in, defend forms
          against bots, complete Stripe payments, and remember small interface
          preferences on your device.
        </p>
        <LegalCallout title="No Advertising or Cross-Site Profiling" tone="emerald">
          NexSyncHub does not place third-party marketing cookies or track your
          browsing across unrelated websites.
        </LegalCallout>
      </>
    ),
  },
  {
    id: "essential-cookies",
    number: "02",
    title: "Essential HTTP Cookies",
    summary:
      "Required for login sessions, cross-site request forgery (CSRF) protection, and secure sign-in redirects.",
    content: (
      <LegalTable
        headers={["Cookie Name", "Provider", "Purpose", "Duration"]}
        rows={[
          [
            "next-auth.session-token / __Secure-next-auth.session-token",
            "NexSyncHub (NextAuth)",
            "Stores your signed, encrypted JWT session token containing your user ID, username, avatar key, and role for authenticated dashboard and workspace access.",
            "Session / NextAuth JWT expiry",
          ],
          [
            "next-auth.csrf-token / __Host-next-auth.csrf-token",
            "NexSyncHub (NextAuth)",
            "Protects sign-in, sign-out, and session endpoints against Cross-Site Request Forgery (CSRF) attacks.",
            "Browser session",
          ],
          [
            "next-auth.callback-url / __Secure-next-auth.callback-url",
            "NexSyncHub (NextAuth)",
            "Remembers the destination URL (such as an invite link or workspace path) during login redirects.",
            "Browser session",
          ],
        ]}
      />
    ),
  },
  {
    id: "browser-storage",
    number: "03",
    title: "Browser LocalStorage & SessionStorage Keys",
    summary:
      "Functional client-side keys stored strictly on your device to avoid repetitive prompts and streamline account switching.",
    content: (
      <LegalTable
        headers={["Storage Key", "Storage Type", "Purpose"]}
        rows={[
          [
            "nexsynchub:remembered-accounts",
            "localStorage",
            "Stores display metadata (email, username, avatar key, last used timestamp) for previously used accounts on your device so you can switch accounts from the navbar menu.",
          ],
          [
            "nexsync_sound_muted",
            "localStorage",
            "Remembers whether you muted desktop notification sound alerts.",
          ],
          [
            "nexsynchub:newsletter:pending-email & nexsynchub:newsletter:verified",
            "localStorage",
            "Temporarily reflects footer newsletter verification status across tabs while confirming your email.",
          ],
          [
            "nexsync_notif_prompt_dismissed",
            "sessionStorage",
            "Prevents showing the desktop notification permission banner again after you dismiss it during the current tab session.",
          ],
          [
            "Announcement dismissal state",
            "sessionStorage",
            "Remembers that you closed a global platform announcement banner for the remainder of your browser session.",
          ],
        ]}
      />
    ),
  },
  {
    id: "third-party-contexts",
    number: "04",
    title: "Third-Party Security & Payment Contexts",
    content: (
      <>
        <p>
          Two external services may set their own strictly necessary cookies or
          storage tokens only when you interact with protected forms or billing:
        </p>
        <ul>
          <li>
            <strong>Cloudflare Turnstile:</strong> Loaded interactively when you
            focus or type into Login, Register, or Forgot Password fields to
            verify legitimate human requests and block automated spam.
          </li>
          <li>
            <strong>Stripe Checkout &amp; Billing Portal:</strong> Loaded when
            a workspace owner opens Stripe Checkout or the Stripe Customer
            Portal to complete or manage a paid subscription securely.
          </li>
        </ul>
        <p>
          Our Content Security Policy (<code>src/proxy.ts</code>) explicitly
          restricts script and frame origins so unauthorized third-party scripts
          cannot execute on NexSyncHub pages.
        </p>
      </>
    ),
  },
  {
    id: "managing-cookies",
    number: "05",
    title: "Managing or Clearing Cookies & Local Data",
    content: (
      <>
        <ul>
          <li>
            <strong>Clearing session cookies:</strong> Signing out via the user
            menu clears your active NextAuth session cookie and logs an{" "}
            <code>auth_logout</code> security event.
          </li>
          <li>
            <strong>Clearing remembered accounts or preferences:</strong> You
            can remove remembered accounts directly from the account switcher
            or clear <code>localStorage</code> / <code>sessionStorage</code> in
            your browser settings at any time.
          </li>
          <li>
            <strong>Blocking essential cookies:</strong> Disabling strictly
            necessary cookies in your browser will prevent signing into
            authenticated dashboards, workspaces, and admin tools, though public
            pages remain readable.
          </li>
        </ul>
      </>
    ),
  },
];

export default function CookiesPage() {
  return (
    <LegalPageShell
      activeHref="/cookies"
      eyebrow="Legal · Cookie Policy"
      title="Cookie Policy"
      subtitle="An exact inventory of the authentication cookies, security tokens, and browser storage keys NexSyncHub uses—without hidden marketing trackers."
      lastUpdated="November 28, 2026"
      scope="NexSyncHub web application and public site"
      highlights={highlights}
      sections={sections}
      cta={{
        eyebrow: "Privacy & storage",
        title: "Want to learn how stored data is protected on the server?",
        description:
          "Read our Data Safety overview for concrete details on password hashing, signed S3 URLs, login rate-limiting, and automated media moderation.",
        primaryLabel: "View Data Safety",
        primaryHref: "/data-safety",
        secondaryLabel: "Privacy Policy",
        secondaryHref: "/privacy",
      }}
    />
  );
}
