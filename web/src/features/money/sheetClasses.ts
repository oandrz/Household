// The grid every line of the budget sheet sits in. In a plain .ts file because
// eslint's react-refresh rule refuses a non-component export from a component
// file.
//
// From `sm` up it is a table: name, cap, spent, left, menu. Below that a row
// is two lines, so a name is never squeezed: name and menu, then the cap and
// the two figures. The cap's column is a fixed width in both, and the name's
// can shrink, so a long name wraps instead of pushing the cap off the screen.
const SHEET_COLUMNS_CLASS =
  "grid grid-cols-[7rem_minmax(0,1fr)_2.75rem] gap-x-3 sm:grid-cols-[minmax(0,1fr)_7.5rem_6.5rem_7.5rem_2.75rem]";

export const SHEET_ROW_CLASS = `${SHEET_COLUMNS_CLASS} items-center gap-y-1.5 border-t border-hairline py-2.5 text-[13px]`;

export const SHEET_HEADER_CLASS = `${SHEET_COLUMNS_CLASS} pb-2 text-[11.5px] text-muted max-sm:hidden`;

// The cell holding Spent and Left. On a phone they read as one sentence in one
// cell; from `sm` up each is a cell of its own. `relative` keeps the words
// hidden there (PHONE_WORD_CLASS is position: absolute) inside their own row.
export const SHEET_FIGURES_CLASS = "col-span-2 col-start-2 row-start-2 min-w-0 text-[12.5px] sm:contents";
export const SHEET_FIGURE_CLASS = "relative sm:row-start-1 sm:text-right sm:text-[13px] sm:tabular-nums";

// Words the column headings already say.
export const PHONE_WORD_CLASS = "sm:sr-only";
