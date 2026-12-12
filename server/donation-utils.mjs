import Stripe from 'stripe';
import { getDonationAppOrigin } from './config.mjs';

export { getDonationAppOrigin, isDonationCheckoutConfigured } from './config.mjs';
export { json } from './http.mjs';
export { getAuthenticatedUser, getServiceClient as getDonationEventStore } from './supabase.mjs';

export function getStripe() {
  const secretKey = process.env.STRIPE_SECRET_KEY?.trim();
  if (!secretKey) throw new Error('STRIPE_NOT_CONFIGURED');
  return new Stripe(secretKey);
}

export function isAllowedAppOrigin(request) {
  const appOrigin = getDonationAppOrigin();
  return Boolean(appOrigin && request.headers.get('origin') === appOrigin);
}
