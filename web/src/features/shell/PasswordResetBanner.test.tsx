import { screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { meFixture } from "../marriage/agreementFixtures";
import { stubFetchRoutes } from "../../test/fetchStub";
import { renderWithRouter } from "../../test/renderWithRouter";
import { PasswordResetBanner } from "./PasswordResetBanner";
import { isPasswordResetOpen } from "./passwordResetWindow";

afterEach(() => vi.unstubAllGlobals());

const minutesFromNow = (m: number) => new Date(Date.now() + m * 60_000).toISOString();

function renderBanner(passwordResetUntil: string | null, email = "andreas@hearth.family") {
  const me = meFixture({ passwordResetUntil });
  me.user = { ...me.user, email };
  stubFetchRoutes({
    "GET /api/v1/auth/me": { status: 200, body: me },
  });
  return renderWithRouter(<PasswordResetBanner />);
}

describe("isPasswordResetOpen", () => {
  const now = new Date("2026-11-30T10:00:00Z");
  it("is closed for null", () => expect(isPasswordResetOpen(null, now)).toBe(false));
  it("is closed for a time already past", () =>
    expect(isPasswordResetOpen("2026-11-30T09:59:59Z", now)).toBe(false));
  it("is closed at the exact deadline", () =>
    expect(isPasswordResetOpen("2026-11-30T10:00:00Z", now)).toBe(false));
  it("is open for a time ahead", () =>
    expect(isPasswordResetOpen("2026-11-30T10:00:01Z", now)).toBe(true));
  it("is closed for an unparseable time", () =>
    expect(isPasswordResetOpen("garbage", now)).toBe(false));
});

describe("PasswordResetBanner", () => {
  it("offers to set a new password while the window is open", async () => {
    renderBanner(minutesFromNow(10));
    const link = await screen.findByRole("link", { name: "Set a new password" });
    expect(link.parentElement).toHaveTextContent("You signed in with a one-time link. Set a new password");
    expect(link).toHaveAttribute("href", "/settings#change-password");
  });

  it("renders nothing when there is no window", async () => {
    const { container, queryClient } = renderBanner(null);
    await vi.waitFor(() => expect(queryClient.getQueryData(["me"])).toBeDefined());
    expect(container).not.toHaveTextContent("one-time link");
  });

  // Settings hides the password form from an account with no email, so a
  // banner pointing there would lead nowhere.
  it("renders nothing for an account without an email, even with a window", async () => {
    const { container, queryClient } = renderBanner(minutesFromNow(10), "");
    await vi.waitFor(() => expect(queryClient.getQueryData(["me"])).toBeDefined());
    expect(container).not.toHaveTextContent("one-time link");
  });

  it("renders nothing when the window the server reports has passed", async () => {
    const { container, queryClient } = renderBanner(minutesFromNow(-5));
    await vi.waitFor(() => expect(queryClient.getQueryData(["me"])).toBeDefined());
    expect(container).not.toHaveTextContent("one-time link");
  });
});
