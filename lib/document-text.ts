import mammoth from "mammoth";
import { extractText, getDocumentProxy } from "unpdf";
import { cleanFileName } from "./attachment-rules";

export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;
/** Text kept per document. Longer files are cut and flagged as truncated. */
export const MAX_DOCUMENT_CHARS = 200_000;
export const PART_CHARS = 1400;
export const MAX_DOCUMENTS_PER_PROJECT = 25;
export const DOCUMENT_EXTENSIONS = ".pdf,.docx,.txt";

const zip = [0x50, 0x4b, 0x03, 0x04];
const TYPES = {
  pdf: { mime: "application/pdf", magic: [0x25, 0x50, 0x44, 0x46] },
  docx: { mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", magic: zip },
  txt: { mime: "text/plain", magic: null },
} as const;
type Extension = keyof typeof TYPES;

export function checkDocument(name: string, bytes: Uint8Array): { ok: true; fileName: string; extension: Extension; mimeType: string } | { ok: false; error: string } {
  const fileName = cleanFileName(name);
  const extension = (fileName.includes(".") ? fileName.split(".").pop()!.toLowerCase() : "") as Extension;
  const kind = TYPES[extension];
  if (!fileName || !kind) return { ok: false, error: "Upload a PDF (.pdf), Word (.docx) or text (.txt) file. Older .doc files must be saved as .docx first." };
  if (bytes.length === 0) return { ok: false, error: "The file is empty." };
  if (bytes.length > MAX_DOCUMENT_BYTES) return { ok: false, error: "Documents must be 10 MB or smaller." };
  const matches = kind.magic ? kind.magic.every((byte, index) => bytes[index] === byte) : !bytes.subarray(0, 8000).includes(0);
  if (!matches) return { ok: false, error: "The file content does not match its extension." };
  return { ok: true, fileName, extension, mimeType: kind.mime };
}

export function tidyText(raw: string) {
  return raw
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export async function extractDocumentText(extension: Extension, bytes: Uint8Array): Promise<string> {
  if (extension === "txt") return tidyText(new TextDecoder("utf-8").decode(bytes));
  if (extension === "docx") {
    const result = await mammoth.extractRawText({ buffer: Buffer.from(bytes) });
    return tidyText(result.value);
  }
  const pdf = await getDocumentProxy(new Uint8Array(bytes));
  const { text } = await extractText(pdf, { mergePages: true });
  return tidyText(text);
}

/** Splits text into parts of about `size` characters, breaking at paragraph or sentence ends where possible. */
export function splitIntoParts(text: string, size = PART_CHARS): string[] {
  const parts: string[] = [];
  let rest = text.trim();
  while (rest.length > size) {
    const window = rest.slice(0, size);
    const cut = Math.max(window.lastIndexOf("\n\n"), window.lastIndexOf("\n"), window.lastIndexOf(". ") + 1, window.lastIndexOf(" "));
    const at = cut > size * 0.5 ? cut : size;
    parts.push(rest.slice(0, at).trim());
    rest = rest.slice(at).trim();
  }
  if (rest) parts.push(rest);
  return parts.filter((part) => part.length >= 5);
}
