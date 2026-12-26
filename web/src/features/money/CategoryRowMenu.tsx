// The ⋯ button at the end of a category's row, and the small menu it opens.
// It follows the ARIA menu button pattern: the first item takes focus, the
// arrow keys move, and closing gives focus back to the button.
import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import { MoreIcon } from "../../components/icons";

type CategoryRowMenuProps = {
  buttonId: string;
  label: string;
  items: { label: string; onSelect(): void }[];
  className?: string;
};

export function CategoryRowMenu({ buttonId, label, items, className = "" }: CategoryRowMenuProps) {
  const [isOpen, setIsOpen] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  function close() {
    setIsOpen(false);
    buttonRef.current?.focus({ preventScroll: true });
  }

  useEffect(() => {
    if (!isOpen) return;
    listRef.current?.querySelector<HTMLElement>("[role=menuitem]")?.focus();
    // The last row's menu opens past the bottom of the window. Optional
    // because jsdom does not have it.
    listRef.current?.scrollIntoView?.({ block: "nearest" });
    // On the press, not the click: focus goes back to the button first, and a
    // field that was pressed then takes it as usual.
    function handlePress(event: MouseEvent) {
      if (event.target instanceof Node && wrapperRef.current?.contains(event.target)) return;
      close();
    }
    document.addEventListener("mousedown", handlePress);
    return () => document.removeEventListener("mousedown", handlePress);
  }, [isOpen]);

  function moveFocus(step: 1 | -1) {
    const menuItems = [...(listRef.current?.querySelectorAll<HTMLElement>("[role=menuitem]") ?? [])];
    const from = menuItems.findIndex((item) => item === document.activeElement);
    menuItems[(from + step + menuItems.length) % menuItems.length]?.focus();
  }

  function handleKeyDown(event: KeyboardEvent) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      moveFocus(event.key === "ArrowDown" ? 1 : -1);
    } else if (event.key === "Escape" || event.key === "Tab") {
      // Tab is not prevented, so it carries on from the button.
      close();
    }
  }

  return (
    <div ref={wrapperRef} className={`relative flex-none ${className}`}>
      <button
        ref={buttonRef}
        id={buttonId}
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        onClick={() => (isOpen ? close() : setIsOpen(true))}
        className="grid min-h-11 min-w-11 place-items-center rounded-lg text-label hover:bg-canvas"
      >
        <MoreIcon />
      </button>
      {isOpen && (
        <div
          ref={listRef}
          role="menu"
          aria-label={label}
          onKeyDown={handleKeyDown}
          className="absolute right-0 top-full z-10 min-w-36 rounded-lg border border-hairline bg-card py-1 shadow-[var(--shadow-auth-card)]"
        >
          {items.map((item) => (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              tabIndex={-1}
              onClick={() => {
                close();
                item.onSelect();
              }}
              className="flex min-h-11 w-full items-center px-3.5 text-left text-[13.5px] text-ink hover:bg-canvas"
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
