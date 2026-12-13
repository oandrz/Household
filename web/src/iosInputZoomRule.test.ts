// iOS Safari zooms the page in when it focuses a text field whose font-size is
// under 16px, and leaves it zoomed after the field closes. index.css carries
// the one rule that stops it, for every control at once.
//
// Nothing else would notice that rule going: jsdom computes no styles, and
// headless Chrome -- even emulating an iPhone -- does not perform the zoom.
// The only symptom is a household member's phone. This test is the notice.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const SRC = dirname(fileURLToPath(import.meta.url));

// The text of the top-level @media blocks whose selector list names input,
// select and textarea and sets their font-size. Top-level only: the same rule
// inside an `@layer` loses to Tailwind's `text-[13px]` utilities and fixes
// nothing.
function topLevelFieldFontSizes(css: string): number[] {
  const withoutComments = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const sizes: number[] = [];
  let depth = 0;
  for (let i = 0; i < withoutComments.length; i++) {
    const ch = withoutComments[i];
    if (ch === "{") {
      if (depth === 0) {
        const header = withoutComments.slice(withoutComments.lastIndexOf("}", i) + 1, i).trim();
        if (header.startsWith("@media")) {
          let end = i + 1;
          for (let d = 1; d > 0; end++) {
            if (withoutComments[end] === "{") d++;
            if (withoutComments[end] === "}") d--;
          }
          const body = withoutComments.slice(i + 1, end - 1);
          const rule = /input\s*,\s*select\s*,\s*textarea\s*\{[^}]*font-size:\s*(\d+(?:\.\d+)?)px/.exec(body);
          if (rule) sizes.push(Number(rule[1]));
        }
      }
      depth++;
    } else if (ch === "}") {
      depth--;
    }
  }
  return sizes;
}

describe("iOS focus zoom", () => {
  it("is prevented by an unlayered 16px floor on every form control", () => {
    const css = readFileSync(join(SRC, "index.css"), "utf8");

    const sizes = topLevelFieldFontSizes(css);

    expect(sizes.length).toBeGreaterThan(0);
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(16);
  });

  it("is not prevented by taking pinch-zoom away instead", () => {
    const html = readFileSync(join(SRC, "..", "index.html"), "utf8");

    expect(html).not.toMatch(/maximum-scale|user-scalable\s*=\s*(no|0)/i);
  });

  // Guards the guard: a rule moved inside @layer, or shrunk under 16px, must
  // be refused, or the first test passes on a tree that zooms again.
  it("refuses a rule that is layered or under 16px", () => {
    const layered = "@layer base { @media (max-width: 1023.98px) { input, select, textarea { font-size: 16px; } } }";
    const tooSmall = "@media (max-width: 1023.98px) { input, select, textarea { font-size: 15px; } }";
    const good = "@media (max-width: 1023.98px), (pointer: coarse) { input, select, textarea { font-size: 16px; } }";

    expect(topLevelFieldFontSizes(layered)).toEqual([]);
    expect(topLevelFieldFontSizes(tooSmall)).toEqual([15]);
    expect(topLevelFieldFontSizes(good)).toEqual([16]);
  });
});
