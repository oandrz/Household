// "Add an email" for a Telegram-only account: type the email and a new
// password, approve in the chat, then finish from the mailed link. The server
// signs every browser out when it completes, so the poll usually ends in a
// redirect to sign-in before "done" is ever seen.
import { useId, useState } from "react";
import { apiErrorMessage } from "../../api/errorMessage";
import { Field } from "../../components/Field";
import { FIELD_CONTROL_CLASS } from "../../components/fieldClasses";
import { useAddEmailStatus, useStartAddEmail } from "./useAddEmail";

const MIN_PASSWORD_LENGTH = 12;

const BUTTON_CLASS =
  "min-h-11 rounded-lg border border-hairline px-3 py-1.5 text-[13px] font-semibold text-ink lg:min-h-0";

export function AddEmailPanel() {
  const emailId = useId();
  const passwordId = useId();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [tooShort, setTooShort] = useState(false);
  const start = useStartAddEmail();
  const requestId = start.data?.id ?? null;
  const status = useAddEmailStatus(requestId);

  function startAgain() {
    start.reset();
    setPassword("");
    setTooShort(false);
  }

  if (start.data) {
    const sentTo = start.data.email;
    const current = status.data?.status ?? "awaiting_chat";
    return (
      <div className="flex flex-col gap-3 text-xs text-ink">
        {current === "awaiting_chat" && (
          <p>Approve it in your Telegram chat. The link there works for 15 minutes.</p>
        )}
        {current === "awaiting_email" && <p>Check {sentTo} for a link to finish. It works for an hour.</p>}
        {current === "done" && <p>Done. Sign in with {sentTo} and your new password.</p>}
        {current === "expired" && <p>That request ran out.</p>}
        {status.isError && (
          <p role="alert" className="text-[11px] text-danger">
            {apiErrorMessage(status.error, "Couldn't check on your request. Try again.")}
          </p>
        )}
        <div>
          <button type="button" onClick={startAgain} className={BUTTON_CLASS}>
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
        if (password.length < MIN_PASSWORD_LENGTH) {
          setTooShort(true);
          return;
        }
        setTooShort(false);
        start.mutate({ email: email.trim(), password });
      }}
    >
      <p className="text-xs text-ink">Add an email so you can sign in without Telegram.</p>
      <Field label="Email" htmlFor={emailId}>
        <input id={emailId} type="email" autoComplete="email" value={email}
          onChange={(e) => setEmail(e.target.value)} className={FIELD_CONTROL_CLASS} />
      </Field>
      <Field label="New password" htmlFor={passwordId}>
        <input id={passwordId} type="password" autoComplete="new-password" value={password}
          onChange={(e) => setPassword(e.target.value)} className={FIELD_CONTROL_CLASS} />
        <p className="text-xs text-muted">At least 12 characters</p>
      </Field>
      {tooShort && (
        <p role="alert" className="text-[11px] text-danger">
          The password needs at least {MIN_PASSWORD_LENGTH} characters.
        </p>
      )}
      {start.isError && (
        <p role="alert" className="text-[11px] text-danger">
          {apiErrorMessage(start.error, "Couldn't start that. Please try again.")}
        </p>
      )}
      <div>
        <button type="submit" disabled={email.trim() === "" || password === "" || start.isPending}
          className="min-h-11 rounded-lg bg-accent px-4 py-2 text-[13px] font-semibold text-white disabled:cursor-not-allowed disabled:opacity-60 lg:min-h-0">
          Add email
        </button>
      </div>
    </form>
  );
}
