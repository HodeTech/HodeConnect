import { start } from "./runtime.js";
import { server } from "./api/http.js";
await start(server);
