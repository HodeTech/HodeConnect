import { createServer } from "node:http";
// Private drill receiver. Retain only the last 100 alert names and states.
const history = [];
createServer(async (req, res) => {
  if (req.method === "GET" && req.url === "/events") {
    res
      .writeHead(200, { "Content-Type": "application/json" })
      .end(JSON.stringify(history));
    return;
  }
  if (req.method !== "POST" || req.url !== "/events") {
    res.writeHead(404).end();
    return;
  }
  try {
    let body = "";
    for await (const chunk of req) {
      body += chunk;
      if (body.length > 262144) throw Error();
    }
    for (const event of JSON.parse(body).alerts) {
      if (
        !/^HodeMail[A-Za-z]+$/.test(event.labels.alertname) ||
        !["firing", "resolved"].includes(event.status)
      )
        throw Error();
      history.push({
        collector: event.labels.job === "collector",
        name: event.labels.alertname,
        status: event.status,
        at: new Date().toISOString(),
      });
      if (history.length > 100) history.shift();
    }
    res.writeHead(200).end();
  } catch {
    res.writeHead(400).end();
  }
}).listen(8099, "0.0.0.0");
