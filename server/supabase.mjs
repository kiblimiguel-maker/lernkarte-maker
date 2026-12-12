import { createClient, isAuthRetryableFetchError } from '@supabase/supabase-js';
import { readPublicKey, readSecretKey, readSupabaseUrl } from './config.mjs';
import { json } from './http.mjs';

export const isUuid = value => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
const options = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };

export function getServiceClient(env = process.env) {
  const url = readSupabaseUrl(env);
  const key = readSecretKey(env);
  if (!url || !key) throw new Error('SUPABASE_SERVER_KEY_NOT_CONFIGURED');
  return createClient(url, key, options);
}

export function bearerToken(request) {
  return request.headers.get('authorization')?.match(/^Bearer\s+(\S+)$/i)?.[1];
}

export async function getAuthenticatedUser(request) {
  const token = bearerToken(request);
  if (!token) return { error: json({ error: 'Bitte melde dich an, um fortzufahren.' }, 401) };

  const url = readSupabaseUrl(process.env);
  const key = readPublicKey(process.env);
  if (!url || !key) throw new Error('SUPABASE_NOT_CONFIGURED');

  const supabase = createClient(url, key, options);
  const { data, error } = await supabase.auth.getUser(token);
  if (isAuthRetryableFetchError(error) || error?.status === 429 || error?.status >= 500 ||
      (!error && !isUuid(data?.user?.id))) {
    return { error: json({ error: 'Die Anmeldung ist gerade nicht überprüfbar. Bitte versuche es in Kürze erneut.' }, 503) };
  }
  if (error) return { error: json({ error: 'Deine Anmeldung konnte nicht geprüft werden. Bitte melde dich erneut an.' }, 401) };
  return { user: data.user };
}
