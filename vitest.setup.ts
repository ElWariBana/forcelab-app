// Component tests render into jsdom; unmount between tests so state never leaks.
// Logic tests run in the node environment, where there is nothing to clean up.
import { afterEach } from "vitest";

afterEach(async () => {
  if (typeof document === "undefined") return;
  const { cleanup } = await import("@testing-library/react");
  cleanup();
});
