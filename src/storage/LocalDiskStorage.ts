import { createWriteStream } from "node:fs";
import { access, mkdir, unlink } from "node:fs/promises";
import { pipeline } from "node:stream/promises";
import { Readable } from "node:stream";
import path from "node:path";
import type { StorageAdapter } from "./StorageAdapter";

export class LocalDiskStorage implements StorageAdapter {
  constructor(
    private readonly rootDir: string,
    private readonly publicBaseUrl: string
  ) {}

  private resolve(key: string): string {
    return path.join(this.rootDir, key);
  }

  async put(
    key: string,
    body: Buffer | NodeJS.ReadableStream,
    _contentType: string
  ): Promise<void> {
    const filePath = this.resolve(key);
    await mkdir(path.dirname(filePath), { recursive: true });
    const source = Buffer.isBuffer(body) ? Readable.from(body) : body;
    await pipeline(source, createWriteStream(filePath));
  }

  async getPublicUrl(key: string, _ttlSeconds?: number): Promise<string> {
    return `${this.publicBaseUrl}/${key}`;
  }

  async delete(key: string): Promise<void> {
    try {
      await unlink(this.resolve(key));
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
    }
  }

  async exists(key: string): Promise<boolean> {
    try {
      await access(this.resolve(key));
      return true;
    } catch {
      return false;
    }
  }
}
