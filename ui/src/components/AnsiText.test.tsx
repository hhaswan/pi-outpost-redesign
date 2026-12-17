import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { StatusText } from "./AnsiText";

describe("StatusText", () => {
  it("renders plain extension text as before, with no progressbar role", () => {
    render(<StatusText text="Codex ready" />);
    expect(screen.getByText("Codex ready")).toBeInTheDocument();
    expect(screen.queryByRole("progressbar")).toBeNull();
  });

  it("replaces a block-glyph quota bar with an accessible progressbar labelled with its percent", () => {
    render(<StatusText text="Codex 5h · ░░░▓▓░░░░░ 4%" />);
    const bar = screen.getByRole("progressbar");
    expect(bar).toHaveAttribute("aria-valuenow", "4");
    expect(bar).toHaveAttribute("aria-valuemin", "0");
    expect(bar).toHaveAttribute("aria-valuemax", "100");
    expect(bar.getAttribute("aria-label")).toMatch(/4%/);
    // The raw glyphs are not left in the DOM as text.
    expect(screen.queryByText(/░/)).toBeNull();
  });
});
