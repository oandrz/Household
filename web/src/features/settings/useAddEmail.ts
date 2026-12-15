// Fetch orchestration for AddEmailPanel: start an email request, then poll
// its status while it waits on the Telegram approval and the mailed link.
import { useMutation, useQuery } from "@tanstack/react-query";
import { ApiError, fetchAndParse } from "../../api/client";
import { ADD_EMAIL_RETRY_INTERVAL, addEmailPollInterval } from "./copy";
import {
  emailClaimStartSchema,
  emailClaimStatusSchema,
  type EmailClaimStart,
  type EmailClaimStatus,
} from "./schemas";

export function useStartAddEmail() {
  return useMutation({
    // Only the address: the password is chosen later, on the page the mailed
    // link opens.
    mutationFn: async (input: { email: string }): Promise<EmailClaimStart> => {
      return fetchAndParse(emailClaimStartSchema, "/api/v1/auth/email/requests", {
        method: "POST",
        body: JSON.stringify(input),
      });
    },
  });
}

export function useAddEmailStatus(id: string | null) {
  return useQuery({
    queryKey: ["email-claim-status", id ?? "none"] as const,
    queryFn: (): Promise<EmailClaimStatus> =>
      fetchAndParse(emailClaimStatusSchema, `/api/v1/auth/email/requests/${encodeURIComponent(id as string)}`),
    enabled: id !== null,
    refetchInterval: (query) => {
      const err = query.state.error;
      // Finishing signs this browser out (401), and a request this session
      // cannot see answers 404: polling either again can never help.
      if (err instanceof ApiError && (err.status === 401 || err.status === 404)) return false;
      // No answer yet, or the last poll failed for a passing reason (a
      // dropped connection): keep asking, or the panel would freeze on
      // whatever it last showed.
      if (query.state.data === undefined || err) return ADD_EMAIL_RETRY_INTERVAL;
      return addEmailPollInterval(query.state.data.status);
    },
  });
}
