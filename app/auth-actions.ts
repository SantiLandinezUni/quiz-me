"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export type AuthState = {
  error: string | null;
  // What was typed, so the email box keeps it when there is an error.
  email: string;
};

// Sign-up and login run on the server and read what is really in the form.
// So they work even if someone types and clicks before the page's JavaScript
// has loaded, and the password is always sent in a POST, never in the URL.
// The Supabase server client saves the session cookie, then we go to /app.

function readForm(formData: FormData) {
  return {
    email: String(formData.get("email") ?? "").trim(),
    password: String(formData.get("password") ?? ""),
  };
}

export async function signUpAction(
  _prev: AuthState,
  formData: FormData,
): Promise<AuthState> {
  const { email, password } = readForm(formData);
  if (!email || !password) return { error: "Please enter your email and a password.", email };
  if (password.length < 6) return { error: "Your password needs at least 6 characters.", email };

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({ email, password });
  if (error) return { error: error.message, email };
  if (!data.session) {
    // Only happens if "Confirm email" is still on in Supabase.
    return {
      error:
        "Account created, but no session was returned. Email confirmation must be turned off in Supabase.",
      email,
    };
  }
  redirect("/app");
}

export async function logInAction(
  _prev: AuthState,
  formData: FormData,
): Promise<AuthState> {
  const { email, password } = readForm(formData);
  if (!email || !password) return { error: "Please enter your email and password.", email };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
    return {
      error:
        error.message === "Invalid login credentials"
          ? "Wrong email or password. Please try again."
          : error.message,
      email,
    };
  }
  redirect("/app");
}
