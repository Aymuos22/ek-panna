import { describe, expect, it } from "vitest";
import { turnBetween } from "../src/app/pages.ts";

describe("which way the page turns", () => {
  it("goes forward into the book and back out of it", () => {
    expect(turnBetween("/", "/book/godaan", 0)).toBe("forward");
    expect(turnBetween("/book/godaan", "/listen/godaan/hi-IN", 0)).toBe("forward");
    expect(turnBetween("/listen/godaan/hi-IN", "/book/godaan", 0)).toBe("back");
    expect(turnBetween("/requests", "/", 0)).toBe("back");
  });
  it("follows the browser's back and forward buttons", () => {
    expect(turnBetween("/book/godaan", "/requests", -1)).toBe("back");
    expect(turnBetween("/", "/book/godaan", 1)).toBe("forward");
    expect(turnBetween("/", "/listen/godaan/hi-IN", -2)).toBe("back");
  });
  it("doesn't turn within a screen, or to a screen that isn't a main one", () => {
    expect(turnBetween("/listen/godaan/hi-IN", "/listen/godaan/ta-IN", 0)).toBeNull();
    expect(turnBetween("/", "/account", 0)).toBeNull();
    expect(turnBetween("/admin", "/", -1)).toBeNull();
    expect(turnBetween("/", "/constructor", 0)).toBeNull();
  });
});
