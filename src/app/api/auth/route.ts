function legacyAuthRemoved() {
  return Response.json(
    { error: "Este endpoint foi removido. Use a autenticação Supabase por username." },
    { status: 410, headers: { "Cache-Control": "no-store" } },
  );
}

/** Authentication is exclusively handled by the username-auth Edge Function. */
export async function GET() {
  return legacyAuthRemoved();
}

export async function POST() {
  return legacyAuthRemoved();
}
