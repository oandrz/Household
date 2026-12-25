// The text typed into one amount field, and the rules for saving it. The field
// itself (AmountField.tsx) only draws what this answers and passes on the keys.
//
// The rule everything here serves: what a person typed is only ever dropped
// because it was saved, because it changed nothing, or because they pressed
// Escape or took a suggested amount instead. A reply from the server never
// touches text edited since it was sent.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { apiErrorMessage } from "../../api/errorMessage";
import { type ParsedAmount, parseBudgetAmount } from "./budgetAmount";
import { BUDGET_COPY } from "./budgetCopy";
import { minorUnitsToInputValue } from "./formatMoney";
import { useUnsavedAmounts } from "./UnsavedAmounts";

export type AmountProblem = Exclude<ParsedAmount["kind"], "blank" | "ok">;

// `problem` is why the text could not be saved, once that has been tried.
// Every edit makes a new Draft, so comparing two with === asks "has this been
// edited since?", which comparing the amounts cannot: "900.0" on its way to
// "900.05" is still 900.
type Draft = { text: string; problem: string | null };

type Sent = { minor: number | null; draft: Draft; settled: Promise<boolean> };

type AmountDraftOptions = {
  id: string;
  label: string;
  valueMinor: number | null;
  currency: string;
  messageFor(problem: AmountProblem): string;
  onSave(minor: number | null): Promise<void>;
};

export function useAmountDraft({ id, label, valueMinor, currency, messageFor, onSave }: AmountDraftOptions) {
  // Everything known about the field. A ref, because it is read before React
  // has re-rendered: by the blur that Enter causes when it moves focus, by a
  // save that has just been answered, and by the page asking what is unsaved.
  const now = useRef({
    // What is being typed, or null when the field shows the stored amount.
    draft: null as Draft | null,
    // The amount the server holds, as far as this field knows.
    storedMinor: valueMinor,
    // The last save, until it is answered.
    sent: null as Sent | null,
    // A number refused while newer text was being typed. Escape shows it.
    refused: null as Draft | null,
  });
  // The part of it that is drawn. Only `change` and the effect below set it.
  const [shown, setShown] = useState({ draft: null as Draft | null, storedMinor: valueMinor });

  function change(changes: Partial<typeof now.current>) {
    Object.assign(now.current, changes);
    setShown({ draft: now.current.draft, storedMinor: now.current.storedMinor });
  }

  // A save sets storedMinor itself, a moment before the page passes the new
  // value down, so the old number never flashes back in between. This is how
  // every other new value arrives. A layout effect, so it is never painted late.
  useLayoutEffect(() => {
    now.current.storedMinor = valueMinor;
    setShown((last) => ({ ...last, storedMinor: valueMinor }));
  }, [valueMinor]);

  function edit(text: string) {
    change({ draft: { text, problem: null } });
  }

  // Drops what is being typed. A number already sent cannot be taken back, so
  // that one shows again until it is answered. One refused in the meantime
  // shows with its reason, or it would be lost without a word; dropping that
  // too takes a second Escape.
  function revert() {
    const { sent, refused } = now.current;
    change({ draft: sent?.draft ?? refused, refused: null });
  }

  // Saves an amount that was picked instead of typed. It takes the place of the
  // text and its message, and from there on is like any typed number: pressing
  // twice sends it once, and a refusal shows under the field.
  function pick(minor: number) {
    edit(minorUnitsToInputValue(minor, currency));
    void commit();
  }

  // Saves what is typed. Answers true once the server holds it, and false when
  // it cannot be saved or the server refuses it. A bad number is marked before
  // the first wait, so hasProblem() is right as soon as this returns.
  async function commit(): Promise<boolean> {
    const { draft, sent, storedMinor } = now.current;
    if (!draft) return true;

    const typed = parseBudgetAmount(draft.text, currency);
    if (typed.kind !== "ok" && typed.kind !== "blank") {
      change({ draft: { text: draft.text, problem: messageFor(typed.kind) } });
      return false;
    }
    const minor = typed.kind === "ok" ? typed.minor : null;

    // "Unchanged" is measured from the last amount sent, not the one stored:
    // the blur after Enter must not send it twice, and typing the old number
    // back over a pending save is a change.
    if (sent) {
      if (sent.minor !== minor) return send(draft.text, minor);
      // The person is done with this text too, so the reply may tidy it.
      sent.draft = draft;
      return sent.settled;
    }
    if (minor !== storedMinor) return send(draft.text, minor);
    change({ draft: null, refused: null });
    return true;
  }

  function send(text: string, minor: number | null): Promise<boolean> {
    const draft: Draft = { text, problem: null };
    const sent: Sent = {
      minor,
      draft,
      settled: onSave(minor).then(
        () => handleSaved(sent),
        (reason: unknown) => handleRefused(sent, reason),
      ),
    };
    change({ draft, sent, refused: null });
    return sent.settled;
  }

  function handleSaved(sent: Sent): boolean {
    change({ storedMinor: sent.minor });
    // Once a later save is on its way, that one settles the field.
    if (now.current.sent !== sent) return true;
    const isEditedSince = now.current.draft !== sent.draft;
    change({ sent: null, draft: isEditedSince ? now.current.draft : null });
    return true;
  }

  function handleRefused(sent: Sent, reason: unknown): boolean {
    if (now.current.sent !== sent) return false;
    const refused: Draft = {
      text: sent.draft.text,
      problem: apiErrorMessage(reason, BUDGET_COPY.amountSaveError),
    };
    // Newer text is not what was refused, so it is not marked.
    const isEditedSince = now.current.draft !== sent.draft;
    change(isEditedSince ? { sent: null, refused } : { sent: null, draft: refused });
    return false;
  }

  function hasUnsaved(): boolean {
    const { draft, sent, storedMinor } = now.current;
    if (sent) return true;
    if (!draft) return false;
    const typed = parseBudgetAmount(draft.text, currency);
    if (typed.kind === "blank") return storedMinor !== null;
    return typed.kind !== "ok" || typed.minor !== storedMinor;
  }

  // The register calls these long after the render that registered the field,
  // so it goes through a ref to reach the latest ones.
  const { register } = useUnsavedAmounts();
  const latest = useRef({ hasUnsaved, commit });
  useEffect(() => {
    latest.current = { hasUnsaved, commit };
  });
  useEffect(
    () =>
      register(id, {
        label,
        hasUnsaved: () => latest.current.hasUnsaved(),
        commit: () => latest.current.commit(),
      }),
    [register, id, label],
  );

  const storedText = shown.storedMinor === null ? "" : minorUnitsToInputValue(shown.storedMinor, currency);
  return {
    text: shown.draft?.text ?? storedText,
    problem: shown.draft?.problem ?? null,
    edit,
    revert,
    pick,
    commit,
    // For code in the same key press as commit(), before `problem` is redrawn.
    hasProblem: () => now.current.draft?.problem != null,
  };
}
