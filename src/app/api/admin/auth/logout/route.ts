import { NextResponse } from "next/server";
import { ADMIN_NO_STORE_HEADERS } from "@/lib/admin/security";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function POST(): Promise<NextResponse> {
  const supabase = await createServerSupabaseClient();
  if (supabase) {
    try {
      await supabase.auth.signOut({ scope: "local" });
    } catch {
      // Falha transitória não deve impedir a resposta de encerramento local.
    }
  }

  return NextResponse.json(
    { ok: true },
    { status: 200, headers: ADMIN_NO_STORE_HEADERS },
  );
}
