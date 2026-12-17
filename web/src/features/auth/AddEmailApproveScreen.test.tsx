import { fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { stubFetchRoutes } from "../../test/fetchStub";
import { renderWithRouter } from "../../test/renderWithRouter";
import { AddEmailApproveScreen } from "./AddEmailApproveScreen";

const preview = {
  status: 200,
  body: { email: "mia@example.com", displayName: "Mia" },
};

const expired = {
  status: 410,
  body: { error: { code: "TOKEN_EXPIRED", message: "Link expired." } },
};

function postCalls(fetchMock: ReturnType<typeof stubFetchRoutes>) {
  return fetchMock.mock.calls.filter(
    ([input, init]) =>
      String(input) === "/api/v1/auth/email/approve" &&
      (init as RequestInit | undefined)?.method === "POST",
  );
}

describe("AddEmailApproveScreen", () => {
  it("approve page shows the address before anything is approved", async () => {
    const fetchMock = stubFetchRoutes({
      "GET /api/v1/auth/email/approve/tok%2F1": preview,
    });

    renderWithRouter(<AddEmailApproveScreen token="tok/1" />);

    expect(
      await screen.findByRole("heading", { name: "Add this email to Mia's Hearth account?" }),
    ).toBeInTheDocument();
    expect(screen.getByTestId("email-address")).toHaveTextContent("mia@example.com");
    expect(
      screen.getByText("We'll email a link to this address. You choose your password there."),
    ).toBeInTheDocument();
    // The reader here is the account owner: an approve link they didn't ask
    // for means someone else holds their session, so the advice is the bot's
    // own -- Sign out everywhere -- not "nothing changes".
    expect(
      screen.getByText(
        "If you didn't ask for this, someone may be signed in as you. Close this page and use Sign out everywhere in Settings.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Nothing changes/)).not.toBeInTheDocument();
    // A long account name in the heading must wrap, not widen the page.
    expect(
      screen.getByRole("heading", { name: "Add this email to Mia's Hearth account?" }).className,
    ).toContain("break-words");
    expect(postCalls(fetchMock)).toHaveLength(0);
    // Nothing but the preview GET, and no session lookup.
    expect(fetchMock.mock.calls.map(([input]) => String(input))).toEqual([
      "/api/v1/auth/email/approve/tok%2F1",
    ]);
  });

  it("approve page posts only on the button", async () => {
    const captured: unknown[] = [];
    const fetchMock = stubFetchRoutes({
      "GET /api/v1/auth/email/approve/tok": preview,
      "POST /api/v1/auth/email/approve": {
        status: 200,
        body: { email: "mia@example.com" },
        capture: (body) => captured.push(body),
      },
    });

    renderWithRouter(<AddEmailApproveScreen token="tok" />);
    const button = await screen.findByRole("button", { name: /approve/i });
    expect(postCalls(fetchMock)).toHaveLength(0);

    fireEvent.click(button);
    fireEvent.click(button);

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Check mia@example.com for a link to finish.",
    );
    expect(postCalls(fetchMock)).toHaveLength(1);
    expect(captured).toEqual([{ token: "tok" }]);
  });

  it("a 410 on the preview says the link is dead", async () => {
    stubFetchRoutes({ "GET /api/v1/auth/email/approve/tok": expired });
    renderWithRouter(<AddEmailApproveScreen token="tok" />);
    expect(
      await screen.findByText("This link has expired or has already been used."),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Go to Settings" })).toHaveAttribute(
      "href",
      "/settings#your-sign-in",
    );
    expect(screen.queryByRole("button", { name: /approve/i })).not.toBeInTheDocument();
  });

  it("a 410 on the approve click says the link is dead", async () => {
    stubFetchRoutes({
      "GET /api/v1/auth/email/approve/tok": preview,
      "POST /api/v1/auth/email/approve": expired,
    });
    renderWithRouter(<AddEmailApproveScreen token="tok" />);
    fireEvent.click(await screen.findByRole("button", { name: /approve/i }));
    await waitFor(() =>
      expect(
        screen.getByText("This link has expired or has already been used."),
      ).toBeInTheDocument(),
    );
    expect(screen.getByRole("link", { name: "Go to Settings" })).toHaveAttribute(
      "href",
      "/settings#your-sign-in",
    );
    // A dead link is final: nothing to press again.
    expect(screen.queryByRole("button", { name: /approve/i })).not.toBeInTheDocument();
  });

  it("after a failure that is not a dead link, the button stays and a second press sends again", async () => {
    const fetchMock = stubFetchRoutes({
      "GET /api/v1/auth/email/approve/tok": preview,
      "POST /api/v1/auth/email/approve": [
        { status: 500, body: { error: { code: "INTERNAL", message: "boom" } } },
        { status: 200, body: { email: "mia@example.com" } },
      ],
    });
    renderWithRouter(<AddEmailApproveScreen token="tok" />);
    fireEvent.click(await screen.findByRole("button", { name: /approve/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Something went wrong. Please try again.",
    );

    fireEvent.click(screen.getByRole("button", { name: /approve/i }));
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Check mia@example.com for a link to finish.",
    );
    expect(postCalls(fetchMock)).toHaveLength(2);
  });

  // Approving spends the token, so reading the preview again answers 410.
  // That must not replace the success with the dead-link message.
  it("keeps showing success when the preview is read again after approving", async () => {
    stubFetchRoutes({
      "GET /api/v1/auth/email/approve/tok": [preview, expired],
      "POST /api/v1/auth/email/approve": { status: 200, body: { email: "mia@example.com" } },
    });
    const { queryClient } = renderWithRouter(<AddEmailApproveScreen token="tok" />);
    fireEvent.click(await screen.findByRole("button", { name: /approve/i }));
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Check mia@example.com for a link to finish.",
    );

    await queryClient.refetchQueries({ queryKey: ["add-email-approve-preview", "tok"] });
    await waitFor(() =>
      expect(
        queryClient.getQueryState(["add-email-approve-preview", "tok"])?.status,
      ).toBe("error"),
    );
    expect(screen.getByRole("status")).toHaveTextContent("Check mia@example.com for a link to finish.");
    expect(screen.queryByText(/expired or has already been used/)).not.toBeInTheDocument();
  });
});
