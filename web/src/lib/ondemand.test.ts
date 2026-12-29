import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OnDemand, keepLoading, retryDelay, warmUp } from "./ondemand";

/** flaky fails the first n times. */
const flaky = (n: number, v = "page") => {
  const fetch = vi.fn(async () => {
    if (n-- > 0) throw new Error("no network");
    return v;
  });
  return { fetch, x: new OnDemand(fetch) };
};

describe("pages loaded on demand", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("loads once, whoever asks", async () => {
    const { fetch, x } = flaky(0);
    await Promise.all([x.load(), x.load()]);
    await x.load();
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(x.value).toBe("page");
  });

  it("tries again until it works", async () => {
    const { fetch, x } = flaky(3);
    const done = vi.fn();
    const failed = vi.fn();
    keepLoading(x, done, failed);
    await vi.advanceTimersByTimeAsync(6999);
    expect(done).not.toHaveBeenCalled();
    expect(failed.mock.calls).toEqual([[1], [2], [3]]);
    await vi.advanceTimersByTimeAsync(1);
    expect(done).toHaveBeenCalledWith("page");
    expect(fetch).toHaveBeenCalledTimes(4);
  });

  it("stops when the page is left", async () => {
    const { fetch, x } = flaky(9);
    const stop = keepLoading(x, () => {});
    await vi.advanceTimersByTimeAsync(0);
    stop();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("waits longer each time, up to a limit", () => {
    expect([1, 2, 3, 4, 5, 20].map((n) => retryDelay(n))).toEqual([1000, 2000, 4000, 8000, 8000, 8000]);
  });

  it("warms up one page after the other, a failure included", async () => {
    const a = flaky(1);
    const b = flaky(0);
    warmUp([a.x, b.x], 2000);
    await vi.advanceTimersByTimeAsync(1999);
    expect(a.fetch).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(b.fetch).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1000);
    expect([a.x.value, b.x.value]).toEqual(["page", "page"]);
  });
});
