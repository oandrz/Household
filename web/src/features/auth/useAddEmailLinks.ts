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
const verifyPreviewSchema = z.object({ email: z.string() });
const verifiedSchema = z.object({
  email: z.string(),
  signedOutEverywhere: z.boolean(),
});

// A 410 on either page means the same thing, and the server's own wording
// there is generic, so the page says what to do next instead.
export const DEAD_LINK_MESSAGE =
  "This link has expired or has already been used. Start again from Settings.";

// Turns a failed request into the sentence shown to the person. A 409 carries
// a message written for them (the address was taken meanwhile); anything else
// unexpected gets a plain retry hint rather than a raw error.
export function addEmailErrorMessage(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.status === 410) return DEAD_LINK_MESSAGE;
    if (err.status === 409) return err.message;
  }
  return "Something went wrong. Please try again.";
}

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
    // A dead link never becomes valid by retrying.
    retry: false,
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
    retry: false,
  });
}

export function useVerifyEmail() {
  return useMutation({
    mutationFn: (vars: { token: string }) =>
      fetchAndParse(verifiedSchema, "/api/v1/auth/email/verify", {
        method: "POST",
        body: JSON.stringify(vars),
      }),
  });
}
