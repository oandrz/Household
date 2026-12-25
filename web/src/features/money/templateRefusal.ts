// Which of the server's refusals about a template need more than its sentence
// shown.
import { ApiError } from "../../api/client";

export function isNameTaken(err: unknown): boolean {
  return err instanceof ApiError && err.code === "BUDGET_PRESET_NAME_TAKEN";
}

// Someone else in the household deleted the template first.
export function isAlreadyDeleted(err: unknown): boolean {
  return err instanceof ApiError && err.status === 404;
}
