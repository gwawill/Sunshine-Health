import "colors";
import http from "http";
import app from "./app.js";
import { checkEnv, SERVER_KEYS } from "./config/env.js";
import { loadKey } from "./lib/crypto.js";
import prisma from "./lib/db.js";

//******** CHECK .ENV *******/
// Stop at once if a required key is missing,
// or if the encryption key is the wrong size.
try {
  checkEnv(SERVER_KEYS);
  loadKey();
} catch (err) {
  console.error(err.message.bgRed.white);
  process.exit(1);
}

//******** HTTP SERVER *******/
// A plain HTTP server, so Socket.IO can share it in a later step.
const server = http.createServer(app);

//******** PORTS AND LISTEN *******/
const port = process.env.PORT || 8080;
server.listen(port, () => {
  console.log(
    `Node server running in ${process.env.DEV_MODE} mode on Port ${port}.`
      .bgBrightMagenta.white
  );
});

//******** DATABASE WARM-UP *******/
// Open the database link now, so the first request is not slow.
// If the database is down, the server still runs and /health says so.
prisma
  .$queryRaw`SELECT 1`
  .then(() => console.log("Database connected.".bgBrightGreen.black))
  .catch((err) =>
    console.error(`Database not reachable yet: ${err.message}`.bgRed.white)
  );
