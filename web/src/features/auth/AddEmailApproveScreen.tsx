// Reached from the link the Telegram bot sends when someone asks, in Settings,
// to add an email to their Telegram-only account
// (`${BaseURL}/account/email/approve?token=...`). Approving makes the server
// mail a second link to the new address; that one lands on AddEmailVerifyScreen.
//
// Opening the link only shows which address is being added. The approval
// happens on the button, never on load: a link preview or scanner opening this
// URL must not spend the token. firedRef stops a double click sending twice;
// it is let go again after any failure except a dead link, so the person can
// retry.
import { useRef } from "react";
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
  useApproveEmail,
  useApproveEmailPreview,
} from "./useAddEmailLinks";

export function AddEmailApproveScreen({ token }: { token: string }) {
  const preview = useApproveEmailPreview(token);
  const approve = useApproveEmail();
  const firedRef = useRef(false);

  function onApprove() {
    if (firedRef.current) return;
    firedRef.current = true;
    approve.mutate(
      { token },
      {
        onError: (err) => {
          if (!isDeadLink(err)) firedRef.current = false;
        },
      },
    );
  }

  // Success comes first: once approved, the token is spent, so the preview
  // would 410 if it were ever read again. That must not hide "Check ...".
  if (approve.isSuccess) {
    return (
      <AddEmailCard>
        <p role="status" className="text-[14px] leading-relaxed">
          Check <EmailAddress address={approve.data.email} /> for a link to finish.
        </p>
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

  if (approve.isError && isDeadLink(approve.error)) {
    return (
      <AddEmailCard>
        <DeadLinkActions />
      </AddEmailCard>
    );
  }

  // The two lines under the button say what Approve does and what to do if
  // this was not you. The reader is the account owner (the link came to their
  // chat), so a request they didn't make means someone holds their session:
  // the advice is the bot's own, Sign out everywhere. The verify page says
  // "Nothing changes" instead, because its reader may be a stranger.
  return (
    <AddEmailCard>
      <h1 className={headingClass}>
        Add this email to {preview.data.displayName}'s Hearth account?
      </h1>
      <AddressLine address={preview.data.email} />
      {approve.isError && (
        <p role="alert" className="mb-4 text-[13px] leading-relaxed text-danger">
          {addEmailErrorMessage(approve.error)}
        </p>
      )}
      <button
        type="button"
        onClick={onApprove}
        disabled={approve.isPending}
        className={primaryButtonClass}
      >
        {approve.isPending ? "Approving…" : "Approve"}
      </button>
      <p className={`mt-4 ${noteClass}`}>
        We'll email a link to this address. You choose your password there.
      </p>
      <p className={`mt-2 ${noteClass}`}>
        If you didn't ask for this, someone may be signed in as you. Close this
        page and use Sign out everywhere in Settings.
      </p>
    </AddEmailCard>
  );
}
