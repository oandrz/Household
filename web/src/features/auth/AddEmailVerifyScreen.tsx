// Reached from the link mailed to the address being added
// (`${BaseURL}/account/email/verify?token=...`), after the owner approved in
// chat. Finishing is what attaches the address and the new password to the
// account, so it happens on the button, never on load: a mail scanner opening
// this URL must not spend the token.
//
// The server may also sign the account's other devices out. When it could not,
// that is said out loud, because the person believes they are now protected.
import { useRef } from "react";
import { AddEmailCard, headingClass, primaryButtonClass } from "./AddEmailCard";
import {
  addEmailErrorMessage,
  useVerifyEmail,
  useVerifyEmailPreview,
} from "./useAddEmailLinks";

export function AddEmailVerifyScreen({ token }: { token: string }) {
  const preview = useVerifyEmailPreview(token);
  const verify = useVerifyEmail();
  const firedRef = useRef(false);

  function onFinish() {
    if (firedRef.current) return;
    firedRef.current = true;
    verify.mutate({ token });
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
        <p role="alert" className="text-[13px] leading-relaxed text-danger">
          {addEmailErrorMessage(preview.error)}
        </p>
      </AddEmailCard>
    );
  }

  if (verify.isSuccess) {
    return (
      <AddEmailCard>
        <p role="status" className="mb-3 text-[14px] leading-relaxed">
          Done. You can now sign in with {verify.data.email} and your new password.
        </p>
        {!verify.data.signedOutEverywhere && (
          <p className="mb-3 text-[12.5px] leading-relaxed text-label">
            We couldn't sign out your other devices. Use Sign out everywhere in
            Settings.
          </p>
        )}
        <a href="/sign-in" className="text-[12.5px] font-medium text-accent">
          Go to sign in
        </a>
      </AddEmailCard>
    );
  }

  return (
    <AddEmailCard>
      <h1 className={headingClass}>
        Finish adding {preview.data.email} to your Hearth account?
      </h1>
      {verify.isError && (
        <p role="alert" className="mb-4 text-[13px] leading-relaxed text-danger">
          {addEmailErrorMessage(verify.error)}
        </p>
      )}
      {!verify.isError && (
        <button
          type="button"
          onClick={onFinish}
          disabled={verify.isPending}
          className={primaryButtonClass}
        >
          {verify.isPending ? "Finishing…" : "Finish"}
        </button>
      )}
    </AddEmailCard>
  );
}
