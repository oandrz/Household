// "Add an email" for a Telegram-only account: type the email, approve in the
// chat, then finish from the mailed link. The password is chosen on the page
// that link opens, never here: the chat approves an address, and a password
// typed in this browser would be chosen by whoever holds this session. The
// server signs every browser out when it completes, so the poll usually ends
// in a redirect to sign-in before "done" is ever seen.
import { useId, useState } from "react";
import { ApiError } from "../../api/client";
import { apiErrorMessage } from "../../api/errorMessage";
import { Field } from "../../components/Field";
import { FIELD_CONTROL_CLASS } from "../../components/fieldClasses";
import { useAddEmailStatus, useStartAddEmail } from "./useAddEmail";

const BUTTON_CLASS =
  "min-h-11 rounded-lg border border-hairline px-3 py-1.5 text-[13px] font-semibold text-ink lg:min-h-0";

// A 404 from start means the feature is off for this household (or the bot
// is not configured); the server's generic "not found" would read as a bug.
function startErrorMessage(err: unknown): string {
  if (err instanceof ApiError && err.status === 404) {
    return "Adding an email isn't available right now.";
  }
  return apiErrorMessage(err, "Couldn't start that. Please try again.");
}

export function AddEmailPanel() {
  const emailId = useId();
  const [email, setEmail] = useState("");
  const start = useStartAddEmail();
  const requestId = start.data?.id ?? null;
  const status = useAddEmailStatus(requestId);

  if (start.data) {
    const sentTo = start.data.email;
    const current = status.data?.status;
    return (
      <div className="flex flex-col gap-3 text-xs text-ink">
        {current === undefined && <p className="text-muted">Checking on your request…</p>}
        {current === "awaiting_chat" && (
          <p>Approve it in your Telegram chat. The link there works for 15 minutes.</p>
        )}
        {current === "awaiting_email" && (
          <p>
            Check {sentTo} for a link to finish. It works for an hour. You'll choose your
            password there.
          </p>
        )}
        {current === "done" && <p>Done. Sign in with {sentTo} and your new password.</p>}
        {current === "expired" && <p>That request ran out.</p>}
        {status.isError && (
          <p role="alert" className="text-[13px] text-danger">
            {apiErrorMessage(status.error, "Couldn't check on your request. Trying again…")}
          </p>
        )}
        <div>
          <button type="button" onClick={() => start.reset()} className={BUTTON_CLASS}>
            Start again
          </button>
        </div>
      </div>
    );
  }

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        start.mutate({ email: email.trim() });
      }}
    >
      <p className="text-xs text-ink">
        Add an email so you can sign in without Telegram. You'll choose a password when you
        finish from the email.
      </p>
      <Field label="Email" htmlFor={emailId}>
        <input id={emailId} type="email" autoComplete="email" value={email}
          onChange={(e) => setEmail(e.target.value)} className={FIELD_CONTROL_CLASS} />
      </Field>
      {start.isError && (
        <p role="alert" className="text-[13px] text-danger">
          {startErrorMessage(start.error)}
        </p>
      )}
      <div>
        <button type="submit" disabled={email.trim() === "" || start.isPending}
          className="min-h-11 rounded-lg bg-accent px-4 py-2 text-[13px] font-semibold text-white disabled:cursor-not-allowed disabled:opacity-60 lg:min-h-0">
          Add email
        </button>
      </div>
    </form>
  );
}
