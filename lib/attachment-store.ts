import { randomUUID } from "node:crypto";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";

/** Files live outside public/ and are only served through the permission-checked route. */
const root = () => path.join(process.cwd(), "storage", "attachments");

function locate(storageKey: string) {
  if (!/^[0-9a-f-]{36}$/.test(storageKey)) throw new Error("Invalid storage key.");
  return path.join(root(), storageKey);
}

export async function saveFile(bytes: Uint8Array) {
  const storageKey = randomUUID();
  await mkdir(root(), { recursive: true });
  await writeFile(locate(storageKey), bytes, { flag: "wx" });
  return storageKey;
}

export const loadFile = (storageKey: string) => readFile(locate(storageKey));
export const removeFile = (storageKey: string) => unlink(locate(storageKey)).catch(() => undefined);
