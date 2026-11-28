"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { StudySetSummary } from "@/lib/quiz";
import { MaterialSize } from "@/components/material-size";
import { SlidesUpload } from "@/components/slides-upload";
import { createStudySet, type CreateSetState } from "./actions";

const INITIAL_STATE: CreateSetState = { error: null, title: "" };

export function StudySetsManager({
  initialSets,
  loadError,
}: {
  initialSets: StudySetSummary[];
  loadError: string | null;
}) {
  // The form calls a Server Action, so it saves even if it is submitted
  // before this page's JavaScript has loaded.
  const [state, formAction, saving] = useActionState(createStudySet, INITIAL_STATE);
  const [material, setMaterial] = useState("");
  const [deleteError, setDeleteError] = useState<string | null>(null);
  // The list comes from the server (refreshed after each create); sets
  // deleted on this page are hidden straight away.
  const [deletedIds, setDeletedIds] = useState<Set<string>>(new Set());
  const sets = initialSets.filter((s) => !deletedIds.has(s.id));

  // A new set showed up at the top of the list (just created): empty the
  // material box for the next one.
  const newestId = initialSets[0]?.id ?? null;
  const [seenNewestId, setSeenNewestId] = useState(newestId);
  if (newestId !== seenNewestId) {
    setSeenNewestId(newestId);
    setMaterial("");
  }

  const error = state.error ?? deleteError ?? loadError;

  async function handleDelete(set: StudySetSummary) {
    if (!window.confirm(`Delete "${set.title}"? This cannot be undone.`)) return;
    const { error } = await createClient()
      .from("study_sets")
      .delete()
      .eq("id", set.id);
    if (error) {
      setDeleteError("Could not delete the study set. Please try again.");
      return;
    }
    setDeleteError(null);
    setDeletedIds((prev) => new Set(prev).add(set.id));
  }

  return (
    <>
      <form
        action={formAction}
        className="mt-6 space-y-4 rounded-xl border border-slate-200 bg-white p-5"
      >
        <div>
          <label
            htmlFor="set-title"
            className="block text-sm font-medium text-slate-800"
          >
            Study set title
          </label>
          <input
            id="set-title"
            data-testid="core-input"
            type="text"
            name="title"
            required
            maxLength={200}
            // Uncontrolled: React clears it after a successful create and
            // puts the typed title back (state.title) after an error.
            key={newestId ?? "none"}
            defaultValue={state.title}
            placeholder="e.g. Microeconomics midterm – Ch. 1-4"
            className="mt-1 block min-h-11 w-full rounded-lg border border-slate-400 px-3 text-base placeholder:text-slate-500"
          />
        </div>
        <div className="space-y-3">
          {/* Adds text to the box below; never touches the title or saving. */}
          <SlidesUpload
            onText={(text) =>
              setMaterial((prev) =>
                prev.trim() ? `${prev.trimEnd()}\n\n${text}` : text,
              )
            }
          />
          <div>
            <label
              htmlFor="set-material"
              className="block text-sm font-medium text-slate-800"
            >
              Paste your slides or notes{" "}
              <span className="font-normal text-slate-600">(optional)</span>
            </label>
            <textarea
              id="set-material"
              name="material"
              rows={4}
              value={material}
              onChange={(e) => setMaterial(e.target.value)}
              aria-describedby={material ? "set-material-size" : undefined}
              className="mt-1 block w-full rounded-lg border border-slate-400 px-3 py-2 text-base"
            />
            {material && (
              <MaterialSize id="set-material-size" material={material} />
            )}
          </div>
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
          data-testid="core-submit"
          disabled={saving}
          className="min-h-11 w-full rounded-lg bg-indigo-700 px-4 font-semibold text-white hover:bg-indigo-800 disabled:opacity-60 sm:w-auto"
        >
          {saving ? "Creating…" : "Create study set"}
        </button>
      </form>

      <section aria-labelledby="sets-heading" className="mt-8">
        <h2 id="sets-heading" className="text-lg font-semibold text-slate-900">
          Your study sets
        </h2>
        {sets.length === 0 ? (
          <p className="mt-3 text-slate-700">
            No study sets yet. Create your first one above.
          </p>
        ) : (
          <ul className="mt-3 space-y-3">
            {sets.map((set) => (
              <li
                key={set.id}
                className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-3"
              >
                <Link
                  href={`/app/sets/${set.id}`}
                  data-testid="core-item"
                  className="min-w-0 flex-1 break-words rounded px-1 py-2 font-medium text-indigo-800 underline-offset-2 hover:underline"
                >
                  {set.title}
                </Link>
                <button
                  type="button"
                  onClick={() => handleDelete(set)}
                  aria-label={`Delete study set ${set.title}`}
                  className="min-h-11 shrink-0 rounded-lg border border-slate-300 px-3 text-sm font-medium text-red-800 hover:bg-red-50"
                >
                  Delete
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
