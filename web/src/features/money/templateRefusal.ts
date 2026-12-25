// What to tell a person when the server refuses to save, rename or delete a
// template.
import { ApiError } from "../../api/client";
import { apiErrorMessage } from "../../api/errorMessage";
import { BUDGET_COPY } from "./budgetCopy";

const COPY = BUDGET_COPY.templates;

export function isNameTaken(err: unknown): boolean {
  return err instanceof ApiError && err.code === "BUDGET_PRESET_NAME_TAKEN";
}

// Someone else in the household deleted the template first.
export function isAlreadyDeleted(err: unknown): boolean {
  return err instanceof ApiError && err.status === 404;
}

// The server's own sentence for everything but a bad name: at the limit, for
// one, it names the number.
export function templateRefusalMessage(err: unknown): string {
  if (isNameTaken(err)) return COPY.nameTaken;
  if (err instanceof ApiError && err.code === "BUDGET_PRESET_NAME_REQUIRED") return COPY.nameRequired;
  return apiErrorMessage(err, COPY.somethingWentWrong);
}
