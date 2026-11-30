import { fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { meFixture } from "../marriage/agreementFixtures";
import { stubFetchRoutes } from "../../test/fetchStub";
import { renderWithRouter } from "../../test/renderWithRouter";
import { ChangePasswordForm } from "./ChangePasswordForm";

afterEach(() => vi.unstubAllGlobals());

const minutesFromNow = (m: number) => new Date(Date.now() + m * 60_000).toISOString();
const WINDOW_LINE =
  "You signed in with a one-time link, so you can set a new password without the old one for the next 15 minutes.";

describe("ChangePasswordForm", () => {
  it("asks for the current password when there is no window", async () => {
    stubFetchRoutes({ "GET /api/v1/auth/me": { status: 200, body: meFixture() } });
    renderWithRouter(<ChangePasswordForm />);
    expect(await screen.findByLabelText("Current password")).toBeInTheDocument();
    expect(screen.queryByText(WINDOW_LINE)).not.toBeInTheDocument();
  });

  it("asks for the current password when the window has passed", async () => {
    stubFetchRoutes({
      "GET /api/v1/auth/me": { status: 200, body: meFixture({ passwordResetUntil: minutesFromNow(-1) }) },
    });
    renderWithRouter(<ChangePasswordForm />);
    expect(await screen.findByLabelText("Current password")).toBeInTheDocument();
  });

  it("drops the current password and sends an empty one while the window is open", async () => {
    let posted: unknown;
    stubFetchRoutes({
      "GET /api/v1/auth/me": { status: 200, body: meFixture({ passwordResetUntil: minutesFromNow(10) }) },
      "POST /api/v1/auth/password": { status: 200, body: meFixture(), capture: (b) => (posted = b) },
    });
    renderWithRouter(<ChangePasswordForm />);
    expect(await screen.findByText(WINDOW_LINE)).toBeInTheDocument();
    expect(screen.queryByLabelText("Current password")).not.toBeInTheDocument();
    expect(screen.getByText(/your Telegram chat is disconnected/)).toBeInTheDocument();

    const submit = screen.getByRole("button", { name: "Change password" });
    expect(submit).toBeDisabled();
    fireEvent.change(screen.getByLabelText("New password"), { target: { value: "new-password-456" } });
    expect(submit).toBeEnabled();
    fireEvent.click(submit);

    expect(await screen.findByText(/Password changed/)).toBeInTheDocument();
    expect(posted).toEqual({ currentPassword: "", newPassword: "new-password-456" });
  });

  it("brings the current password back when the server says the window has closed", async () => {
    stubFetchRoutes({
      "GET /api/v1/auth/me": [
        { status: 200, body: meFixture({ passwordResetUntil: minutesFromNow(10) }) },
        { status: 200, body: meFixture({ passwordResetUntil: null }) },
      ],
      "POST /api/v1/auth/password": {
        status: 403,
        body: { error: { code: "CURRENT_PASSWORD_WRONG", message: "That isn't your current password." } },
      },
    });
    renderWithRouter(<ChangePasswordForm />);
    await screen.findByText(WINDOW_LINE);
    fireEvent.change(screen.getByLabelText("New password"), { target: { value: "new-password-456" } });
    fireEvent.click(screen.getByRole("button", { name: "Change password" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("That isn't your current password.");
    await waitFor(() => expect(screen.getByLabelText("Current password")).toBeInTheDocument());
    expect(screen.queryByText(WINDOW_LINE)).not.toBeInTheDocument();
  });

  describe("arriving from the banner link (#change-password)", () => {
    const openWindowMe = () => ({
      "GET /api/v1/auth/me": { status: 200, body: meFixture({ passwordResetUntil: minutesFromNow(10) }) },
    });

    // jsdom may not define scrollIntoView; restore exactly the previous state.
    const proto = Element.prototype as unknown as { scrollIntoView?: unknown };
    const hadScroll = Object.prototype.hasOwnProperty.call(proto, "scrollIntoView");
    const originalScroll = proto.scrollIntoView;
    afterEach(() => {
      if (hadScroll) proto.scrollIntoView = originalScroll;
      else delete proto.scrollIntoView;
    });

    it("focuses and scrolls to New password when the window is open", async () => {
      const scroll = vi.fn();
      Element.prototype.scrollIntoView = scroll;
      stubFetchRoutes(openWindowMe());
      renderWithRouter(<ChangePasswordForm />, "/#change-password");
      const input = await screen.findByLabelText("New password");
      await waitFor(() => expect(input).toHaveFocus());
      expect(scroll).toHaveBeenCalled();
      // The router also scrolls the #change-password form into view, in either order.
      expect(scroll.mock.contexts).toContain(input);
    });

    it("focuses nothing without the hash", async () => {
      const scroll = vi.fn();
      Element.prototype.scrollIntoView = scroll;
      stubFetchRoutes(openWindowMe());
      renderWithRouter(<ChangePasswordForm />, "/");
      const input = await screen.findByLabelText("New password");
      await screen.findByText(WINDOW_LINE);
      expect(input).not.toHaveFocus();
      expect(scroll).not.toHaveBeenCalled();
    });
  });
});
