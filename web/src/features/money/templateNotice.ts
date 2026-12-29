// How the last thing done to a template ended, said above the list when there
// is no row left to say it beside. Cleared as soon as another action starts,
// since it no longer describes the screen.
export type TemplateNotice = { role: "status" | "alert"; text: string };

// Where the keyboard goes when a notice is shown.
export const YOUR_TEMPLATES_HEADING_ID = "your-templates-heading";
