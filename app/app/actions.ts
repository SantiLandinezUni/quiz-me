"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { MAX_MATERIAL } from "@/lib/quiz";

export type CreateSetState = {
  error: string | null;
  // What was typed, so the title box keeps it when there is an error.
  title: string;
};

// Runs on the server. Because the form calls a Server Action, the browser can
// submit it even before the page's JavaScript has loaded (or with it off),
// so a fast click on "Create study set" always saves.
export async function createStudySet(
  _prev: CreateSetState,
  formData: FormData,
): Promise<CreateSetState> {
  const title = String(formData.get("title") ?? "").trim();
  const material = String(formData.get("material") ?? "");
  const fail = (error: string): CreateSetState => ({ error, title });

  if (!title) return fail("Please give your study set a title.");
  if (title.length > 200) return fail("Please keep the title under 200 characters.");
  if (material.trim().length > MAX_MATERIAL) {
    return fail(
      `That's too much material at once: the limit is ${MAX_MATERIAL.toLocaleString()} characters. Split it into smaller study sets.`,
    );
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return fail("Your session has expired. Please log in again.");

  // user_id is filled in by the database (auth.uid()) and checked by RLS.
  const { error } = await supabase.from("study_sets").insert({ title, material });
  if (error) return fail("Could not save the study set. Please try again.");

  // Load /app again with the new set in the list. Without JavaScript this is
  // a normal page load, so the item always shows up.
  revalidatePath("/app");
  redirect("/app");
}
