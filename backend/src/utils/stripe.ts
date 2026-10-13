import Stripe from 'stripe';
import { AppError } from './errors';

// Pinned explicitly (not left to the SDK default) so a stripe package upgrade
// can never silently change the shape of webhook events or API responses.
// Matches the API version bundled with the installed stripe SDK.
export const STRIPE_API_VERSION = '2026-06-24.dahlia' as const;

let client: Stripe | null = null;

export const getStripe = (): Stripe => {
  if (client) return client;
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw new AppError('Payments are not configured', 500);
  client = new Stripe(key, { apiVersion: STRIPE_API_VERSION });
  return client;
};
