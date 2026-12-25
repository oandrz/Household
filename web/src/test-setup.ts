// Registers @testing-library/jest-dom's matchers (toBeInTheDocument, etc.)
// against Vitest's expect. Every test file gets this for free via
// vitest.config.ts's setupFiles.
import "@testing-library/jest-dom/vitest";

// jsdom has no layout, so its scrollTo only prints "Not implemented". The
// router calls it on every move to another page. Not a vi.fn(): a test that
// restores its mocks would bring the message back.
window.scrollTo = () => {};
