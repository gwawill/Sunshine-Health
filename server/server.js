import "colors";
import http from "http";
import app from "./app.js";
import { checkEnv, SERVER_KEYS } from "./config/env.js";

//******** CHECK .ENV *******/
// Stop at once if a required key is missing.
try {
  checkEnv(SERVER_KEYS);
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
