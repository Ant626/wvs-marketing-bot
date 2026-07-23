import { describe, expect, it, beforeEach, afterEach } from "vitest";
import { mkdtemp, rm, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { LocalDiskStorage } from "./LocalDiskStorage";

describe("LocalDiskStorage", () => {
  let root: string;
  let storage: LocalDiskStorage;

  beforeEach(async () => {
    root = await mkdtemp(path.join(tmpdir(), "wvs-storage-"));
    storage = new LocalDiskStorage(root, "http://localhost:3000/assets");
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it("writes a buffer and reads it back from disk", async () => {
    await storage.put("videos/a.mp4", Buffer.from("hello"), "video/mp4");
    const contents = await readFile(path.join(root, "videos/a.mp4"), "utf8");
    expect(contents).toBe("hello");
  });

  it("writes a stream and reads it back from disk", async () => {
    const stream = Readable.from(Buffer.from("stream-content"));
    await storage.put("videos/stream.mp4", stream, "video/mp4");
    const contents = await readFile(path.join(root, "videos/stream.mp4"), "utf8");
    expect(contents).toBe("stream-content");
  });

  it("reports exists() correctly before and after put()", async () => {
    expect(await storage.exists("videos/b.mp4")).toBe(false);
    await storage.put("videos/b.mp4", Buffer.from("x"), "video/mp4");
    expect(await storage.exists("videos/b.mp4")).toBe(true);
  });

  it("builds a public URL from the configured base", async () => {
    const url = await storage.getPublicUrl("videos/c.mp4");
    expect(url).toBe("http://localhost:3000/assets/videos/c.mp4");
  });

  it("delete() removes the file and is idempotent", async () => {
    await storage.put("videos/d.mp4", Buffer.from("x"), "video/mp4");
    await storage.delete("videos/d.mp4");
    expect(await storage.exists("videos/d.mp4")).toBe(false);
    await expect(storage.delete("videos/d.mp4")).resolves.not.toThrow();
  });
});
