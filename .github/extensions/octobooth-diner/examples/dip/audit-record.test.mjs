import test from "node:test";
import assert from "node:assert/strict";
import { auditRecord } from "./audit-record.mjs";

test("the audit record retains only the ticket and menu item", () => {
    assert.deepEqual(auditRecord({ ticket: "sample-1", item: "artichoke dip", note: "extra napkins" }),
        { ticket: "sample-1", item: "artichoke dip" });
});
