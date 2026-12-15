// Fetch orchestration for AddEmailPanel: start an email request, then poll
// its status while it waits on the Telegram approval and the mailed link.
import { useMutation, useQuery } from "@tanstack/react-query";
import { fetchAndParse } from "../../api/client";
import { addEmailPollInterval } from "./copy";
import {
  emailClaimStartSchema,
  emailClaimStatusSchema,
  type EmailClaimStart,
  type EmailClaimStatus,
} from "./schemas";

export function useStartAddEmail() {
  return useMutation({
    mutationFn: async (input: { email: string; password: string }): Promise<EmailClaimStart> => {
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
    refetchInterval: (query) => addEmailPollInterval(query.state.data?.status),
  });
}
