import { createClient } from "@supabase/supabase-js";

// Called once a day by a Vercel Cron Job (see vercel.json).
// Free Supabase projects pause after ~7 days with no activity, which takes
// sign-up, login and saving down. One tiny query a day keeps it awake.
// It uses the public key with no session, so the database answers
// "permission denied" (42501): that still proves it is awake, and it never
// reads anyone's data.
export async function GET(request: Request) {
  // If CRON_SECRET is set in Vercel, only Vercel's cron (which sends it) may call this.
  const secret = process.env.CRON_SECRET;
  if (secret && request.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ ok: false }, { status: 401 });
  }

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    { auth: { persistSession: false } },
  );
  const { error } = await supabase.from("study_sets").select("id").limit(1);

  if (error && error.code !== "42501") {
    return Response.json({ ok: false, error: error.message }, { status: 503 });
  }
  return Response.json({ ok: true, checkedAt: new Date().toISOString() });
}
