import { MetadataRoute } from "next";

export default function sitemap(): MetadataRoute.Sitemap {
  const baseUrl = "https://www.nexsynchub.com";
  const routes = [
    "",
    "/about",
    "/features",
    "/pricing",
    "/support-center",
    "/terms",
    "/privacy",
    "/cookies",
    "/data-safety",
    "/dpa",
  ];

  return routes.map((route) => ({
    url: `${baseUrl}${route}`,
    lastModified: new Date(),
    changeFrequency: "weekly" as const,
    priority: route === "" ? 1.0 : 0.8,
  }));
}
