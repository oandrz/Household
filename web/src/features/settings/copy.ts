// Copy-composition helpers for the Settings screen, kept in a plain .ts
// module for the same reason features/auth/copy.ts is -- so eslint's
// react-refresh/only-export-components rule never has to think about a file
// that mixes components with other exports.
import { limitedAccessClause } from "../auth/copy";
import type { EmailClaimStatus, TelegramLinkStatus } from "./schemas";

// The Members panel's description line reads "Parent · full access" for an
// owner and "Kid · calendar & chores only" / "Kid · calendar only" for a
// limited member -- the design's own words (Settings screen, Members
// panel), distinct from copy.ts's roleLabel ("co-owner"/"Kid"), which is
// this same design's wording for the *invite-acceptance* screen instead.
function memberRoleDescriptor(role: string): string {
  if (role === "owner") return "Parent";
  if (role === "limited") return "Kid";
  return role;
}

export function memberDescriptionLine(role: string, capabilities: string[]): string {
  const descriptor = memberRoleDescriptor(role);
  if (role === "owner") return `${descriptor} · full access`;
  return `${descriptor} · ${limitedAccessClause(capabilities)}`;
}

// The pill at the right edge of each member row: "Owner" / "Limited",
// exactly as the design's Settings screen writes them (distinct from the
// descriptor above, which is lower-case-first "Parent"/"Kid").
export function memberBadgeLabel(role: string): string {
  if (role === "owner") return "Owner";
  if (role === "limited") return "Limited";
  return role;
}

// Who can open a space, in the design's words: "🔒 Parents only", "Parents",
// "Everyone". A space carries no audience field, so the answer is worked out
// the way the server works it out (domain.VisibleSpaces): the visibility
// first, then who holds the capability the space requires.
//
// An owner holds every capability, so "Parents" is always part of a gated
// space's audience. A kid can be given Money, and the label has to count the
// kids who have it: "Parents" alone, printed beside a members list with Money
// switched on for three kids, told a parent the opposite of the truth.
//
// `members` is undefined until the member list has loaded, and stays so if it
// cannot be read. A gated space then gets no label at all: nothing is better
// than a guess about who can see the household's money.
//
// Don't make "everyone" the fallback for a visibility this does not know.
// The server shows such a space to owners only, so the label says the same.
export function spaceAudienceLabel(
  space: { visibility: string; requiredCapability?: string },
  members: { role: string; capabilities: string[] }[] | undefined,
): string {
  if (space.visibility !== "everyone") return "🔒 Parents only";
  const required = space.requiredCapability;
  if (!required) return "Everyone";
  if (members === undefined) return "";
  const kids = members.filter(
    (member) => member.role === "limited" && member.capabilities.includes(required),
  ).length;
  if (kids === 0) return "Parents";
  return kids === 1 ? "Parents and 1 kid" : `Parents and ${kids} kids`;
}

// The symbol now comes from GET /api/v1/currencies rather than a list
// maintained here -- one list, and it lives in the backend. Callers that have
// not loaded the currency list yet pass nothing and get the bare code, which is
// what an unrecognised code always rendered as.
export function currencyLabel(code: string, symbol?: string): string {
  return symbol ? `${code} (${symbol})` : code;
}

// Shown under the primary currency once the household holds investments, in
// place of the field. It is the short form of the server's own refusal
// (PRIMARY_CURRENCY_HELD_BY_HOLDINGS), said before Save instead of after.
export const PRIMARY_CURRENCY_LOCKED_NOTICE =
  "Can't be changed while you hold investments. Every holding records what it cost in this currency.";

// Said beside the currency field, to an owner who can change it: a cap is a bare
// number, so switching currency relabels it without converting it.
export const CURRENCY_CHANGE_BUDGET_WARNING =
  "Budget caps keep their numbers. Check them after changing currency.";

// telegramPollInterval is TanStack Query's refetchInterval rule for the
// pending-link status query, pulled out as its own named, directly-testable
// function: "waiting" and "pending" are the only statuses that can still
// change on their own (the bot has not answered yet, or the person has not
// clicked Confirm yet) -- every other status is terminal, and polling a
// nonce that can never change again just spends the member's battery and
// this API's rate limit for nothing.
export function telegramPollInterval(
  status: TelegramLinkStatus["status"] | undefined,
): number | false {
  return status === "waiting" || status === "pending" ? 3000 : false;
}

// ADD_EMAIL_RETRY_INTERVAL is how soon the panel asks again when it has no
// answer yet or the last ask failed.
export const ADD_EMAIL_RETRY_INTERVAL = 3000;

// addEmailPollInterval is the refetchInterval rule for an email request's
// status: only the two "waiting on a person" statuses can still change on
// their own. "done" and "expired" are final, so polling them is wasted work.
export function addEmailPollInterval(
  status: EmailClaimStatus["status"] | undefined,
): number | false {
  return status === "awaiting_chat" || status === "awaiting_email" ? 3000 : false;
}

// linkedAt arrives as an ISO string (see telegramBindingSchema); this is the
// only place it is ever turned into something a person reads.
export function formatTelegramLinkedAt(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

// chatUsername is `omitempty` on the wire and optional in the schema because
// it genuinely can be empty: the bot adapter's senderName (update.go) is the
// chat's @username, or "" when Telegram sent none -- deliberately never a
// first name, which is attacker-chosen and would let a stranger's chat forge
// the look of the expected @handle. Decision 7 exists to give the person one
// piece of evidence to check a confirm against -- a bare "@" would quietly
// lose that evidence instead of admitting there is none, so this names the
// gap rather than hiding it.
export function telegramChatLabel(chatUsername: string | undefined): string {
  return chatUsername ? `@${chatUsername}` : "a Telegram chat with no username";
}

// "Expires 26 Sep" -- the day only: an invite lives seven days and nobody
// needs the minute. Formatted in the viewer's locale and zone.
export function pendingInviteExpiryLine(expiresAt: string): string {
  const day = new Date(expiresAt).toLocaleDateString(undefined, { day: "numeric", month: "short" });
  return `Expires ${day}`;
}

// The knocker's line on PendingInviteCard.tsx, shown just above "Does their
// phone show 4812?". Telegram's @username is optional, and this codebase
// never falls back to a first name -- adapter/telegram/update.go's
// senderName spells out why: a first name is attacker-chosen, so a chat
// with no @username and a first name of "andreas" would render as
// "@andreas", forging the one piece of evidence this exact sentence exists
// to give the owner.
//
// This mirrors telegramChatLabel's reasoning (above) rather than composing
// this string from it: telegramChatLabel's no-username text -- "a Telegram
// chat with no username" -- is written to follow "Connected as ...", whose
// subject is the chat. This sentence's subject is the person who tapped
// ("... tapped the link"), which reads honestly only with its own wording,
// not telegramChatLabel's fitted in front of a verb it wasn't shaped for.
// Same choice (name the gap, never render a bare "@"), made twice on
// purpose rather than shared, because sharing it here would produce "a
// Telegram chat with no username tapped the link" -- true, but a stray
// sentence about a chat where every other sentence on this card is about a
// person.
export function knockLine(username: string | null): string {
  return username ? `@${username} tapped the link` : "Someone with no Telegram username tapped the link";
}

// PendingInviteCard.tsx's admitted state (see that file's header comment
// for why it is the one state held in local mutation data rather than read
// off the invite). Always "Let in." -- signInSent only ever appends the
// second sentence; it never replaces the first, because the member was
// created either way (spec decision 6) and losing that confirmation would
// read as the join itself having failed.
export function admittedLine(signInSent: boolean): string {
  return signInSent
    ? "Let in."
    : "Let in. If no message arrived, ask them to send /start to the bot.";
}

// The expiry choices the new-token dialog offers, inside ADR 7's bounds
// (default 90 days, at most 365).
export const TOKEN_LIFETIME_OPTIONS = [
  { days: 30, label: "30 days" },
  { days: 90, label: "90 days" },
  { days: 365, label: "1 year" },
] as const;

// Mirrors api/internal/domain/api_token.go's MaxAPITokenNameLength -- kept
// in sync by hand; ValidateAPITokenName is the one place that actually
// enforces it. This is only the client-side maxLength on the name field
// (NewApiTokenModal.tsx), so an over-length name is refused by the browser
// before it ever makes a round trip to learn that from the server.
export const MAX_TOKEN_NAME_LENGTH = 80;

function shortDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

// One line under a token's name: when it was last used and when it dies.
// "Never used" is worth saying -- a token nobody has used is the likeliest
// one to have been forgotten.
export function tokenMetaLine(token: { lastUsedAt: string | null; expiresAt: string }): string {
  const used = token.lastUsedAt ? `Last used ${shortDate(token.lastUsedAt)}` : "Never used";
  return `${used} · Expires ${shortDate(token.expiresAt)}`;
}

// The Access panel's one line about invites. Pending invites stay listed
// under Members, beside "+ Invite" (spec decision 2); this only points there.
export function pendingInvitesPointer(count: number): string | null {
  if (count === 0) return null;
  return count === 1 ? "1 pending invite — in Members" : `${count} pending invites — in Members`;
}
