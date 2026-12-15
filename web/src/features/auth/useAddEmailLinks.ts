// Hooks for the two pages reached from links while adding an email to a
// Telegram-only account: the approve page (link sent by the bot) and the
// verify page (link mailed to the new address). Neither has a session, so
// none of this touches useMe() or the signed-in cache.
//
// Each page does a GET to show what the link is for, and a POST only when the
// person presses the button. A GET must never act: mail scanners and chat
// link previews open links on their own.
import { useMutation, useQuery } from "@tanstack/react-query";
import { z } from "zod";
import { ApiError, fetchAndParse } from "../../api/client";

const approvePreviewSchema = z.object({
  email: z.string(),
  displayName: z.string(),
});
const approvedSchema = z.object({ email: z.string() });
// The verify page names the account too: the person is about to choose its
// password.
const verifyPreviewSchema = z.object({
  email: z.string(),
  displayName: z.string(),
});
const verifiedSchema = z.object({
  email: z.string(),
  signedOutEverywhere: z.boolean(),
});

// A 410 on either page means the same thing, and the server's own wording
// there is generic, so the page says what to do next instead.
const DEAD_LINK_MESSAGE =
  "This link has expired or has already been used. Start again from Settings.";

// The answers whose server message is written for the person: the address
// was taken meanwhile (409), the password was refused (422), too many tries
// (429), or the server is busy hashing (503).
const PERSON_WORDED_STATUSES = new Set([409, 422, 429, 503]);

// Turns a failed request into the sentence shown to the person. Anything
// unexpected gets a plain retry hint rather than a raw error.
export function addEmailErrorMessage(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.status === 410) return DEAD_LINK_MESSAGE;
    if (PERSON_WORDED_STATUSES.has(err.status)) return err.message;
  }
  return "Something went wrong. Please try again.";
}

// isDeadLink is the one failure a page must not offer to retry: the link is
// spent or expired, and pressing the button again cannot change that.
export function isDeadLink(err: unknown): boolean {
  return err instanceof ApiError && err.status === 410;
}

// The previews are read once and never again. Pressing the button spends
// the token, so a later refetch (a returning tab, a stale timer) would 410
// and could replace the page's success with "this link has expired". A dead
// link also never becomes valid by retrying.
const READ_ONCE = {
  staleTime: Infinity,
  refetchOnWindowFocus: false,
  retry: false,
} as const;

// The token travels in the path of the GETs, so it is encoded: it is opaque
// and must not be able to add path segments.
export function useApproveEmailPreview(token: string) {
  return useQuery({
    queryKey: ["add-email-approve-preview", token] as const,
    queryFn: () =>
      fetchAndParse(
        approvePreviewSchema,
        `/api/v1/auth/email/approve/${encodeURIComponent(token)}`,
      ),
    ...READ_ONCE,
  });
}

export function useApproveEmail() {
  return useMutation({
    mutationFn: (vars: { token: string }) =>
      fetchAndParse(approvedSchema, "/api/v1/auth/email/approve", {
        method: "POST",
        body: JSON.stringify(vars),
      }),
  });
}

export function useVerifyEmailPreview(token: string) {
  return useQuery({
    queryKey: ["add-email-verify-preview", token] as const,
    queryFn: () =>
      fetchAndParse(
        verifyPreviewSchema,
        `/api/v1/auth/email/verify/${encodeURIComponent(token)}`,
      ),
    ...READ_ONCE,
  });
}

// The password travels here, not when the request was started: the chat
// approved an address, and only the person holding the mailbox chooses the
// password.
export function useVerifyEmail() {
  return useMutation({
    mutationFn: (vars: { token: string; password: string }) =>
      fetchAndParse(verifiedSchema, "/api/v1/auth/email/verify", {
        method: "POST",
        body: JSON.stringify(vars),
      }),
  });
}
