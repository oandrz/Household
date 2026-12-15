import { fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { stubFetchRoutes } from "../../test/fetchStub";
import { renderWithRouter } from "../../test/renderWithRouter";
import { AddEmailVerifyScreen } from "./AddEmailVerifyScreen";

const preview = {
  status: 200,
  body: { email: "mia@example.com", displayName: "Mia" },
};

const expired = {
  status: 410,
  body: { error: { code: "TOKEN_EXPIRED", message: "Link expired." } },
};

const DEAD_LINK =
  "This link has expired or has already been used. Start again from Settings.";

function postCalls(fetchMock: ReturnType<typeof stubFetchRoutes>) {
  return fetchMock.mock.calls.filter(
    ([input, init]) =>
      String(input) === "/api/v1/auth/email/verify" &&
      (init as RequestInit | undefined)?.method === "POST",
  );
}

async function finishWith(password: string) {
  fireEvent.change(await screen.findByLabelText("New password"), {
    target: { value: password },
  });
  fireEvent.click(screen.getByRole("button", { name: /finish/i }));
}

describe("AddEmailVerifyScreen", () => {
  it("names the address and the account, and posts nothing until Finish", async () => {
    const fetchMock = stubFetchRoutes({
      "GET /api/v1/auth/email/verify/tok%2F1": preview,
    });
    renderWithRouter(<AddEmailVerifyScreen token="tok/1" />);
    expect(
      await screen.findByText("Finish adding mia@example.com to Mia's Hearth account?"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("If you didn't ask for this, close this page. Nothing changes."),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("New password")).toHaveAttribute(
      "autocomplete",
      "new-password",
    );
    expect(screen.getByText("At least 12 characters")).toBeInTheDocument();
    expect(postCalls(fetchMock)).toHaveLength(0);
    expect(fetchMock.mock.calls.map(([input]) => String(input))).toEqual([
      "/api/v1/auth/email/verify/tok%2F1",
    ]);
  });

  it("sends the password typed here with the token, once, and links to sign-in", async () => {
    const captured: unknown[] = [];
    const fetchMock = stubFetchRoutes({
      "GET /api/v1/auth/email/verify/tok": preview,
      "POST /api/v1/auth/email/verify": {
        status: 200,
        body: { email: "mia@example.com", signedOutEverywhere: true },
        capture: (body) => captured.push(body),
      },
    });
    renderWithRouter(<AddEmailVerifyScreen token="tok" />);
    await finishWith("a-long-new-password");
    fireEvent.click(screen.getByRole("button", { name: /finish/i }));

    expect(
      await screen.findByText(
        "Done. You can now sign in with mia@example.com and your new password.",
      ),
    ).toBeInTheDocument();
    expect(captured).toEqual([{ token: "tok", password: "a-long-new-password" }]);
    expect(postCalls(fetchMock)).toHaveLength(1);
    expect(screen.getByRole("link", { name: /sign in/i })).toHaveAttribute(
      "href",
      "/sign-in",
    );
    expect(screen.queryByText(/Sign out everywhere/)).not.toBeInTheDocument();
  });

  it("refuses a password under 12 characters before sending", async () => {
    const fetchMock = stubFetchRoutes({ "GET /api/v1/auth/email/verify/tok": preview });
    renderWithRouter(<AddEmailVerifyScreen token="tok" />);
    await finishWith("short");

    expect(await screen.findByRole("alert")).toHaveTextContent("at least 12 characters");
    expect(postCalls(fetchMock)).toHaveLength(0);
  });

  it("a refused password keeps the form, and a better one can be sent", async () => {
    const fetchMock = stubFetchRoutes({
      "GET /api/v1/auth/email/verify/tok": preview,
      "POST /api/v1/auth/email/verify": [
        {
          status: 422,
          body: {
            error: {
              code: "PASSWORD_TOO_LONG",
              message: "Password must be at most 256 characters.",
            },
          },
        },
        { status: 200, body: { email: "mia@example.com", signedOutEverywhere: true } },
      ],
    });
    renderWithRouter(<AddEmailVerifyScreen token="tok" />);
    await finishWith("a-long-new-password");
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Password must be at most 256 characters.",
    );

    await finishWith("another-long-password");
    expect(
      await screen.findByText(
        "Done. You can now sign in with mia@example.com and your new password.",
      ),
    ).toBeInTheDocument();
    expect(postCalls(fetchMock)).toHaveLength(2);
  });

  it("warns when the rest of the cut-off failed", async () => {
    stubFetchRoutes({
      "GET /api/v1/auth/email/verify/tok": preview,
      "POST /api/v1/auth/email/verify": {
        status: 200,
        body: { email: "mia@example.com", signedOutEverywhere: false },
      },
    });
    renderWithRouter(<AddEmailVerifyScreen token="tok" />);
    await finishWith("a-long-new-password");

    expect(
      await screen.findByText(
        "Your other devices are signed out, but we couldn't cancel every old sign-in link. Use Sign out everywhere in Settings.",
      ),
    ).toBeInTheDocument();
  });

  it("a 410 on the preview says the link is dead", async () => {
    stubFetchRoutes({ "GET /api/v1/auth/email/verify/tok": expired });
    renderWithRouter(<AddEmailVerifyScreen token="tok" />);
    expect(await screen.findByText(DEAD_LINK)).toBeInTheDocument();
  });

  it("a 410 on Finish says the link is dead and offers nothing to press", async () => {
    stubFetchRoutes({
      "GET /api/v1/auth/email/verify/tok": preview,
      "POST /api/v1/auth/email/verify": expired,
    });
    renderWithRouter(<AddEmailVerifyScreen token="tok" />);
    await finishWith("a-long-new-password");
    await waitFor(() => expect(screen.getByText(DEAD_LINK)).toBeInTheDocument());
    expect(screen.queryByRole("button", { name: /finish/i })).not.toBeInTheDocument();
  });

  it("a 409 shows the server's own message", async () => {
    stubFetchRoutes({
      "GET /api/v1/auth/email/verify/tok": preview,
      "POST /api/v1/auth/email/verify": {
        status: 409,
        body: {
          error: {
            code: "EMAIL_TAKEN",
            message: "This address can no longer be added. It belongs to another account.",
          },
        },
      },
    });
    renderWithRouter(<AddEmailVerifyScreen token="tok" />);
    await finishWith("a-long-new-password");
    expect(
      await screen.findByText(
        "This address can no longer be added. It belongs to another account.",
      ),
    ).toBeInTheDocument();
  });

  // Finishing spends the token, so reading the preview again answers 410.
  // That must not replace "Done" with the dead-link message.
  it("keeps showing Done when the preview is read again after finishing", async () => {
    stubFetchRoutes({
      "GET /api/v1/auth/email/verify/tok": [preview, expired],
      "POST /api/v1/auth/email/verify": {
        status: 200,
        body: { email: "mia@example.com", signedOutEverywhere: true },
      },
    });
    const { queryClient } = renderWithRouter(<AddEmailVerifyScreen token="tok" />);
    await finishWith("a-long-new-password");
    await screen.findByText(/^Done\./);

    await queryClient.refetchQueries({ queryKey: ["add-email-verify-preview", "tok"] });
    await waitFor(() =>
      expect(
        queryClient.getQueryState(["add-email-verify-preview", "tok"])?.status,
      ).toBe("error"),
    );
    expect(screen.getByText(/^Done\./)).toBeInTheDocument();
    expect(screen.queryByText(DEAD_LINK)).not.toBeInTheDocument();
  });
});
