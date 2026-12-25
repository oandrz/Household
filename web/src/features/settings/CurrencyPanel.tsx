// The Currency & region panel (design/Household Dashboard.dc.html's
// Settings screen, third card). The design's own mockup only makes "Show
// {X} equivalents" interactive -- the FX-rate row still carries no onClick
// and renders as plain text, matching that. The primary-currency row used
// to match it too, but the backend has always fully supported changing it
// (PATCH /household's primaryCurrency field, requireOwner-gated, validated
// through domain.NewMoney) -- this panel was just the only place with no
// way to reach it. It is now the one owner-only control in this panel
// without a mockup precedent, added because of that gap rather than
// because the design asked for it.
import { type FormEvent, useState } from "react";
import { apiErrorMessage } from "../../api/errorMessage";
import { useCurrencies, useMe } from "../auth/useAuth";
import { ToggleSwitch } from "../../components/ToggleSwitch";
import { TOGGLE_LABEL_CLASS } from "../../components/fieldClasses";
import { CURRENCY_CHANGE_BUDGET_WARNING, currencyLabel, PRIMARY_CURRENCY_LOCKED_NOTICE } from "./copy";
import { TimeZoneRow } from "./TimeZoneRow";
import { useHousehold, useUpdateHousehold } from "./useHousehold";

// Mirrors the backend's own rule (api/internal/domain/money.go's NewMoney:
// "currency must be three letters" and "must be uppercase") so an obviously
// invalid code never leaves the browser -- the 422 INVALID_CURRENCY
// response is still what actually gates anything the backend itself would
// reject (an uppercase three-letter code that isn't a real currency, say);
// this is a client-side head start, not a replacement for it.
const CURRENCY_CODE_PATTERN = /^[A-Z]{3}$/;

export function CurrencyPanel() {
  const me = useMe();
  const household = useHousehold();
  const updateHousehold = useUpdateHousehold();
  const currencies = useCurrencies();
  const isOwner = me.data?.membership.role === "owner";
  // The server refuses a change of primary currency once the household holds
  // investments, and GET /household says so. An owner is told here, before
  // Save, and gets no field to type a change the server would turn down.
  // The server's refusal stays: this only saves the person the round trip.
  const currencyLocked = household.data?.primaryCurrencyLocked === true;
  const canEditCurrency = isOwner && !currencyLocked;

  // The served list is the one place a symbol comes from now -- see
  // copy.ts's currencyLabel. An unrecognised or not-yet-loaded code simply
  // has no match here, and currencyLabel already renders the bare code for
  // that case.
  const primarySymbol = currencies.data?.currencies.find(
    (c) => c.code === household.data?.primaryCurrency,
  )?.symbol;

  // currencyInput mirrors household.data.primaryCurrency until the owner
  // starts typing (currencyTouched) -- the "derive state from props during
  // render, stop once the user takes over" pattern React's own docs
  // describe for syncing a controlled input to server data without a
  // separate effect. Untouched, it tracks the fetched value, including
  // across a refetch from something else changing it. Touched, it holds
  // exactly what the owner typed, so a rejected save (422) leaves their
  // attempted value on screen to correct rather than silently reverting it.
  const [currencyInput, setCurrencyInput] = useState("");
  const [currencyTouched, setCurrencyTouched] = useState(false);
  if (household.isSuccess && !currencyTouched && currencyInput !== household.data.primaryCurrency) {
    setCurrencyInput(household.data.primaryCurrency);
  }

  // The second currency, or null when the household has none worth offering.
  // Sign-up stores the primary currency as the second one too, because no
  // control chooses a second currency yet. Offering "Show SGD equivalents"
  // beside an SGD primary currency is a switch that can show nothing, so that
  // case is treated as no second currency rather than as a choice.
  const secondCurrency =
    household.data &&
    household.data.secondaryCurrency !== "" &&
    household.data.secondaryCurrency !== household.data.primaryCurrency
      ? household.data.secondaryCurrency
      : null;

  const trimmedCurrencyInput = currencyInput.trim().toUpperCase();
  const canSaveCurrency =
    canEditCurrency &&
    household.isSuccess &&
    CURRENCY_CODE_PATTERN.test(trimmedCurrencyInput) &&
    trimmedCurrencyInput !== household.data.primaryCurrency &&
    !updateHousehold.isPending;

  function handleCurrencySubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSaveCurrency) return;
    // Triggered by a form submit (a click or an Enter keypress), not a
    // mount effect -- unlike MagicLinkConsumeScreen's old bug (see
    // useAuth.ts's useConsumeMagicLink comment), a per-call mutate()
    // onSuccess fired from here is subscribed for the component's whole
    // lifetime up to this point, not torn down and rebuilt the way a mount
    // effect's subscription is, so it's safe to rely on: the same pattern
    // AcceptInviteForm and NewSpaceModal already use for a form submit.
    updateHousehold.mutate(
      { primaryCurrency: trimmedCurrencyInput },
      { onSuccess: () => setCurrencyTouched(false) },
    );
  }

  return (
    <section className="rounded-xl border border-hairline bg-card p-[22px]">
      <h2 className="mb-4 text-sm font-semibold text-ink">Currency &amp; region</h2>

      {household.isPending && <p className="text-xs text-muted">Loading…</p>}
      {household.isError && (
        <p role="alert" className="text-xs text-danger">
          Couldn't load the household's currency settings.
        </p>
      )}

      {household.isSuccess && (
        <div className="flex flex-col gap-3.5 text-[13px]">
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              {/* <label htmlFor> only when the input it names actually renders
                  (an owner whose currency is not locked, below) -- anyone else's
                  browser otherwise has a <label for="primary-currency"> pointing
                  at an id that is never in the DOM, a dangling-label DevTools
                  accessibility issue. A plain <span> carries the same wording
                  without claiming to label a control that isn't there. */}
              {canEditCurrency ? (
                <label htmlFor="primary-currency" className="text-ink">
                  Primary currency
                </label>
              ) : (
                <span className="text-ink">Primary currency</span>
              )}
              {canEditCurrency ? (
                <form onSubmit={handleCurrencySubmit} className="flex items-center gap-2">
                  <input
                    id="primary-currency"
                    type="text"
                    value={currencyInput}
                    disabled={updateHousehold.isPending}
                    onChange={(event) => {
                      setCurrencyTouched(true);
                      setCurrencyInput(event.target.value.toUpperCase().slice(0, 3));
                    }}
                    maxLength={3}
                    aria-describedby="primary-currency-budget-warning"
                    // min-h-11/lg:min-h-0: py-2.5 alone measured short of the
                    // 44px floor at this text size -- TransactionFilters.tsx's
                    // own SELECT_CLASS comment has the measured numbers.
                    className="min-h-11 w-16 rounded-lg border border-hairline px-3 py-2.5 text-center font-semibold uppercase text-ink disabled:cursor-not-allowed disabled:opacity-60 lg:min-h-0 lg:py-1.5"
                  />
                  <button
                    type="submit"
                    disabled={!canSaveCurrency}
                    className="min-h-11 rounded-lg bg-accent px-2.5 py-2.5 text-[11px] font-semibold text-white disabled:cursor-not-allowed disabled:opacity-60 lg:min-h-0 lg:py-1.5"
                  >
                    Save
                  </button>
                </form>
              ) : (
                <span className="rounded-lg border border-hairline px-3 py-1.5 font-semibold text-ink">
                  {currencyLabel(household.data.primaryCurrency, primarySymbol)}
                </span>
              )}
            </div>
            {canEditCurrency && (
              <p id="primary-currency-budget-warning" className="text-[11.5px] leading-snug text-muted">
                {CURRENCY_CHANGE_BUDGET_WARNING}
              </p>
            )}
            {isOwner && currencyLocked && (
              <p className="text-[11.5px] leading-snug text-muted">{PRIMARY_CURRENCY_LOCKED_NOTICE}</p>
            )}
          </div>

          {secondCurrency === null ? (
            <div className="flex items-center justify-between">
              <span className="text-ink">Second currency</span>
              <span className="text-muted">None set</span>
            </div>
          ) : (
            <label className={`flex items-center justify-between ${TOGGLE_LABEL_CLASS}`}>
              <span className="block">
                <span className="block text-ink">Show {secondCurrency} equivalents</span>
                <span className="block mt-0.5 text-[11.5px] text-muted">
                  Shown alongside the primary currency
                </span>
              </span>
              <ToggleSwitch
                checked={household.data.showSecondaryCurrency}
                disabled={!isOwner || updateHousehold.isPending}
                onChange={() =>
                  updateHousehold.mutate({
                    showSecondaryCurrency: !household.data.showSecondaryCurrency,
                  })
                }
                // The visible label's exact words: someone using voice control
                // says what they see, and a different spoken name never matches.
                label={`Show ${secondCurrency} equivalents`}
              />
            </label>
          )}

          <div className="flex items-center justify-between">
            <span className="text-ink">FX rate</span>
            {/* domain.Household.FXRateMode is "inert until a live provider
                exists" (api/internal/domain/identity.go) -- there is no live
                numeric rate to show yet, unlike the design's "S$1 = Rp
                12,410 · auto". Rendering only the mode itself is honest
                about what this slice actually has; a live rate is a later
                slice's job, not something to fabricate here. */}
            <span className="text-muted">
              {household.data.fxRateMode === "auto" ? "Auto" : "Manual"}
            </span>
          </div>

          {updateHousehold.isError && (
            <p role="alert" className="text-[11px] text-danger">
              {apiErrorMessage(updateHousehold.error, "Something went wrong saving that. Please try again.")}
            </p>
          )}

          {/* The "region" half of this card. Its own component, with its own
              save and its own error line. */}
          <TimeZoneRow />
        </div>
      )}
    </section>
  );
}
