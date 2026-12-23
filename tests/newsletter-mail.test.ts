/** Real nodemailer errors, from a small local mail server that fails on purpose. */
import assert from "node:assert/strict";
import net from "node:net";
import { test } from "node:test";
import { classifyFailure, createMailer, failureLabel } from "@/lib/newsletter-mail";

type Mode = "ok" | "auth" | "limit" | "recipient" | "later" | "cut" | "cutBeforeData";

function server(mode: Mode): Promise<net.Server> {
  const s = net.createServer((c) => {
    let buffer = "";
    let data = false;
    c.on("error", () => {});
    c.write("220 local\r\n");
    c.on("data", (chunk) => {
      buffer += chunk;
      for (;;) {
        const end = data ? "\r\n.\r\n" : "\r\n";
        const i = buffer.indexOf(end);
        if (i < 0) return;
        const line = buffer.slice(0, i);
        buffer = buffer.slice(i + end.length);
        if (data) {
          data = false;
          if (mode === "cut") return void c.destroy();
          c.write(mode === "limit" ? "550 5.4.5 Daily user sending limit exceeded\r\n" : "250 ok\r\n");
        } else if (/^EHLO/i.test(line)) c.write("250-local\r\n250 AUTH PLAIN\r\n");
        else if (/^AUTH/i.test(line)) c.write(mode === "auth" ? "535 5.7.8 not accepted\r\n" : "235 ok\r\n");
        else if (/^RCPT/i.test(line) && mode === "recipient") c.write("550 5.1.1 no such user\r\n");
        else if (/^RCPT/i.test(line) && mode === "later") c.write("450 4.2.0 try later\r\n");
        else if (/^RCPT/i.test(line) && mode === "cutBeforeData") return void c.destroy();
        else if (/^DATA/i.test(line)) {
          data = true;
          c.write("354 go\r\n");
        } else if (/^QUIT/i.test(line)) c.end("221 bye\r\n");
        else c.write("250 ok\r\n");
      }
    });
  });
  return new Promise((resolve) => s.listen(0, "127.0.0.1", () => resolve(s)));
}

async function attempt(port: number): Promise<unknown> {
  Object.assign(process.env, {
    NEWSLETTER_SMTP_USER: "test@example.com",
    NEWSLETTER_SMTP_PASSWORD: "local",
    NEWSLETTER_SMTP_HOST: "127.0.0.1",
    NEWSLETTER_SMTP_PORT: String(port),
  });
  const mailer = createMailer();
  try {
    await mailer.send({ to: "a@example.com", subject: "s", html: "h", text: "t", unsubscribe: "https://example.com/u" });
    return null;
  } catch (e) {
    return e;
  } finally {
    mailer.close();
  }
}

const cases: [Mode, string | null][] = [
  ["ok", null],
  ["auth", "stop"],
  ["limit", "stop"],
  ["recipient", "failed"],
  ["later", "retry"],
  ["cut", "unknown"],
  ["cutBeforeData", "unknown"],
];
for (const [mode, expected] of cases) {
  test(`mail server: ${mode}`, async (t) => {
    const s = await server(mode);
    const e = await attempt((s.address() as net.AddressInfo).port);
    s.close();
    t.diagnostic(`${failureLabel(e)} ${(e as { command?: string } | null)?.command ?? ""}`);
    assert.equal(e ? classifyFailure(e) : null, expected);
  });
}

test("mail server: not reachable", async () => {
  assert.equal(classifyFailure(await attempt(1)), "stop");
});
