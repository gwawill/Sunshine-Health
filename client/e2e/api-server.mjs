// The API server for the browser tests (task T25): the real app and chat,
// but WITHOUT the every-minute timers, so real users never get test
// reminders or alerts. Started by run.mjs with its working folder in server/.
// Usage: node api-server.mjs <serverDir> <port>
import http from "node:http";
import path from "node:path";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

const [serverDir, port] = process.argv.slice(2);
createRequire(path.join(serverDir, "package.json"))("dotenv").config({ path: path.join(serverDir, ".env"), quiet: true });
const imp = (p) => import(pathToFileURL(path.join(serverDir, p)).href);

(await imp("lib/crypto.js")).loadKey();
const { default: app } = await imp("app.js");
const { initSocket } = await imp("socket/index.js");
const server = http.createServer(app);
initSocket(server);
server.listen(Number(port), () => console.log(`e2e API on ${port}`));
