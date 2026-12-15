import assert from "node:assert/strict";
import test from "node:test";
import { MAX_ATTACHMENT_BYTES, checkAttachment, cleanFileName } from "../lib/attachment-rules";
import { clearHits, recordHit, retryAfter } from "../lib/limits";

test("rate limit blocks after the limit and recovers after the window", () => {
  clearHits("t");
  recordHit("t", 1000, 0);
  recordHit("t", 1000, 100);
  assert.equal(retryAfter("t", 3, 1000, 200), 0);
  assert.ok(retryAfter("t", 2, 1000, 200) > 0);
  assert.equal(retryAfter("t", 2, 1000, 1500), 0);
});

test("file names cannot carry a path", () => {
  assert.equal(cleanFileName("..\\..\\.env"), "env");
  assert.equal(cleanFileName("a/b/report.pdf"), "report.pdf");
});

test("attachments must have an allowed type with matching content", () => {
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0]);
  assert.equal(checkAttachment("shot.png", png).ok, true);
  assert.equal(checkAttachment("shot.pdf", png).ok, false);
  assert.equal(checkAttachment("page.html", new TextEncoder().encode("<script>")).ok, false);
  assert.equal(checkAttachment("notes.txt", new Uint8Array([65, 0])).ok, false);
  assert.equal(checkAttachment("empty.txt", new Uint8Array()).ok, false);
  assert.equal(checkAttachment("big.txt", new Uint8Array(MAX_ATTACHMENT_BYTES + 1).fill(65)).ok, false);
});
