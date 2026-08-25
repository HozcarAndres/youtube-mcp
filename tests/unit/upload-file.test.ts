import { jest } from "@jest/globals";
import {
  link,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  openUploadFile,
  UploadFileError,
  type UploadPolicy,
} from "../../src/security/upload-file.js";

jest.setTimeout(10_000);

describe("openUploadFile", () => {
  let root: string;
  let outside: string;
  let policy: UploadPolicy;

  beforeEach(async () => {
    root = await mkdtemp(path.join(os.tmpdir(), "youtube-mcp-upload-root-"));
    outside = await mkdtemp(path.join(os.tmpdir(), "youtube-mcp-upload-outside-"));
    policy = { root, maxBytesByKind: { video: 1024, caption: 1024, image: 1024 } };
  });

  afterEach(async () => {
    await Promise.all([
      rm(root, { recursive: true, force: true }),
      rm(outside, { recursive: true, force: true }),
    ]);
  });

  it("opens a regular file within the configured root", async () => {
    const filePath = path.join(root, "clip.mp4");
    await writeFile(filePath, "video bytes");

    const upload = await openUploadFile(filePath, policy, "video");
    const bytes = await readFile(upload.filePath);

    expect(bytes.toString()).toBe("video bytes");
    expect(upload.size).toBe(bytes.length);
    upload.stream.destroy();
  });

  it("fails closed when no upload root is configured", async () => {
    await expect(
      openUploadFile(path.join(root, "clip.mp4"), undefined, "video"),
    ).rejects.toBeInstanceOf(UploadFileError);
  });

  it("rejects relative paths even when they resolve under the root", async () => {
    await expect(openUploadFile("clip.mp4", policy, "video")).rejects.toThrow(
      "absolute path",
    );
  });

  it("rejects a file outside the configured root", async () => {
    const filePath = path.join(outside, "clip.mp4");
    await writeFile(filePath, "outside");

    await expect(openUploadFile(filePath, policy, "video")).rejects.toThrow(
      "outside the configured upload root",
    );
  });

  it("rejects traversal through a sibling directory", async () => {
    const sibling = path.join(path.dirname(root), "sibling-clip.mp4");
    await writeFile(sibling, "outside");

    try {
      await expect(openUploadFile(sibling, policy, "video")).rejects.toThrow(
        "outside the configured upload root",
      );
    } finally {
      await rm(sibling, { force: true });
    }
  });

  const symlinkTest = process.platform === "win32" ? it.skip : it;
  symlinkTest("rejects a symlink escaping the configured root", async () => {
    const target = path.join(outside, "clip.mp4");
    const link = path.join(root, "linked.mp4");
    await writeFile(target, "outside");
    await symlink(target, link);

    await expect(openUploadFile(link, policy, "video")).rejects.toThrow(
      "outside the configured upload root",
    );
  });

  it("rejects hard-linked files that alias another pathname", async () => {
    const original = path.join(root, "original.mp4");
    const linked = path.join(root, "linked.mp4");
    await writeFile(original, "video bytes");
    await link(original, linked);

    await expect(openUploadFile(linked, policy, "video")).rejects.toThrow(
      "hard link",
    );
  });

  it("rejects directories and unsupported extensions", async () => {
    await mkdir(path.join(root, "folder.mp4"));
    await writeFile(path.join(root, "notes.txt"), "not a video");

    await expect(
      openUploadFile(path.join(root, "folder.mp4"), policy, "video"),
    ).rejects.toThrow("regular file");
    await expect(
      openUploadFile(path.join(root, "notes.txt"), policy, "video"),
    ).rejects.toThrow("type is not allowed");
  });

  it("rejects empty uploads", async () => {
    const filePath = path.join(root, "empty.mp4");
    await writeFile(filePath, "");

    await expect(openUploadFile(filePath, policy, "video")).rejects.toThrow(
      "must not be empty",
    );
  });

  it("rejects files over the configured kind-specific limit", async () => {
    const filePath = path.join(root, "captions.vtt");
    await writeFile(filePath, "12345");

    await expect(
      openUploadFile(
        filePath,
        { ...policy, maxBytesByKind: { caption: 4 } },
        "caption",
      ),
    ).rejects.toThrow("size limit");
  });
});
