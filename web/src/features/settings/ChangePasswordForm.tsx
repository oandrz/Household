// Change password: current and new. On success this browser stays signed in
// on a fresh session and every other way in is revoked (POST /auth/password).
import { useEffect, useId, useRef, useState } from "react";
import { useRouterState } from "@tanstack/react-router";
import { apiErrorMessage } from "../../api/errorMessage";
import { Field } from "../../components/Field";
import { FIELD_CONTROL_CLASS } from "../../components/fieldClasses";
import { useQueryClient } from "@tanstack/react-query";
import { meQueryKey, useChangePassword, useMe } from "../auth/useAuth";
import { isPasswordResetOpen } from "../shell/passwordResetWindow";

// How long after arriving we keep re-centring the field while the sections
// above it finish loading.
const SETTLE_MS = 3000;

export function ChangePasswordForm() {
  const currentId = useId();
  const nextId = useId();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const change = useChangePassword();
  const queryClient = useQueryClient();
  const me = useMe();
  // While the window is open the old password is not asked for. The server
  // decides: if it has closed since this page loaded, the refusal below
  // refreshes `me` and the field comes back.
  const windowOpen = isPasswordResetOpen(me.data?.passwordResetUntil ?? null, new Date());

  const nextRef = useRef<HTMLInputElement>(null);
  const arrivedFromBanner = useRouterState({ select: (state) => state.location.hash }) === "change-password";

  // The browser's own jump to #change-password happens before the Settings
  // sections above this form have loaded, and their late layout pushes the
  // form back out of view. So focus the field, then keep it centred until the
  // page stops growing, a few seconds at most, or the person scrolls
  // themselves.
  useEffect(() => {
    const input = nextRef.current;
    if (!arrivedFromBanner || !windowOpen || !input) return;
    input.focus({ preventScroll: true });
    const centre = () => input.scrollIntoView({ block: "center" });
    centre();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(centre);
    observer?.observe(document.body);
    const stop = () => {
      observer?.disconnect();
      window.clearTimeout(timer);
      window.removeEventListener("wheel", stop);
      window.removeEventListener("touchmove", stop);
      window.removeEventListener("keydown", stop);
    };
    const timer = window.setTimeout(stop, SETTLE_MS);
    window.addEventListener("wheel", stop);
    window.addEventListener("touchmove", stop);
    window.addEventListener("keydown", stop);
    return stop;
    // `windowOpen` is a dependency only so the effect waits for `me` to load;
    // it re-runs when the window closes, but then it does nothing.
  }, [arrivedFromBanner, windowOpen]);

  return (
    <form
      id="change-password"
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        change.mutate(
          { currentPassword: windowOpen ? "" : current, newPassword: next },
          {
            onSuccess: () => {
              setCurrent("");
              setNext("");
            },
            onError: () => {
              if (windowOpen) void queryClient.invalidateQueries({ queryKey: meQueryKey });
            },
          },
        );
      }}
    >
      {windowOpen ? (
        <p className="text-xs text-ink">
          You signed in with a one-time link, so you can set a new password without the old one for
          the next 15 minutes.
        </p>
      ) : (
        <Field label="Current password" htmlFor={currentId}>
          <input id={currentId} type="password" autoComplete="current-password" value={current}
            onChange={(e) => setCurrent(e.target.value)} className={FIELD_CONTROL_CLASS} />
        </Field>
      )}
      <Field label="New password" htmlFor={nextId}>
        <input ref={nextRef} id={nextId} type="password" autoComplete="new-password" value={next} minLength={12}
          onChange={(e) => setNext(e.target.value)} className={FIELD_CONTROL_CLASS} />
      </Field>
      <p className="text-xs text-muted">
        Every other device is signed out, your API tokens are deleted and your Telegram chat is
        disconnected. This browser stays signed in.
      </p>
      {change.isError && (
        <p role="alert" className="text-[11px] text-danger">
          {apiErrorMessage(change.error, "Couldn't change your password. Please try again.")}
        </p>
      )}
      {change.isSuccess && <p className="text-[11px] text-ink">Password changed. Every other device is signed out.</p>}
      <div>
        <button type="submit" disabled={(!windowOpen && current === "") || next === "" || change.isPending}
          className="min-h-11 rounded-lg bg-accent px-4 py-2 text-[13px] font-semibold text-white disabled:cursor-not-allowed disabled:opacity-60 lg:min-h-0">
          Change password
        </button>
      </div>
    </form>
  );
}
