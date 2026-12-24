import { afterEach, expect, test, vi } from "vitest";

import { runInMicrotask } from "../../src/utils/runInMicrotask";

afterEach(() => {
  vi.useRealTimers();
});

test("Runs the callback after the current task", async () => {
  expect.assertions(2);

  const callback = vi.fn<() => void>();
  runInMicrotask(callback);

  expect(callback).not.toHaveBeenCalled();

  await Promise.resolve();

  expect(callback).toHaveBeenCalledTimes(1);
});

test("Throws the callback's error as an uncaught one", async () => {
  expect.assertions(1);

  vi.useFakeTimers();
  runInMicrotask(() => {
    throw new Error("Failed");
  });
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();

  expect(() => vi.runAllTimers()).toThrow("Failed");
});
