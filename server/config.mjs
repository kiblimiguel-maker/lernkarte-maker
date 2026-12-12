// Keep readiness checks independent of both SDKs. The same validated address is
// used for user tokens and for privileged server requests.
export function readSupabaseUrl(env) {
  const address = (env.SUPABASE_URL || env.VITE_SUPABASE_URL || '').trim();
  try {
    const url = new URL(address);
    if (url.username || url.password || url.search || url.hash) return null;
    const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    if (url.protocol !== 'https:' && !(loopback && url.protocol === 'http:')) return null;
    return url.href;
  } catch {
    return null;
  }
}

export const readPublicKey = env => (
  env.SUPABASE_PUBLISHABLE_KEY || env.SUPABASE_ANON_KEY ||
  env.VITE_SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_ANON_KEY || ''
).trim();
export const readSecretKey = env => (env.SUPABASE_SECRET_KEY || env.SUPABASE_SERVICE_ROLE_KEY || '').trim();

export function supabaseConfigured(env = process.env) {
  return Boolean(readSupabaseUrl(env) && readPublicKey(env) && readSecretKey(env));
}

export function getDonationAppOrigin(env = process.env) {
  try {
    const url = new URL(env.APP_BASE_URL || '');
    if (url.username || url.password) return null;
    return url.protocol === 'https:' || (url.protocol === 'http:' && url.hostname === 'localhost') ? url.origin : null;
  } catch {
    return null;
  }
}

export function isDonationCheckoutConfigured(env = process.env) {
  return Boolean(env.STRIPE_SECRET_KEY?.trim() && env.STRIPE_WEBHOOK_SECRET?.trim() &&
    getDonationAppOrigin(env) && supabaseConfigured(env));
}
