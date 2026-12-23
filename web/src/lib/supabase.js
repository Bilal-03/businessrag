import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

if (!isSupabaseConfigured) {
  console.warn('Supabase credentials missing. Check your web/.env file.');
}

// Use a harmless placeholder when unconfigured so the app renders an explicit
// setup alert instead of crashing during module import.
export const supabase = createClient(
  supabaseUrl || 'https://placeholder.invalid',
  supabaseAnonKey || 'placeholder-anon-key',
  {
    auth: {
      flowType: 'pkce',
      detectSessionInUrl: true,
      persistSession: true,
      autoRefreshToken: true,
    },
  },
);

export const getUserData = async (userId) => {
  if (!isSupabaseConfigured) return null;
  const { data, error } = await supabase.from('user_data').select('*').eq('id', userId).maybeSingle();
  if (error) console.error('Error fetching user data:', error);
  return data;
};

export const updateUserData = async (userId, updates) => {
  if (!isSupabaseConfigured) return;
  const { error } = await supabase.from('user_data').upsert({ id: userId, ...updates }, { onConflict: 'id' });
  if (error) console.error('Error updating user data:', error);
};
