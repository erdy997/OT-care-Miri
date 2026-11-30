import { supabase } from '@/lib/supabase';

export async function signIn(email: string, password: string) {
  const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
  if (error) throw error;
  return data.session;
}

export async function signOut() {
  await supabase.auth.signOut();
}

/** Whether the signed-in user is on the OT CARE allow-list (RLS limits this to their own row). */
export async function checkAuthorised(userId: string): Promise<boolean> {
  const { data, error } = await supabase.from('authorised_users').select('user_id').eq('user_id', userId).maybeSingle();
  if (error) throw error;
  return !!data;
}
