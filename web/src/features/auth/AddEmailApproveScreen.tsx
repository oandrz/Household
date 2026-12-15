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
import { AddEmailCard, headingClass, primaryButtonClass } from "./AddEmailCard";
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
          Check {approve.data.email} for a link to finish.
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
        <p role="alert" className="text-[13px] leading-relaxed text-danger">
          {addEmailErrorMessage(preview.error)}
        </p>
      </AddEmailCard>
    );
  }

  const dead = approve.isError && isDeadLink(approve.error);
  return (
    <AddEmailCard>
      <h1 className={headingClass}>
        Add {preview.data.email} to {preview.data.displayName}'s Hearth account?
      </h1>
      {approve.isError && (
        <p role="alert" className="mb-4 text-[13px] leading-relaxed text-danger">
          {addEmailErrorMessage(approve.error)}
        </p>
      )}
      {!dead && (
        <button
          type="button"
          onClick={onApprove}
          disabled={approve.isPending}
          className={primaryButtonClass}
        >
          {approve.isPending ? "Approving…" : "Approve"}
        </button>
      )}
    </AddEmailCard>
  );
}
