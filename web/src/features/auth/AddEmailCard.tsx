// The page frame shared by the approve and verify screens: brand mark above a
// centred card, the same look as MagicLinkConsumeScreen. Addresses inside it
// go through EmailAddress, which decides where they may wrap; the card itself
// does not let text break anywhere, because that split addresses mid-word.
import type { ReactNode } from "react";
import { EmailAddress } from "../../components/EmailAddress";
import { BrandMark } from "../../components/BrandMark";

export function AddEmailCard({ children }: { children: ReactNode }) {
  return (
    <main className="min-h-dvh grid place-items-center bg-canvas p-6 font-sans text-ink">
      {/* w-full min-w-0: main's place-items-center makes this wrapper
          shrink-to-fit; without both, a long address widens the page on a
          phone. */}
      <div className="w-full min-w-0 flex flex-col items-center gap-[22px]">
        <div className="flex items-center gap-2.5">
          <BrandMark size="auth" />
          <div className="text-[17px] font-semibold tracking-[-0.01em]">Hearth</div>
        </div>
        <div className="w-full max-w-[428px] rounded-2xl border border-hairline bg-card px-8 pb-[26px] pt-[30px] text-center shadow-[var(--shadow-auth-card)]">
          {children}
        </div>
      </div>
    </main>
  );
}

// min-h-11: a 44px target, the size a thumb can hit on a phone.
export const primaryButtonClass =
  "block w-full min-h-11 rounded-[9px] bg-accent py-3 text-center text-[13.5px] font-semibold text-white disabled:cursor-not-allowed disabled:opacity-60";

// break-words: the heading carries the account's name, which can be one long
// word; it must wrap rather than widen the page on a phone.
export const headingClass =
  "mb-3 mt-0.5 break-words font-serif text-[24px] font-medium tracking-[-0.015em]";

export const noteClass = "text-[12.5px] leading-relaxed text-label";

// The address being added, on its own line under the heading, so it can be
// read whole rather than squeezed into the heading's large type.
export function AddressLine({ address }: { address: string }) {
  return (
    <p className="mt-1 mb-4">
      <EmailAddress address={address} className="text-[15px] font-medium" />
    </p>
  );
}

// What a dead link (expired, or already used) shows on both pages: the fact,
// and the one way on. A person here has nothing left to press on this page,
// so the next step must be a button, not an instruction.
export function DeadLinkActions() {
  return (
    <>
      <p role="alert" className="mb-4 text-[13px] leading-relaxed text-danger">
        This link has expired or has already been used.
      </p>
      <a href="/settings#your-sign-in" className={primaryButtonClass}>
        Go to Settings
      </a>
    </>
  );
}
