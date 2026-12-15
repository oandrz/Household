import { fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { meFixture } from "../marriage/agreementFixtures";
import { stubFetchRoutes } from "../../test/fetchStub";
import { renderWithRouter } from "../../test/renderWithRouter";
import { addEmailPollInterval } from "./copy";
import { YourSignInPanel } from "./YourSignInPanel";

const START_URL = "/api/v1/auth/email/requests";
const STATUS_URL = "/api/v1/auth/email/requests/req-1";

afterEach(() => vi.unstubAllGlobals());

function telegramOnlyMe() {
  return { status: 200, body: meFixture({ user: { ...meFixture().user, email: "" } }) };
}

function fillAndSubmit(email: string, password: string) {
  fireEvent.change(screen.getByLabelText("Email"), { target: { value: email } });
  fireEvent.change(screen.getByLabelText("New password"), { target: { value: password } });
  fireEvent.click(screen.getByRole("button", { name: "Add email" }));
}

describe("AddEmailPanel inside Your sign-in", () => {
  it("shows the add-email form only for an account with no email", async () => {
    stubFetchRoutes({ "GET /api/v1/auth/me": telegramOnlyMe() });
    const first = renderWithRouter(<YourSignInPanel />, "/settings");
    expect(await screen.findByRole("button", { name: "Add email" })).toBeInTheDocument();
    first.unmount();
    vi.unstubAllGlobals();

    stubFetchRoutes({
      "GET /api/v1/auth/me": { status: 200, body: meFixture({ user: { ...meFixture().user, email: "a@b.com" } }) },
    });
    renderWithRouter(<YourSignInPanel />, "/settings");
    await screen.findByRole("button", { name: "Change password" });
    expect(screen.queryByRole("button", { name: "Add email" })).not.toBeInTheDocument();
  });

  it("refuses a password under 12 characters before sending", async () => {
    const fetchMock = stubFetchRoutes({ "GET /api/v1/auth/me": telegramOnlyMe() });
    renderWithRouter(<YourSignInPanel />, "/settings");
    await screen.findByRole("button", { name: "Add email" });
    fillAndSubmit("a@b.com", "short");

    expect(await screen.findByRole("alert")).toHaveTextContent("at least 12 characters");
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === "POST")).toBe(false);
  });

  it("moves from approve-in-Telegram to check-your-email as the status changes", async () => {
    let posted: unknown;
    stubFetchRoutes({
      "GET /api/v1/auth/me": telegramOnlyMe(),
      [`POST ${START_URL}`]: {
        status: 202,
        body: { id: "req-1", email: "a@b.com", approveExpiresAt: "2026-12-15T10:15:00Z" },
        capture: (b) => (posted = b),
      },
      [`GET ${STATUS_URL}`]: [
        { status: 200, body: { status: "awaiting_chat" } },
        { status: 200, body: { status: "awaiting_email" } },
      ],
    });
    renderWithRouter(<YourSignInPanel />, "/settings");
    await screen.findByRole("button", { name: "Add email" });
    fillAndSubmit("a@b.com", "a-long-new-password");

    expect(await screen.findByText(/Approve it in your Telegram chat/)).toBeInTheDocument();
    expect(posted).toEqual({ email: "a@b.com", password: "a-long-new-password" });
    expect(screen.getByRole("button", { name: "Start again" })).toBeInTheDocument();
    // The next poll fires after the real 3-second interval.
    expect(
      await screen.findByText("Check a@b.com for a link to finish. It works for an hour.", {}, { timeout: 6000 }),
    ).toBeInTheDocument();
  }, 10000);

  it("offers Start again once the request expires", async () => {
    stubFetchRoutes({
      "GET /api/v1/auth/me": telegramOnlyMe(),
      [`POST ${START_URL}`]: {
        status: 202,
        body: { id: "req-1", email: "a@b.com", approveExpiresAt: "2026-12-15T10:15:00Z" },
      },
      [`GET ${STATUS_URL}`]: { status: 200, body: { status: "expired" } },
    });
    renderWithRouter(<YourSignInPanel />, "/settings");
    await screen.findByRole("button", { name: "Add email" });
    fillAndSubmit("a@b.com", "a-long-new-password");

    expect(await screen.findByText("That request ran out.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Start again" }));
    expect(await screen.findByRole("button", { name: "Add email" })).toBeInTheDocument();
  });

  it("shows the server's words when the request is refused", async () => {
    stubFetchRoutes({
      "GET /api/v1/auth/me": telegramOnlyMe(),
      [`POST ${START_URL}`]: {
        status: 409,
        body: { error: { code: "NO_TELEGRAM_CHAT", message: "Connect Telegram first." } },
      },
    });
    renderWithRouter(<YourSignInPanel />, "/settings");
    await screen.findByRole("button", { name: "Add email" });
    fillAndSubmit("a@b.com", "a-long-new-password");

    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Connect Telegram first."));
  });

  it("polls only while a person still has something to do", () => {
    expect(addEmailPollInterval("awaiting_chat")).toBe(3000);
    expect(addEmailPollInterval("awaiting_email")).toBe(3000);
    expect(addEmailPollInterval("done")).toBe(false);
    expect(addEmailPollInterval("expired")).toBe(false);
    expect(addEmailPollInterval(undefined)).toBe(false);
  });
});
