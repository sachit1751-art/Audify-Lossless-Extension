import { createServer } from "node:http";
import { handleRequest } from "./app.js";

const port = Number(process.env.PORT || 8787);

createServer(async (incoming, outgoing) => {
  try {
    const origin = `http://${incoming.headers.host || `127.0.0.1:${port}`}`;
    const request = new Request(new URL(incoming.url || "/", origin), {
      method: incoming.method,
      headers: incoming.headers,
    });
    const response = await handleRequest(request, process.env);
    outgoing.writeHead(response.status, Object.fromEntries(response.headers));
    outgoing.end(Buffer.from(await response.arrayBuffer()));
  } catch {
    outgoing.writeHead(500, { "content-type": "application/json" });
    outgoing.end(JSON.stringify({ error: "Internal server error" }));
  }
}).listen(port, "0.0.0.0", () => {
  process.stdout.write(`Audify Lossless Extension listening on :${port}\n`);
});
