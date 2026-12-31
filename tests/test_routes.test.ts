import assert from "node:assert/strict";
import test from "node:test";
import { countLevels } from "../src/app/routes.ts";

test("countLevels menghitung per tingkat dan mengabaikan temuan yang sudah dicek", () => {
  const finding = (level: "error" | "warning", dicek?: boolean) => ({ key: "k", ruleId: "r", row: null, col: null, level, message: "m", dicek });
  assert.deepEqual(countLevels([]), { error: 0, warning: 0 });
  assert.deepEqual(
    countLevels([finding("error"), finding("warning"), finding("warning", true), finding("error", false)]),
    { error: 2, warning: 1 },
  );
});
