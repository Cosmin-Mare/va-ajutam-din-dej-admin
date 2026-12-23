import nodemailer from "nodemailer";

export type Mail = { to: string; subject: string; html: string; text: string; unsubscribe: string };
export type Mailer = { send(mail: Mail): Promise<void>; close(): void };

/**
 * What to do with a recipient after a failed send:
 * - `stop`: the email did not leave and the next ones won't either (login, daily limit, no connection)
 * - `retry`: refused for now
 * - `failed`: refused for good
 * - `unknown`: the connection broke and the email may have arrived, so it must not be sent again
 *
 * nodemailer reports a connection lost after the email was handed over as ECONNECTION/CONN, the
 * same as one that never opened. Only errors that prove nothing was sent count as `stop`.
 */
export type SendFailure = "stop" | "retry" | "failed" | "unknown";

export function classifyFailure(e: unknown): SendFailure {
  const err = (e ?? {}) as { code?: string; syscall?: string; timeoutType?: string; responseCode?: number; response?: string };
  if (err.code === "EAUTH" || err.code === "EDNS" || err.code === "ETLS") return "stop";
  // 5.4.5 and 4.2.1 are Gmail's sending limits.
  if (/\b5\.4\.5\b|\b4\.2\.1\b|sending limit|sending quota/i.test(err.response ?? "")) return "stop";
  if (typeof err.responseCode === "number") {
    if (err.responseCode === 421) return "stop";
    return err.responseCode >= 500 ? "failed" : "retry";
  }
  if (err.syscall === "connect" || err.timeoutType === "CONNECT_TIMEOUT" || err.timeoutType === "GREETING_TIMEOUT") return "stop";
  return "unknown";
}

/** Type and code only: SMTP messages quote the recipient. */
export function failureLabel(e: unknown): string {
  const err = (e ?? {}) as { code?: string; responseCode?: number };
  return [err.code ?? "ERROR", err.responseCode].filter(Boolean).join(" ");
}

export function mailSettings() {
  const user = process.env.NEWSLETTER_SMTP_USER?.trim() ?? "";
  const pass = process.env.NEWSLETTER_SMTP_PASSWORD?.replace(/\s+/g, "") ?? "";
  return {
    /** Sending stays off until the mailbox and its app password are set. */
    configured: Boolean(user && pass),
    user,
    pass,
    from: process.env.NEWSLETTER_FROM?.trim() || user || "newsletter@vaajutamdindej.ro",
    replyTo: process.env.NEWSLETTER_REPLY_TO?.trim() || "contact@vaajutamdindej.ro",
    host: process.env.NEWSLETTER_SMTP_HOST?.trim() || "smtp.gmail.com",
    port: Number(process.env.NEWSLETTER_SMTP_PORT) || 465,
  };
}

export function createMailer(): Mailer {
  const s = mailSettings();
  if (!s.configured) throw new Error("Trimiterea nu este configurată.");
  const transport = nodemailer.createTransport({
    host: s.host,
    port: s.port,
    secure: s.port === 465,
    requireTLS: s.port !== 465 && !["127.0.0.1", "localhost"].includes(s.host),
    auth: { user: s.user, pass: s.pass },
    pool: true,
    maxConnections: 1,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
  });
  return {
    async send(mail) {
      await transport.sendMail({
        from: { name: "Vă Ajutăm din Dej", address: s.from },
        to: mail.to,
        replyTo: s.replyTo,
        subject: mail.subject,
        html: mail.html,
        text: mail.text,
        headers: {
          "List-Unsubscribe": `<${mail.unsubscribe}>`,
          "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
        },
        disableFileAccess: true,
        disableUrlAccess: true,
      });
    },
    close: () => transport.close(),
  };
}
