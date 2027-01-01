// Stands in for the auth service: knows one made-up person, and no password is wrong.
import { createServer } from "node:http";

const person = { id: "0a0a0a0a-0000-4000-8000-000000000001", email: "asha@example.com", email_verified: true, name: "Asha Rao" };
createServer((ask, answer) => {
  answer.setHeader("access-control-allow-origin", process.env.SITE);
  answer.setHeader("access-control-allow-headers", "content-type");
  answer.setHeader("content-type", "application/json");
  if (ask.method === "OPTIONS") answer.end();
  else if (ask.url === "/login") answer.end('{"access_token":"made-up"}');
  else if (ask.url === "/me") answer.end(JSON.stringify({ user: person, project_id: "standpoint" }));
  else answer.writeHead(404).end("{}");
}).listen(Number(process.env.PORT), "127.0.0.1");
