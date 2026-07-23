export interface StorageAdapter {
  put(key: string, body: Buffer | NodeJS.ReadableStream, contentType: string): Promise<void>;
  getPublicUrl(key: string, ttlSeconds?: number): Promise<string>;
  delete(key: string): Promise<void>;
  exists(key: string): Promise<boolean>;
}
