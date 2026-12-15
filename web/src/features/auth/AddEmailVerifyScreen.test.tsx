import { fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { stubFetchRoutes } from "../../test/fetchStub";
import { renderWithRouter } from "../../test/renderWithRouter";
import { AddEmailVerifyScreen } from "./AddEmailVerifyScreen";

const preview = { status: 200, body: { email: "mia@example.com" } };

const expired = {
  status: 410,
  body: { error: { code: "TOKEN_EXPIRED", message: "Link expired." } },
};

function postCalls(fetchMock: ReturnType<typeof stubFetchRoutes>) {
  return fetchMock.mock.calls.filter(
    ([input, init]) =>
      String(input) === "/api/v1/auth/email/verify" &&
      (init as RequestInit | undefined)?.method === "POST",
  );
}

describe("AddEmailVerifyScreen", () => {
  it("shows the address and posts nothing until the button is clicked", async () => {
    const fetchMock = stubFetchRoutes({
      "GET /api/v1/auth/email/verify/tok%2F1": preview,
    });
    renderWithRouter(<AddEmailVerifyScreen token="tok/1" />);
    expect(
      await screen.findByText("Finish adding mia@example.com to your Hearth account?"),
    ).toBeInTheDocument();
    expect(postCalls(fetchMock)).toHaveLength(0);
    expect(fetchMock.mock.calls.map(([input]) => String(input))).toEqual([
      "/api/v1/auth/email/verify/tok%2F1",
    ]);
  });

  it("finishing links to sign-in and says nothing about other devices when they were signed out", async () => {
    stubFetchRoutes({
      "GET /api/v1/auth/email/verify/tok": preview,
      "POST /api/v1/auth/email/verify": {
        status: 200,
        body: { email: "mia@example.com", signedOutEverywhere: true },
      },
    });
    renderWithRouter(<AddEmailVerifyScreen token="tok" />);
    fireEvent.click(await screen.findByRole("button", { name: /finish/i }));

    expect(
      await screen.findByText(
        "Done. You can now sign in with mia@example.com and your new password.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /sign in/i })).toHaveAttribute(
      "href",
      "/sign-in",
    );
    expect(screen.queryByText(/couldn't sign out/i)).not.toBeInTheDocument();
  });

  it("verify page shows the sign-out warning when signedOutEverywhere is false", async () => {
    stubFetchRoutes({
      "GET /api/v1/auth/email/verify/tok": preview,
      "POST /api/v1/auth/email/verify": {
        status: 200,
        body: { email: "mia@example.com", signedOutEverywhere: false },
      },
    });
    renderWithRouter(<AddEmailVerifyScreen token="tok" />);
    fireEvent.click(await screen.findByRole("button", { name: /finish/i }));

    expect(
      await screen.findByText(
        "We couldn't sign out your other devices. Use Sign out everywhere in Settings.",
      ),
    ).toBeInTheDocument();
  });

  it("a 410 on the preview says the link is dead", async () => {
    stubFetchRoutes({ "GET /api/v1/auth/email/verify/tok": expired });
    renderWithRouter(<AddEmailVerifyScreen token="tok" />);
    expect(
      await screen.findByText(
        "This link has expired or has already been used. Start again from Settings.",
      ),
    ).toBeInTheDocument();
  });

  it("a 410 on the finish click says the link is dead", async () => {
    stubFetchRoutes({
      "GET /api/v1/auth/email/verify/tok": preview,
      "POST /api/v1/auth/email/verify": expired,
    });
    renderWithRouter(<AddEmailVerifyScreen token="tok" />);
    fireEvent.click(await screen.findByRole("button", { name: /finish/i }));
    await waitFor(() =>
      expect(
        screen.getByText(
          "This link has expired or has already been used. Start again from Settings.",
        ),
      ).toBeInTheDocument(),
    );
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
    fireEvent.click(await screen.findByRole("button", { name: /finish/i }));
    expect(
      await screen.findByText(
        "This address can no longer be added. It belongs to another account.",
      ),
    ).toBeInTheDocument();
  });
});
