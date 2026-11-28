"use client";

import Link from "next/link";
import { useActionState } from "react";
import { logInAction, signUpAction, type AuthState } from "@/app/auth-actions";

type Mode = "signup" | "login";

const INITIAL_STATE: AuthState = { error: null, email: "" };

export function AuthForm({ mode }: { mode: Mode }) {
  const isSignup = mode === "signup";
  // Server Actions: they read the form itself, so what was typed is always
  // sent, even if the page's JavaScript hadn't loaded yet. On success they
  // redirect to /app.
  const [state, formAction, loading] = useActionState(
    isSignup ? signUpAction : logInAction,
    INITIAL_STATE,
  );
  const error = state.error;

  return (
    <div className="mx-auto max-w-md px-4 py-12">
      <h1 className="text-2xl font-bold text-slate-900">
        {isSignup ? "Create your account" : "Log in"}
      </h1>
      <p className="mt-1 text-slate-700">
        {isSignup
          ? "Start turning your lecture slides into practice quizzes."
          : "Welcome back. Your study sets are waiting."}
      </p>

      <form
        action={formAction}
        className="mt-6 space-y-4 rounded-xl border border-slate-200 bg-white p-5"
      >
        <div>
          <label
            htmlFor={`${mode}-email`}
            className="block text-sm font-medium text-slate-800"
          >
            Email
          </label>
          <input
            id={`${mode}-email`}
            data-testid={`${mode}-email`}
            type="email"
            name="email"
            autoComplete="email"
            required
            // Uncontrolled: after an error React refills it with what was typed.
            defaultValue={state.email}
            className="mt-1 block min-h-11 w-full rounded-lg border border-slate-400 px-3 text-base"
          />
        </div>
        <div>
          <label
            htmlFor={`${mode}-password`}
            className="block text-sm font-medium text-slate-800"
          >
            Password
          </label>
          <input
            id={`${mode}-password`}
            data-testid={`${mode}-password`}
            type="password"
            name="password"
            autoComplete={isSignup ? "new-password" : "current-password"}
            required
            minLength={6}
            aria-describedby={isSignup ? "password-hint" : undefined}
            className="mt-1 block min-h-11 w-full rounded-lg border border-slate-400 px-3 text-base"
          />
          {isSignup && (
            <p id="password-hint" className="mt-1 text-sm text-slate-600">
              At least 6 characters.
            </p>
          )}
        </div>

        {error && (
          <p
            role="alert"
            className="rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-800"
          >
            {error}
          </p>
        )}

        <button
          type="submit"
          data-testid={`${mode}-submit`}
          disabled={loading}
          className="min-h-11 w-full rounded-lg bg-indigo-700 px-4 font-semibold text-white hover:bg-indigo-800 disabled:opacity-60"
        >
          {loading
            ? isSignup
              ? "Creating account…"
              : "Logging in…"
            : isSignup
              ? "Sign up"
              : "Log in"}
        </button>
      </form>

      <p className="mt-4 text-center text-sm text-slate-700">
        {isSignup ? "Already have an account? " : "New to QuizMe? "}
        <Link
          href={isSignup ? "/login" : "/signup"}
          className="font-medium text-indigo-700 underline underline-offset-2"
        >
          {isSignup ? "Log in" : "Sign up"}
        </Link>
      </p>
    </div>
  );
}
