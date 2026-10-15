// Email settings read from the environment (functions, not constants, so they
// see the values dotenv loads at startup).

const trimSlash = (url: string) => url.replace(/\/+$/, '');

/** Public origin of the web app; every link in an email is built from it. */
export const appUrl = (): string => trimSlash(process.env.FRONTEND_URL || 'http://localhost:3000');

export const supportEmail = (): string => process.env.SUPPORT_EMAIL || 'support@altitudelearninglab.com';

/** Where the logo images are hosted (absolute URLs: mail clients cannot read relative ones). */
export const assetBase = (): string => `${trimSlash(process.env.EMAIL_ASSET_URL || `${appUrl()}/brand`)}/`;

/** "Altitude Learning Lab <hello@…>" for normal mail; the alerts address for finance alerts. */
export const fromAddress = (kind: 'default' | 'alerts' = 'default'): string | undefined =>
  (kind === 'alerts' ? process.env.EMAIL_FROM_ALERTS : undefined) || process.env.EMAIL_FROM || undefined;
