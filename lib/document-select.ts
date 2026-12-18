export const documentSelect = {
  id: true, fileName: true, mimeType: true, size: true, charCount: true, truncated: true, clientVisible: true, createdAt: true,
  uploader: { select: { id: true, name: true } },
  _count: { select: { parts: true } },
} as const;
