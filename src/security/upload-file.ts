import { constants } from "node:fs";
import { open, realpath, stat } from "node:fs/promises";
import path from "node:path";

export type UploadKind = "video" | "caption" | "image";

export interface UploadPolicy {
  /** Absolute or process-relative directory under which uploads are allowed. */
  root: string;
  /** Optional global byte limit. Kind-specific limits take precedence. */
  maxBytes?: number;
  maxBytesByKind?: Partial<Record<UploadKind, number>>;
  /** Optional per-kind extension overrides. Values are compared case-insensitively. */
  allowedExtensions?: Partial<Record<UploadKind, readonly string[]>>;
}

export interface ValidatedUpload {
  /** Canonical path that was validated before opening. */
  filePath: string;
  size: number;
  stream: ReturnType<Awaited<ReturnType<typeof open>>["createReadStream"]>;
}

const DEFAULT_ALLOWED_EXTENSIONS: Record<UploadKind, readonly string[]> = {
  video: [
    ".3gp",
    ".avi",
    ".flv",
    ".m4v",
    ".mkv",
    ".mov",
    ".mp4",
    ".mpeg",
    ".mpg",
    ".webm",
  ],
  caption: [".srt", ".vtt"],
  image: [".gif", ".jpeg", ".jpg", ".png"],
};

const DEFAULT_MAX_BYTES: Record<UploadKind, number> = {
  // YouTube's resumable upload API supports large videos; the limit still
  // prevents an unbounded local read when a caller supplies a pathological file.
  video: 256 * 1024 * 1024 * 1024,
  caption: 10 * 1024 * 1024,
  image: 10 * 1024 * 1024,
};

export class UploadFileError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UploadFileError";
  }
}

function isPathInside(root: string, candidate: string): boolean {
  const relative = path.relative(root, candidate);
  return (
    relative !== "" &&
    relative !== ".." &&
    !relative.startsWith(`..${path.sep}`) &&
    !path.isAbsolute(relative)
  );
}

function normalizeExtensions(extensions: readonly string[]): Set<string> {
  return new Set(
    extensions.map((extension) => {
      const normalized = extension.toLowerCase();
      return normalized.startsWith(".") ? normalized : `.${normalized}`;
    }),
  );
}

/**
 * Resolve and open a local upload only after enforcing the configured root,
 * canonical containment, regular-file, extension, and size checks.
 */
export async function openUploadFile(
  requestedPath: string,
  policy: UploadPolicy | undefined,
  kind: UploadKind,
): Promise<ValidatedUpload> {
  if (!policy?.root) {
    throw new UploadFileError(
      "Local uploads are disabled because uploadPolicy.root is not configured.",
    );
  }

  if (!path.isAbsolute(requestedPath)) {
    throw new UploadFileError("Upload filePath must be an absolute path.");
  }

  let canonicalRoot: string;
  let canonicalCandidate: string;
  try {
    canonicalRoot = await realpath(path.resolve(policy.root));
    canonicalCandidate = await realpath(requestedPath);
  } catch {
    throw new UploadFileError("Upload filePath does not resolve to a local file.");
  }

  if (!isPathInside(canonicalRoot, canonicalCandidate)) {
    throw new UploadFileError("Upload filePath is outside the configured upload root.");
  }

  const extension = path.extname(canonicalCandidate).toLowerCase();
  const allowedExtensions = normalizeExtensions(
    policy.allowedExtensions?.[kind] ?? DEFAULT_ALLOWED_EXTENSIONS[kind],
  );
  if (!allowedExtensions.has(extension)) {
    throw new UploadFileError(
      `Upload file type is not allowed for ${kind} uploads.`,
    );
  }

  const maxBytes =
    policy.maxBytesByKind?.[kind] ?? policy.maxBytes ?? DEFAULT_MAX_BYTES[kind];

  let handle: Awaited<ReturnType<typeof open>> | undefined;
  try {
    const fileInfo = await stat(canonicalCandidate);
    if (!fileInfo.isFile()) {
      throw new UploadFileError("Upload filePath must reference a regular file.");
    }
    if (fileInfo.size > maxBytes) {
      throw new UploadFileError("Upload file exceeds the configured size limit.");
    }

    // Open the canonical path and re-check the descriptor so the stream is
    // created from the file that was validated, reducing replacement races.
    handle = await open(canonicalCandidate, constants.O_RDONLY);
    const openedInfo = await handle.stat();
    if (!openedInfo.isFile()) {
      throw new UploadFileError("Upload filePath must reference a regular file.");
    }
    if (openedInfo.size > maxBytes) {
      throw new UploadFileError("Upload file exceeds the configured size limit.");
    }

    return {
      filePath: canonicalCandidate,
      size: openedInfo.size,
      stream: handle.createReadStream(),
    };
  } catch (error) {
    if (handle) {
      await handle.close().catch(() => undefined);
    }
    if (error instanceof UploadFileError) {
      throw error;
    }
    throw new UploadFileError("Upload filePath could not be opened safely.");
  }
}
