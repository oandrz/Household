// A reminder, shown for 15 minutes after a one-time-link sign-in, that the
// person can set a new password now without knowing the old one. It is
// information, not an alert: it must not take focus from the page.
import { Link } from "@tanstack/react-router";
import { useMe } from "../auth/useAuth";
import { isPasswordResetOpen } from "./passwordResetWindow";

export function PasswordResetBanner() {
  const me = useMe();
  if (!me.data || !isPasswordResetOpen(me.data.passwordResetUntil, new Date())) return null;
  // The same rule as YourSignInPanel: an account with no email has no
  // password form to send anyone to.
  if (me.data.user.email === "") return null;
  return (
    <p
      role="status"
      className="mx-4 mt-4 rounded-lg border border-hairline bg-canvas px-3.5 py-3 text-[12.5px] leading-relaxed text-label lg:mx-8"
    >
      You signed in with a one-time link.{" "}
      <Link
        to="/settings"
        hash="change-password"
        className="font-semibold text-accent underline underline-offset-2"
      >
        Set a new password
      </Link>
      .
    </p>
  );
}
