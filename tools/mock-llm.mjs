// Tiny OpenAI-compatible streaming server for offline testing.
// It echoes which character is speaking so the call flow can be checked
// without an API key. Run: node tools/mock-llm.mjs  (port 8799)
import http from "node:http";

http
  .createServer(async (req, res) => {
    let body = "";
    for await (const c of req) body += c;
    const { messages } = JSON.parse(body || "{}");
    const who = /^You are ([^,]+),/.exec(messages?.[0]?.content ?? "")?.[1] ?? "Someone";
    const last = messages?.at(-1)?.content ?? "";
    let reply = `${who} here. You asked: ${last.slice(0, 60)}`;
    if (who.startsWith("Felix") && /phones? (were|was) dead/i.test(last)) reply = "All right, the phones were dead. I took it. [[CRACKED]]";
    res.writeHead(200, { "content-type": "text/event-stream" });
    for (const w of reply.split(/(?<= )/)) {
      res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: w } }] })}\n\n`);
      await new Promise((r) => setTimeout(r, 15));
    }
    res.end("data: [DONE]\n\n");
  })
  .listen(8799, () => console.log("mock llm on :8799"));
