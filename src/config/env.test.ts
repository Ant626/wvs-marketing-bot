import { describe, expect, it } from "vitest";
import { parseEnv } from "./env";

describe("parseEnv", () => {
  it("parses valid env vars with defaults applied", () => {
    const env = parseEnv({
      DATABASE_URL: "postgresql://localhost:5432/wvs_marketing_dev",
    });

    expect(env.NODE_ENV).toBe("development");
    expect(env.DATABASE_URL).toBe("postgresql://localhost:5432/wvs_marketing_dev");
    expect(env.ASSET_STORAGE_DIR).toBe("./data/assets");
  });

  it("throws when DATABASE_URL is missing", () => {
    expect(() => parseEnv({})).toThrow();
  });

  it("throws when DATABASE_URL is not a valid URL", () => {
    expect(() => parseEnv({ DATABASE_URL: "not-a-url" })).toThrow();
  });
});
