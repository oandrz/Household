// Asked once a template has been saved with new categories: should this month
// and later ones get those caps too? A month keeps its own copy of whatever it
// was filled from, so without this the new category would have no cap in any
// month already set up.
//
// It covers every month ahead that has caps, not only those filled from this
// template: no month records which one it was filled from.
import { useEffect, useRef, useState } from "react";
import { apiErrorMessage } from "../../api/errorMessage";
import { BUDGET_COPY } from "./budgetCopy";
import type { Category, UpcomingMonth } from "./budgetSchemas";
import { formatMoney } from "./formatMoney";
import { LoadFailed } from "./LoadFailed";
import { monthLabel } from "./month";
import { listed, monthList, offerFor } from "./monthOffer";
import {
  TEMPLATE_PRIMARY_BUTTON_CLASS,
  TEMPLATE_BUTTON_CLASS,
  TEMPLATE_TEXT_BUTTON_CLASS,
} from "./templateClasses";
import type { NewCap } from "./templateDraft";
import { useAddMissingCaps, useUpcomingMonths, wasRefused } from "./useMissingCaps";

const COPY = BUDGET_COPY.templates;
const OFFER = COPY.addToMonths;

type OfferProps = {
  templateName: string;
  caps: NewCap[];
  // For the categories' names.
  all: Category[];
  currency: string;
  symbol?: string;
  // Back to the list, which says this.
  onDone: (notice: string) => void;
};

export function AddCapsToMonths(props: OfferProps) {
  const { templateName, caps, onDone } = props;
  const upcoming = useUpcomingMonths();
  // Set once an add got no answer. The caps may be in the months by then, so
  // nothing here may say that the months have not changed.
  const mayHaveAdded = useRef(false);
  const doneWithoutAdding = () =>
    onDone(mayHaveAdded.current ? COPY.saved(templateName) : COPY.savedOnly(templateName));
  const headingRef = useRef<HTMLHeadingElement>(null);
  const isNothingToOffer = upcoming.data !== undefined && offerFor(caps, upcoming.data).offered.length === 0;

  useEffect(() => headingRef.current?.focus(), []);

  // Through a ref, so that only the answer arriving can end the offer.
  const finish = useRef(doneWithoutAdding);
  useEffect(() => {
    finish.current = doneWithoutAdding;
  });
  useEffect(() => {
    if (isNothingToOffer) finish.current();
  }, [isNothingToOffer]);

  return (
    <div className="flex flex-col gap-3.5">
      <h3 ref={headingRef} tabIndex={-1} className="text-[15px] font-semibold text-ink">
        {COPY.saved(templateName)}
      </h3>
      {upcoming.isLoading && <p className="text-xs text-muted">{COPY.loading}</p>}
      {upcoming.isError && !upcoming.data && (
        <>
          <LoadFailed message={OFFER.loadError} onTryAgain={() => void upcoming.refetch()} />
          <button type="button" onClick={doneWithoutAdding} className={TEMPLATE_TEXT_BUTTON_CLASS}>
            {COPY.back}
          </button>
        </>
      )}
      {upcoming.data && !isNothingToOffer && (
        <Offer
          {...props}
          upcoming={upcoming.data}
          onReload={async () => void (await upcoming.refetch())}
          onUnconfirmed={() => {
            mayHaveAdded.current = true;
          }}
          onDecline={doneWithoutAdding}
        />
      )}
    </div>
  );
}

function Offer({
  caps,
  all,
  currency,
  symbol,
  upcoming,
  onReload,
  onUnconfirmed,
  onDecline,
  onDone,
}: OfferProps & {
  upcoming: UpcomingMonth[];
  onReload: () => Promise<void>;
  // An add was sent and no answer came back.
  onUnconfirmed: () => void;
  onDecline: () => void;
}) {
  const addMissingCaps = useAddMissingCaps();
  // The months not wanted, rather than those that are: a month that appears
  // when the list is read again then starts ticked, like the rest did.
  const [unticked, setUnticked] = useState<ReadonlySet<string>>(new Set());
  const [isAdding, setIsAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // A ref beside isAdding, because a second press can arrive before React has
  // drawn the first.
  const isSending = useRef(false);
  const isMounted = useRef(true);

  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
    };
  }, []);

  const { offered, complete } = offerFor(caps, upcoming);
  const months = offered.map(({ month }) => month).filter((month) => !unticked.has(month));
  const namesOf = (some: NewCap[]) =>
    listed(
      some.map(
        ({ categoryId }) => all.find(({ id }) => id === categoryId)?.name ?? BUDGET_COPY.categoryPicker.keptUnnamed,
      ),
    );

  function toggle(month: string) {
    setUnticked((last) => {
      const next = new Set(last);
      if (!next.delete(month)) next.add(month);
      return next;
    });
  }

  async function add() {
    if (isSending.current) return;
    isSending.current = true;
    setIsAdding(true);
    setError(null);
    try {
      const added = await addMissingCaps({ months, caps });
      if (!isMounted.current) return;
      onDone(added.length > 0 ? OFFER.added(monthList(added.map(({ month }) => month))) : OFFER.nothingToAdd);
    } catch (err) {
      if (!isMounted.current) return;
      if (!wasRefused(err)) {
        onUnconfirmed();
        setError(OFFER.unconfirmed);
      } else if (err.code === "BUDGET_MONTH_OUT_OF_RANGE") {
        // Left open past the end of a month, so its first month is over.
        setError(OFFER.listChanged);
        await onReload();
      } else {
        setError(apiErrorMessage(err, COPY.somethingWentWrong));
      }
    } finally {
      isSending.current = false;
      setIsAdding(false);
    }
  }

  return (
    <>
      <div className="flex flex-col gap-1.5">
        <p className="text-[13px] font-semibold text-ink">{OFFER.question(caps.length)}</p>
        <ul className="text-[13px] text-ink">
          {caps.map((cap) => (
            <li key={cap.categoryId} className="flex justify-between gap-3">
              <span className="min-w-0">{namesOf([cap])}</span>{" "}
              <span className="flex-none tabular-nums">{formatMoney(cap.capMinor, currency, symbol)}</span>
            </li>
          ))}
        </ul>
      </div>
      <p className="text-xs leading-relaxed text-muted">{OFFER.whichMonths}</p>
      <ul className="flex flex-col">
        {offered.map(({ month, missing }) => (
          <li key={month}>
            <label className="flex min-h-11 items-center gap-2.5 text-[13px] text-ink lg:min-h-8">
              <input
                type="checkbox"
                checked={!unticked.has(month)}
                disabled={isAdding}
                onChange={() => toggle(month)}
                className="h-4 w-4 flex-none accent-accent"
              />
              <span className="min-w-0">
                {missing.length < caps.length
                  ? OFFER.monthWithSome(monthLabel(month), namesOf(missing))
                  : monthLabel(month)}
              </span>
            </label>
          </li>
        ))}
      </ul>
      {complete.length > 0 && (
        <p className="text-xs leading-relaxed text-muted">
          {OFFER.alreadyHas(monthList(complete), complete.length === 1, caps.length === 1 ? namesOf(caps) : null)}
        </p>
      )}
      {error && (
        <p role="alert" className="text-xs leading-snug text-danger">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2.5">
        <button
          type="button"
          disabled={isAdding}
          onClick={onDecline}
          className={`${TEMPLATE_BUTTON_CLASS} flex-1`}
        >
          {OFFER.no}
        </button>
        <button
          type="button"
          disabled={isAdding || months.length === 0}
          onClick={() => void add()}
          className={`${TEMPLATE_PRIMARY_BUTTON_CLASS} flex-1`}
        >
          {OFFER.add(months.length)}
        </button>
      </div>
    </>
  );
}
