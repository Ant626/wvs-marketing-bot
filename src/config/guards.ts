const PRODUCTION_SERVER_FLAG = "WVS_IS_PRODUCTION_SERVER";

export function assertMockPlatformsOutsideProduction(
  overrides: { nodeEnv?: string; isProductionServer?: string } = {}
): void {
  const nodeEnv = overrides.nodeEnv ?? process.env.NODE_ENV ?? "development";
  const isProductionServer =
    overrides.isProductionServer ?? process.env[PRODUCTION_SERVER_FLAG];

  if (nodeEnv === "production" && isProductionServer !== "true") {
    throw new Error(
      `NODE_ENV=production but ${PRODUCTION_SERVER_FLAG} is not set to "true". ` +
        "Real platform adapters and R2 storage must only bind on the designated " +
        "production server. Every other machine must stay on MockAdapter / LocalDiskStorage."
    );
  }
}
