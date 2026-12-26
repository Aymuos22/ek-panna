import { describe, expect, it } from "vitest";
import { turnBetween } from "../src/app/pages.ts";

describe("which way the page turns", () => {
  it("goes forward into the book and back out of it", () => {
    expect(turnBetween("/", "/book/godaan", 0)).toBe("forward");
    expect(turnBetween("/book/godaan", "/listen/godaan/hi-IN", 0)).toBe("forward");
    expect(turnBetween("/listen/godaan/hi-IN", "/book/godaan", 0)).toBe("back");
    expect(turnBetween("/requests", "/", 0)).toBe("back");
    expect(turnBetween("/", "/account", 0)).toBe("forward");
    expect(turnBetween("/trailer/godaan/hi-IN", "/book/godaan", 0)).toBe("back");
  });
  it("turns between a story and what follows it, on the same screen", () => {
    expect(turnBetween("/listen/godaan/hi-IN", "/listen/godaan/hi-IN#afterword", 0)).toBe("forward");
    expect(turnBetween("/listen/godaan/hi-IN#afterword", "/listen/godaan/hi-IN", 0)).toBe("back");
    expect(turnBetween("/listen/godaan/hi-IN", "/listen/godaan/hi-IN#afterword", -1)).toBe("back");
    expect(turnBetween("/listen/godaan/hi-IN/teaser#afterword", "/listen/godaan/hi-IN", 0)).toBe("back");
    expect(turnBetween("/listen/godaan/hi-IN", "/listen/godaan/hi-IN#something", 0)).toBeNull();
  });
  it("follows the browser's back and forward buttons", () => {
    expect(turnBetween("/book/godaan", "/requests", -1)).toBe("back");
    expect(turnBetween("/", "/book/godaan", 1)).toBe("forward");
    expect(turnBetween("/", "/listen/godaan/hi-IN", -2)).toBe("back");
  });
  it("doesn't turn within a screen, or to the sheets for the people who run the app", () => {
    expect(turnBetween("/listen/godaan/hi-IN", "/listen/godaan/ta-IN", 0)).toBeNull();
    expect(turnBetween("/admin", "/", -1)).toBeNull();
    expect(turnBetween("/", "/constructor", 0)).toBeNull();
  });
});
