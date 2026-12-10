export type AdConfig = Readonly<{
  enabled: boolean;
  ownerAuthorized: boolean;
  googleApproved: boolean;
  publisherId: string;
  // Add only published, reviewed French article paths. Keys are exact URLs.
  placements: Readonly<Record<string, string>>;
}>;

export const defaultAdConfig: AdConfig = {
  enabled: false,
  ownerAuthorized: false,
  googleApproved: false,
  publisherId: '',
  placements: {},
};

export function eligibleSlot(config: AdConfig, language: string, path: string) {
  if (
    !config.enabled ||
    !config.ownerAuthorized ||
    !config.googleApproved ||
    language !== 'fr' ||
    !/^\/fr\/magazine\/[a-z0-9]+(?:-[a-z0-9]+)*\/$/.test(path) ||
    !/^ca-pub-\d{16}$/.test(config.publisherId) ||
    !Object.hasOwn(config.placements, path)
  ) {
    return null;
  }

  const slot = config.placements[path];
  return slot && /^\d{1,20}$/.test(slot) ? slot : null;
}
