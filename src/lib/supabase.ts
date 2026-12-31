import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL?.trim();
const supabasePublishableKey =
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim();

export const isSupabaseConfigured = Boolean(
  supabaseUrl && supabasePublishableKey,
);

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl, supabasePublishableKey)
  : null;

if (supabase) {
  const client = supabase;
  client.auth.onAuthStateChange((_event, session) => {
    void client.realtime.setAuth(session?.access_token ?? '');
  });
}

let pendingAuthPromise: Promise<string> | null = null;

export function requireSupabase(): SupabaseClient {
  if (!supabase) {
    throw new Error(
      'Configura VITE_SUPABASE_URL e VITE_SUPABASE_PUBLISHABLE_KEY nel file .env',
    );
  }
  return supabase;
}

export async function ensureAnonymousSession(): Promise<string> {
  const client = requireSupabase();

  if (pendingAuthPromise) {
    return pendingAuthPromise;
  }

  pendingAuthPromise = (async () => {
    const { data: sessionData, error: sessionError } =
      await client.auth.getSession();

    if (!sessionError && sessionData.session?.user?.id) {
      await client.realtime.setAuth(sessionData.session.access_token);
      return sessionData.session.user.id;
    }

    const { data, error } = await client.auth.signInAnonymously();
    if (error) {
      const msg = error.message ?? '';
      const code = error.code ?? '';
      if (
        code === 'anonymous_provider_disabled' ||
        /anonymous/i.test(msg)
      ) {
        throw new Error(
          'Autenticazione anonima disabilitata: attiva "Allow anonymous sign-ins" in Supabase Dashboard (Authentication → Providers).',
        );
      }
      throw new Error(`Errore autenticazione sessione: ${msg}`);
    }

    if (!data.session?.access_token || !data.user?.id) {
      throw new Error('Impossibile inizializzare una sessione anonima valida');
    }

    await client.realtime.setAuth(data.session.access_token);
    return data.user.id;
  })().finally(() => {
    pendingAuthPromise = null;
  });

  return pendingAuthPromise;
}
