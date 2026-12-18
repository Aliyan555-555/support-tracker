import assert from "node:assert/strict";
import { test } from "node:test";
import { checkDocument, extractDocumentText, splitIntoParts, tidyText } from "../lib/document-text";

const bytes = (text: string) => new TextEncoder().encode(text);

test("accepts PDF, Word and text files only when the content matches", () => {
  assert.equal(checkDocument("a.pdf", bytes("%PDF-1.7 hello")).ok, true);
  assert.equal(checkDocument("a.docx", new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1])).ok, true);
  assert.equal(checkDocument("notes.txt", bytes("plain notes")).ok, true);
  assert.equal(checkDocument("fake.pdf", bytes("not a pdf")).ok, false);
  assert.equal(checkDocument("old.doc", bytes("x")).ok, false);
  assert.equal(checkDocument("run.exe", bytes("MZ")).ok, false);
  assert.equal(checkDocument("empty.txt", new Uint8Array()).ok, false);
});

test("splits long text into parts that keep all content", () => {
  const text = Array.from({ length: 80 }, (_, i) => `Sentence number ${i} explains one thing about the project.`).join(" ");
  const parts = splitIntoParts(text, 400);
  assert.ok(parts.length > 5);
  assert.ok(parts.every((part) => part.length <= 400));
  assert.equal(parts.join(" ").replace(/\s+/g, " "), text);
});

test("cleans control characters and extra blank lines", () => {
  assert.equal(tidyText("a\u0000b\r\n\r\n\r\n\r\nc"), "a b\n\nc");
});

test("reads text files", async () => {
  assert.equal(await extractDocumentText("txt", bytes("  Hello   world  ")), "Hello world");
});
