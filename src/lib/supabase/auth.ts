import type { SupabaseClient, User } from "@supabase/supabase-js";
import { createServerSupabaseClient } from "./server";

export type VerifiedJwtClaims = NonNullable<
  Awaited<ReturnType<SupabaseClient["auth"]["getClaims"]>>["data"]
>["claims"];

/**
 * Obtém claims verificados do JWT via getClaims() no servidor.
 * Nunca utiliza getSession() como fonte de autorização.
 */
export async function getVerifiedClaims(): Promise<VerifiedJwtClaims | null> {
  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return null;
  }

  const { data, error } = await supabase.auth.getClaims();
  if (error || !data) {
    return null;
  }

  return data.claims;
}

/**
 * Valida a identidade do usuário diretamente no servidor Auth (getUser()).
 * Obrigatório para operações autenticadas sensíveis e decisões de autorização no backend.
 */
export async function getVerifiedUser(): Promise<User | null> {
  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return null;
  }

  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) {
    return null;
  }

  return data.user;
}
