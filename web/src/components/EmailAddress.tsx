// An email address that wraps only where a reader expects it to: right after
// the "@" and after each ".". Without these break points a long address is
// one unbreakable word, and the only way to fit it on a small phone is to
// split it mid-word -- in the one place the person must read it carefully.
// break-words stays as the last resort, for a single part too long for the
// line on its own, so the address can never push the page sideways.
import { Fragment } from "react";

export function EmailAddress({ address, className = "" }: { address: string; className?: string }) {
  const parts = address.split(/(?<=[.@])/);
  return (
    <span data-testid="email-address" className={`break-words ${className}`}>
      {parts.map((part, i) => (
        <Fragment key={i}>
          {part}
          {i < parts.length - 1 && <wbr />}
        </Fragment>
      ))}
    </span>
  );
}
