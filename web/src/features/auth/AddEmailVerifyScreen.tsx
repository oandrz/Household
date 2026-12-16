// Reached from the link mailed to the address being added
// (`${BaseURL}/account/email/verify?token=...`), after the owner approved in
// chat. Finishing is what attaches the address to the account, so it happens
// on the button, never on load: a mail scanner opening this URL must not spend
// the token.
//
// The password is chosen here, not in Settings. The chat approved an address;
// only the person holding this mailbox gets to choose the password, so a
// stolen browser session that started the request cannot.
//
// The server always ends the account's sessions when it finishes. When the
// rest of the cut-off (old sign-in links, pending chat links) failed, that is
// said out loud, because the person believes they are now protected.
import { useId, useRef, useState } from "react";
import { EmailAddress } from "../../components/EmailAddress";
import {
  AddEmailCard,
  AddressLine,
  DeadLinkActions,
  headingClass,
  noteClass,
  primaryButtonClass,
} from "./AddEmailCard";
import {
  addEmailErrorMessage,
  isDeadLink,
  useVerifyEmail,
  useVerifyEmailPreview,
} from "./useAddEmailLinks";

const MIN_PASSWORD_LENGTH = 12;

export function AddEmailVerifyScreen({ token }: { token: string }) {
  const preview = useVerifyEmailPreview(token);
  const verify = useVerifyEmail();
  const passwordId = useId();
  const [password, setPassword] = useState("");
  const [tooShort, setTooShort] = useState(false);
  // Stops a double click sending twice. Let go after any failure except a
  // dead link, so a refused password can be fixed and sent again.
  const firedRef = useRef(false);

  function onFinish() {
    if (firedRef.current) return;
    if (password.length < MIN_PASSWORD_LENGTH) {
      setTooShort(true);
      return;
    }
    setTooShort(false);
    firedRef.current = true;
    verify.mutate(
      { token, password },
      {
        onError: (err) => {
          if (!isDeadLink(err)) firedRef.current = false;
        },
      },
    );
  }

  // Success comes first: the token is spent now, so the preview would 410
  // if it were ever read again. That must not hide "Done".
  if (verify.isSuccess) {
    return (
      <AddEmailCard>
        <p role="status" className="mb-3 text-[14px] leading-relaxed">
          Done. You can now sign in with <EmailAddress address={verify.data.email} /> and
          your new password.
        </p>
        {!verify.data.signedOutEverywhere && (
          <p className="mb-3 text-[12.5px] leading-relaxed text-label">
            Your other devices are signed out, but we couldn't cancel every
            old sign-in link. Use Sign out everywhere in Settings.
          </p>
        )}
        <a href="/sign-in" className={primaryButtonClass}>
          Go to sign in
        </a>
      </AddEmailCard>
    );
  }

  if (preview.isPending) {
    return (
      <AddEmailCard>
        <p className="text-[13px] text-muted">Checking your link…</p>
      </AddEmailCard>
    );
  }

  if (preview.isError) {
    return (
      <AddEmailCard>
        {isDeadLink(preview.error) ? (
          <DeadLinkActions />
        ) : (
          <p role="alert" className="text-[13px] leading-relaxed text-danger">
            {addEmailErrorMessage(preview.error)}
          </p>
        )}
      </AddEmailCard>
    );
  }

  if (verify.isError && isDeadLink(verify.error)) {
    return (
      <AddEmailCard>
        <DeadLinkActions />
      </AddEmailCard>
    );
  }

  return (
    <AddEmailCard>
      <h1 className={headingClass}>
        Finish adding this email to {preview.data.displayName}'s Hearth account?
      </h1>
      <AddressLine address={preview.data.email} />
      <p className={`mb-4 ${noteClass}`}>
        If you didn't ask for this, close this page. Nothing changes.
      </p>
      <form
        noValidate
        className="flex flex-col gap-3 text-left"
        onSubmit={(e) => {
          e.preventDefault();
          onFinish();
        }}
      >
        <div className="flex flex-col gap-1.5">
          <div className="flex items-baseline justify-between">
            <label htmlFor={passwordId} className="text-xs font-semibold text-label">
              New password
            </label>
            <div className="text-[11.5px] text-muted">At least 12 characters</div>
          </div>
          <input
            id={passwordId}
            type="password"
            autoComplete="new-password"
            maxLength={256}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="rounded-lg border border-hairline bg-card px-3.5 py-2.5 text-[13.5px]"
          />
        </div>
        {tooShort && (
          <p role="alert" className="text-[13px] leading-relaxed text-danger">
            The password needs at least {MIN_PASSWORD_LENGTH} characters.
          </p>
        )}
        {verify.isError && (
          <p role="alert" className="text-[13px] leading-relaxed text-danger">
            {addEmailErrorMessage(verify.error)}
          </p>
        )}
        <button
          type="submit"
          disabled={verify.isPending}
          className={primaryButtonClass}
        >
          {verify.isPending ? "Finishing…" : "Finish"}
        </button>
      </form>
    </AddEmailCard>
  );
}
