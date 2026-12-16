import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { EmailAddress } from "./EmailAddress";

describe("EmailAddress", () => {
  it("EmailAddress keeps the address text exact", () => {
    const { container } = render(<EmailAddress address="tom.chat.17974222.64@example.test" />);
    expect(container.textContent).toBe("tom.chat.17974222.64@example.test");
  });

  it("EmailAddress offers a break only after @ and dots", () => {
    const { container } = render(<EmailAddress address="tom.chat.17974222.64@example.test" />);
    const breaks = container.querySelectorAll("wbr");
    expect(breaks).toHaveLength(5);
    for (const wbr of breaks) {
      expect(wbr.previousSibling?.textContent).toMatch(/[.@]$/);
    }
  });
});
