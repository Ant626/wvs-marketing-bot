import { describe, expect, it } from "vitest";
import { assertMockPlatformsOutsideProduction } from "./guards";

describe("assertMockPlatformsOutsideProduction", () => {
  it("does not throw in development", () => {
    expect(() =>
      assertMockPlatformsOutsideProduction({ nodeEnv: "development" })
    ).not.toThrow();
  });

  it("does not throw in production when the production-server flag is set", () => {
    expect(() =>
      assertMockPlatformsOutsideProduction({ nodeEnv: "production", isProductionServer: "true" })
    ).not.toThrow();
  });

  it("throws in production when the production-server flag is missing", () => {
    expect(() =>
      assertMockPlatformsOutsideProduction({ nodeEnv: "production", isProductionServer: undefined })
    ).toThrow(/WVS_IS_PRODUCTION_SERVER/);
  });
});
