import { start } from "../../src/runtime.js";
import { server } from "./http.js";
await start((apps, ...rest) => {
  if (
    apps.some((a) => a.route.type !== "sink" || a.environment === "production")
  )
    throw new Error("Synthetic fixtures only");
  return server(apps, ...rest);
});
