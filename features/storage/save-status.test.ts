import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import Dexie from "dexie";
import { IDBKeyRange, indexedDB } from "fake-indexeddb";
import { QrPlatbyDb } from "./db";
import {
  currentProblem,
  reportFailed,
  reportSaved,
  reportUnavailable,
  saveProblem,
  saveStatusStore,
} from "./save-status";
import type { SliceStorage } from "./slice-sync";
import { connectSlice } from "./slice-sync";

const quota = () => new DOMException("No room", "QuotaExceededError");
const problem = () => currentProblem(saveStatusStore.getState());

const errors = spyOn(console, "error");

beforeEach(() => {
  saveStatusStore.setState(saveStatusStore.getInitialState(), true);
  errors.mockImplementation(() => undefined);
});
afterEach(() => {
  errors.mockRestore();
});

describe("saveProblem", () => {
  test("finds a full disk under what Dexie wraps around it", () => {
    expect(saveProblem(quota())).toBe("quota");
    expect(saveProblem(new Dexie.AbortError("aborted", quota()))).toBe("quota");
    expect(saveProblem(new Dexie.BulkError("bulk", [quota()]))).toBe("quota");
  });

  test("tells storage that is gone from a write that failed", () => {
    expect(saveProblem(new Dexie.OpenFailedError("closed"))).toBe(
      "unavailable"
    );
    expect(saveProblem(new Dexie.DatabaseClosedError())).toBe("unavailable");
    expect(saveProblem(new Dexie.DataCloneError("not cloneable"))).toBe(
      "error"
    );
    expect(saveProblem("text")).toBe("error");
  });
});

describe("the status", () => {
  test("names the open problem that affects most", () => {
    expect(problem()).toBeNull();
    reportFailed("draft", "error");
    expect(problem()).toBe("error");
    reportFailed("payments", "quota");
    expect(problem()).toBe("quota");
    reportSaved("payments");
    expect(problem()).toBe("error");
    reportUnavailable();
    expect(problem()).toBe("unavailable");
  });

  test("a save without a failure before it changes nothing", () => {
    const before = saveStatusStore.getState();
    reportSaved("draft");
    expect(saveStatusStore.getState()).toBe(before);
  });
});

describe("a connected slice", () => {
  const connect = async (slice: Partial<SliceStorage<string, string>>) => {
    let save: (data: string) => void = () => undefined;
    let shown: () => void = () => undefined;
    await connectSlice<string, string>(
      new QrPlatbyDb(`test-${crypto.randomUUID()}`, { IDBKeyRange, indexedDB }),
      "payments",
      {
        hydrate: () => false,
        replace: () => undefined,
        snapshot: () => "",
        subscribe: (listener) => {
          save = listener;
        },
      },
      {
        content: (data) => data,
        load: () => Promise.resolve(null),
        save: () => Promise.resolve(),
        ...slice,
      },
      {
        announce: () => undefined,
        onChange: (_label, reload) => {
          shown = reload;
        },
      }
    );
    const settled = () => new Promise((resolve) => setTimeout(resolve, 0));
    return {
      save: (data: string) => {
        save(data);
        return settled();
      },
      show: () => {
        shown();
        return settled();
      },
    };
  };
  const failure = () => saveStatusStore.getState().failures.payments;

  test("reports a failed write, and the save that made up for it", async () => {
    const full = () => Promise.reject(quota());
    let write: () => Promise<void> = full;
    const slice = await connect({
      save: () => write(),
    });
    await slice.save("a");
    expect(failure()).toMatchObject({ reason: "quota", recoveredAt: null });
    write = () => Promise.resolve();
    await slice.save("b");
    expect(failure()?.reason).toBe("quota");
    expect(failure()?.recoveredAt).toBeNumber();
    expect(problem()).toBeNull();
    write = full;
    await slice.save("c");
    expect(failure()?.recoveredAt).toBeNull();
  });

  test("a failed read of another tab's change is no failed save", async () => {
    let read = () => Promise.resolve<string | null>(null);
    const slice = await connect({
      load: () => read(),
    });
    read = () => Promise.reject(new Error("read"));
    await slice.show();
    expect(failure()).toBeUndefined();
  });

  test("a slice that could not be read at the start is not saved", async () => {
    await connect({ load: () => Promise.reject(new Error("read")) });
    expect(failure()?.reason).toBe("unavailable");
  });
});
