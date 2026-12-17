import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { RawBody } from "./builtin";
import type { ToolItem } from "./types";

function item(output: string): ToolItem {
  return { kind: "tool", toolCallId: "t1", toolName: "bash", args: {}, output } as ToolItem;
}

describe("RawBody", () => {
  it("caps short output at its natural height with no 'Show all' button", () => {
    render(<RawBody item={item("a few lines of output")} />);
    expect(screen.queryByRole("button", { name: "Show all" })).toBeNull();
  });

  it("caps long output and offers 'Show all' to remove the cap", () => {
    // jsdom lays out nothing, so scrollHeight/clientHeight are both 0 by default;
    // this is the one thing a real browser's layout determines that a unit test
    // can only fake, so it is asserted here explicitly rather than assumed.
    const long = Array.from({ length: 200 }, (_, i) => `line ${i}`).join("\n");
    const pre = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "scrollHeight");
    const client = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "clientHeight");
    Object.defineProperty(HTMLElement.prototype, "scrollHeight", { configurable: true, get: () => 4000 });
    Object.defineProperty(HTMLElement.prototype, "clientHeight", { configurable: true, get: () => 288 });
    try {
      render(<RawBody item={item(long)} />);
      const button = screen.getByRole("button", { name: "Show all" });
      expect(button).toBeInTheDocument();
      fireEvent.click(button);
      expect(screen.queryByRole("button", { name: "Show all" })).toBeNull();
    } finally {
      if (pre) Object.defineProperty(HTMLElement.prototype, "scrollHeight", pre);
      if (client) Object.defineProperty(HTMLElement.prototype, "clientHeight", client);
    }
  });
});
