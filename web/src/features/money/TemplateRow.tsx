// One template in the Templates dialog's list: its name, a line about what is
// in it, and whatever can be done with it.
import type { ReactNode } from "react";

export function TemplateRow({
  name,
  subtitle,
  children,
}: {
  name: string;
  // null while there is nothing true to say yet.
  subtitle: string | null;
  children: ReactNode;
}) {
  return (
    <li className="flex flex-col gap-2.5 rounded-[10px] border border-hairline p-3">
      <div>
        <p className="text-[13px] font-semibold text-ink">{name}</p>
        {subtitle !== null && <p className="mt-0.5 text-[11.5px] text-muted">{subtitle}</p>}
      </div>
      {children}
    </li>
  );
}
