import PlatformSettings from "@/models/PlatformSettings";

const SETTINGS_CACHE_TTL_MS = 15_000;
let settingsCache: {
  value: Awaited<ReturnType<typeof PlatformSettings.findOne>> | null;
  expiresAt: number;
} | null = null;

export function invalidatePlatformSettingsCache() {
  settingsCache = null;
}

export async function getPlatformSettings(options?: { forUpdate?: boolean }) {
  const now = Date.now();
  if (!options?.forUpdate && settingsCache && settingsCache.expiresAt > now && settingsCache.value) {
    return settingsCache.value;
  }

  let settings = await PlatformSettings.findOne();

  // 🔥 Create singleton only when absent
  if (!settings) {
    settings = await PlatformSettings.create({
      allowRegistrations: true,
      maintenanceMode: false,
      allowWorkspaceInvites: true,
      allowWorkspaceCreation: true,
      announcementEnabled: false,
      announcementText: "",
      announcementType: "info",
      announcementStartAt: null,
      announcementEndAt: null,
    });
  } else {
    // 🔥 Backfill missing fields ONLY when undefined (never write on normal reads)
    let dirty = false;

    if (settings.allowWorkspaceInvites === undefined) {
      settings.allowWorkspaceInvites = true;
      dirty = true;
    }

    if (settings.allowWorkspaceCreation === undefined) {
      settings.allowWorkspaceCreation = true;
      dirty = true;
    }

    if (dirty) {
      await settings.save();
    }
  }

  if (!options?.forUpdate) {
    settingsCache = {
      value: settings,
      expiresAt: now + SETTINGS_CACHE_TTL_MS,
    };
  }

  return settings;
}