// The page frame shared by the approve and verify screens: brand mark above a
// centred card, the same look as MagicLinkConsumeScreen.
import type { ReactNode } from "react";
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
        <div className="w-full max-w-[428px] break-words rounded-2xl border border-hairline bg-card px-8 pb-[26px] pt-[30px] text-center shadow-[var(--shadow-auth-card)]">
          {children}
        </div>
      </div>
    </main>
  );
}

export const primaryButtonClass =
  "w-full rounded-[9px] bg-accent py-3 text-center text-[13.5px] font-semibold text-white disabled:cursor-not-allowed disabled:opacity-60";

export const headingClass =
  "mb-3 mt-0.5 font-serif text-[24px] font-medium tracking-[-0.015em]";
