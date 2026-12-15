export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;

type Kind = { mime: string; magic?: number[][]; text?: boolean };
const zip = [[0x50, 0x4b, 0x03, 0x04]];
const TYPES: Record<string, Kind> = {
  png: { mime: "image/png", magic: [[0x89, 0x50, 0x4e, 0x47]] },
  jpg: { mime: "image/jpeg", magic: [[0xff, 0xd8, 0xff]] },
  jpeg: { mime: "image/jpeg", magic: [[0xff, 0xd8, 0xff]] },
  gif: { mime: "image/gif", magic: [[0x47, 0x49, 0x46, 0x38]] },
  webp: { mime: "image/webp", magic: [[0x52, 0x49, 0x46, 0x46]] },
  pdf: { mime: "application/pdf", magic: [[0x25, 0x50, 0x44, 0x46]] },
  zip: { mime: "application/zip", magic: zip },
  docx: { mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", magic: zip },
  xlsx: { mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", magic: zip },
  txt: { mime: "text/plain", text: true },
  log: { mime: "text/plain", text: true },
  csv: { mime: "text/csv", text: true },
  json: { mime: "application/json", text: true },
};

export const ACCEPTED_EXTENSIONS = Object.keys(TYPES).map((extension) => `.${extension}`).join(",");

export function cleanFileName(name: string) {
  const base = name.split(/[\\/]/).pop() ?? "";
  return base.replace(/[\u0000-\u001f\u007f"<>:|?*]/g, "_").replace(/^\.+/, "").trim().slice(-120);
}

/** Accepts a file only if its extension is allowed and its content matches that type. */
export function checkAttachment(name: string, bytes: Uint8Array): { ok: true; fileName: string; mimeType: string } | { ok: false; error: string } {
  const fileName = cleanFileName(name);
  const extension = fileName.includes(".") ? fileName.split(".").pop()!.toLowerCase() : "";
  const kind = TYPES[extension];
  if (!fileName || !kind) return { ok: false, error: `This file type is not allowed. Use ${ACCEPTED_EXTENSIONS.replaceAll(",", ", ")}.` };
  if (bytes.length === 0) return { ok: false, error: "The file is empty." };
  if (bytes.length > MAX_ATTACHMENT_BYTES) return { ok: false, error: "Files must be 10 MB or smaller." };
  const matches = kind.text
    ? !bytes.subarray(0, 8000).includes(0)
    : kind.magic!.some((signature) => signature.every((byte, index) => bytes[index] === byte));
  return matches ? { ok: true, fileName, mimeType: kind.mime } : { ok: false, error: "The file content does not match its extension." };
}
