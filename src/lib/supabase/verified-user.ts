import type { SupabaseClient } from "@supabase/supabase-js";

type AuthClient = Pick<SupabaseClient, "auth">;
type UserResult = Awaited<ReturnType<AuthClient["auth"]["getUser"]>>;
const pending = new WeakMap<AuthClient, { token: string | undefined; promise: Promise<UserResult> }>();

/** Share simultaneous verification requests, never a previously verified user. */
export async function getVerifiedUser(client: AuthClient): Promise<UserResult> {
  const session = await client.auth.getSession();
  if (session.error) return { data: { user: null }, error: session.error };
  const token = session.data.session?.access_token;
  const existing = pending.get(client);
  if (existing && existing.token === token) return existing.promise;

  const promise = (async (): Promise<UserResult> => {
    const result = await client.auth.getUser();
    // A sign-out/account change while verification is in flight must not
    // deliver the former account to a newly mounted consumer.
    const current = await client.auth.getSession();
    if (current.error) return { data: { user: null }, error: current.error };
    if (current.data.session?.access_token !== token) return getVerifiedUser(client);
    return result;
  })().finally(() => {
    if (pending.get(client)?.promise === promise) pending.delete(client);
  });
  pending.set(client, { token, promise });
  return promise;
}
