// Class strings for the buttons of the Templates dialog, and of everything else
// in Budget that has the same ones. In a plain .ts file because eslint's
// react-refresh rule refuses a non-component export from a component file.

const BUTTON =
  "min-h-11 rounded-lg border px-3.5 py-2 text-[13px] font-semibold disabled:cursor-not-allowed disabled:opacity-60 lg:min-h-0";

export const TEMPLATE_BUTTON_CLASS = `${BUTTON} border-hairline bg-card text-ink`;
export const TEMPLATE_ACCENT_BUTTON_CLASS = `${BUTTON} border-accent bg-card text-accent`;
// The one button a screen is there for: saving it, or answering its question.
export const TEMPLATE_PRIMARY_BUTTON_CLASS = `${BUTTON} border-accent bg-accent text-white`;
// For a button repeated on every row, which would otherwise outweigh the main one.
export const TEMPLATE_QUIET_BUTTON_CLASS =
  "min-h-11 rounded-lg px-2 py-2 text-[13px] text-label hover:bg-canvas disabled:cursor-not-allowed disabled:opacity-60 lg:min-h-0";
export const TEMPLATE_DANGER_BUTTON_CLASS = `${BUTTON} border-hairline bg-card text-danger`;

// A line of text that acts as a button, for actions that must not compete
// with the dialog's main one.
export const TEMPLATE_TEXT_BUTTON_CLASS =
  "min-h-11 self-start text-left text-[13px] font-semibold text-accent disabled:cursor-not-allowed disabled:opacity-60 lg:min-h-0";
