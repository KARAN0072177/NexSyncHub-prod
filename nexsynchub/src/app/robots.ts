import { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  const baseUrl = "https://www.nexsynchub.com";

  return {
    rules: [
      {
        userAgent: "*",
        allow: [
          "/",
          "/about",
          "/features",
          "/pricing",
          "/support-center",
          "/terms",
          "/privacy",
          "/cookies",
          "/data-safety",
          "/dpa",
        ],
        disallow: [
          "/admin",
          "/dashboard",
          "/api",
          "/invite",
          "/login",
          "/register",
          "/forgot-password",
          "/reset-password",
          "/set-username",
          "/verify-email",
          "/verify-reset-otp",
        ],
      },
    ],
    sitemap: `${baseUrl}/sitemap.xml`,
  };
}
