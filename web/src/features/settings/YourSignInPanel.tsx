// Settings' "Your sign-in" card: change your own password, or sign out
// everywhere. Its own card, not part of Access: an owner sees every member's
// rows there, so a button in it would read as household-wide, and Access is
// "every way in besides a password".
import { useEffect, useRef, useState } from "react";
import { useRouterState } from "@tanstack/react-router";
import { apiErrorMessage } from "../../api/errorMessage";
import { Modal } from "../../components/Modal";
import { ModalActions } from "../../components/ModalActions";
import { useFeature } from "../admin/useFeature";
import { useMe, useSignOutEverywhere } from "../auth/useAuth";
import { AddEmailPanel } from "./AddEmailPanel";
import { ChangePasswordForm } from "./ChangePasswordForm";
import { keepInViewUntilSettled } from "./keepInView";

const SIGN_OUT_EVERYWHERE_WITH_EMAIL =
  "Signs you out on every device, including this one. Your API tokens are deleted and your Telegram chat is disconnected, so scripts and the bot stop working until you set them up again.";
const SIGN_OUT_EVERYWHERE_TELEGRAM_ONLY =
  "Signs you out on every device, including this one. Your API tokens are deleted. Your Telegram chat stays connected, because it is how you sign in.";

export function YourSignInPanel() {
  const me = useMe();
  const signOutEverywhere = useSignOutEverywhere();
  const [confirming, setConfirming] = useState(false);
  // A Telegram-only account has no email: its password signs nothing in, and
  // its chat is kept by the server (it is the only way back in).
  const hasEmail = (me.data?.user.email ?? "") !== "";

  // Links to /settings#your-sign-in (the sign-up page, a used add-email link)
  // land here: on a phone this card is screens below the top of Settings.
  const sectionRef = useRef<HTMLElement>(null);
  const arrivedByLink = useRouterState({ select: (state) => state.location.hash }) === "your-sign-in";
  useEffect(() => {
    const section = sectionRef.current;
    if (!arrivedByLink || !me.isSuccess || !section) return;
    return keepInViewUntilSettled(section, "start");
  }, [arrivedByLink, me.isSuccess]);
  // Adding an email is approved in the Telegram chat, so its routes sit
  // behind the telegram_sign_in flag; with the flag off they answer 404.
  const telegramSignIn = useFeature("telegram_sign_in");

  return (
    <section id="your-sign-in" ref={sectionRef} className="rounded-xl border border-hairline bg-card p-[22px]">
      <h2 className="mb-1 text-sm font-semibold text-ink">Your sign-in</h2>
      <p className="mb-4 text-xs text-muted">Only you. Nothing here changes anyone else's access.</p>
      {me.isSuccess && (
        <div className="flex flex-col gap-5">
          {hasEmail ? <ChangePasswordForm /> : telegramSignIn && <AddEmailPanel />}
          <div>
            <button type="button" onClick={() => setConfirming(true)}
              className="min-h-11 rounded-lg border border-hairline px-3 py-1.5 text-[13px] font-semibold text-danger lg:min-h-0">
              Sign out everywhere
            </button>
          </div>
        </div>
      )}
      <Modal open={confirming} onClose={() => setConfirming(false)} title="Sign out everywhere?">
        <div className="flex flex-col gap-3 text-[13px]">
          <p className="text-ink">{hasEmail ? SIGN_OUT_EVERYWHERE_WITH_EMAIL : SIGN_OUT_EVERYWHERE_TELEGRAM_ONLY}</p>
          {signOutEverywhere.isError && (
            <p role="alert" className="text-[13px] text-danger">
              {apiErrorMessage(signOutEverywhere.error, "Nothing was signed out. Try again.")}
            </p>
          )}
          <ModalActions
            secondaryLabel="Cancel"
            onSecondary={() => setConfirming(false)}
            primaryLabel="Sign out everywhere now"
            primaryType="button"
            onPrimary={() => signOutEverywhere.mutate()}
            primaryDisabled={signOutEverywhere.isPending}
          />
        </div>
      </Modal>
    </section>
  );
}
