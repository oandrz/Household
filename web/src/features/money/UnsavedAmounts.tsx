// The register of amount fields on a page. Each AmountField keeps its own
// typed text, so a page that wants to know "is anything unsaved?" before the
// person leaves has to ask them all. They sign in here so that it can.
import { createContext, type ReactNode, useContext, useState } from "react";

type AmountFieldEntry = {
  // What to call the field when saying it was not saved.
  label: string;
  hasUnsaved(): boolean;
  // Saves what is typed, and answers whether the field is now settled: false
  // when the number was bad or the server refused it.
  commit(): Promise<boolean>;
};

type UnsavedAmounts = {
  // Answers the function that takes the field off the register again.
  register(id: string, field: AmountFieldEntry): () => void;
  // Saves every field with unsaved text, and names the first that refused.
  // Its id is the input's own, so the page can move the person to it.
  flush(): Promise<{ ok: true } | { ok: false; id: string; label: string }>;
  hasUnsaved(): boolean;
};

const UnsavedAmountsContext = createContext<UnsavedAmounts | null>(null);

function createUnsavedAmounts(): UnsavedAmounts {
  const fields = new Map<string, AmountFieldEntry>();
  const unsavedFields = () => [...fields].filter(([, field]) => field.hasUnsaved());

  return {
    register(id, field) {
      fields.set(id, field);
      return () => {
        // Only its own entry: a field that took over the id keeps its place.
        if (fields.get(id) === field) fields.delete(id);
      };
    },
    async flush() {
      // Round again after each wait: what was typed while the saves were out
      // is unsaved too.
      for (let unsaved = unsavedFields(); unsaved.length > 0; unsaved = unsavedFields()) {
        const settled = await Promise.all(unsaved.map(([, field]) => field.commit()));
        const refused = unsaved.find((_, index) => !settled[index]);
        if (refused) return { ok: false, id: refused[0], label: refused[1].label };
      }
      return { ok: true };
    },
    hasUnsaved: () => unsavedFields().length > 0,
  };
}

export function UnsavedAmountsProvider({ children }: { children: ReactNode }) {
  // One register for the life of the page. It is not state to draw: fields
  // change it as the person types, and nothing should re-render for that.
  const [register] = useState(createUnsavedAmounts);
  return <UnsavedAmountsContext value={register}>{children}</UnsavedAmountsContext>;
}

// Beside its provider, because neither is any use without the other. The rule
// it breaks only costs a full reload when this file is edited in development.
// eslint-disable-next-line react-refresh/only-export-components
export function useUnsavedAmounts(): UnsavedAmounts {
  const register = useContext(UnsavedAmountsContext);
  if (!register) throw new Error("useUnsavedAmounts needs an UnsavedAmountsProvider above it");
  return register;
}
