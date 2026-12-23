/** Turns an issue into the email people receive. No I/O, so the preview and the send match. */

export type NewsletterPost = { id: number; title: string; excerpt: string; url: string; imageUrl: string | null };
export type IssueContent = { subject: string; body: string; posts: NewsletterPost[] };

export const SITE_URL = (process.env.PUBLIC_SITE_URL || "https://vaajutamdindej.ro").replace(/\/+$/, "");

const ORG = "Asociația Vă Ajutăm din Dej";
const ORG_ADDRESS = "Strada Unirii 13, Bl. D1, Ap. 11, Dej, 405200, Cluj";

function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** Escapes the text, then makes http(s) links clickable. */
function richText(s: string): string {
  return s
    .split(/(https?:\/\/[^\s<>"]+)/g)
    .map((part, i) => {
      if (i % 2 === 0) return esc(part);
      const url = part.replace(/[.,;:!?)\]”"]+$/, "");
      return `<a href="${esc(url)}" style="color:#a01a50">${esc(url)}</a>${esc(part.slice(url.length))}`;
    })
    .join("")
    .replace(/\n/g, "<br>");
}

const FONT = "font-family:Arial,Helvetica,sans-serif";

export function unsubscribeUrl(id: string, token: string): string {
  return `${SITE_URL}/api/newsletter/unsubscribe?id=${id}&t=${token}`;
}

export function renderIssue(issue: IssueContent, unsubscribe: string): { html: string; text: string } {
  const paragraphs = issue.body.replace(/\r\n/g, "\n").split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);

  const posts = issue.posts
    .map(
      (p) => `
<tr><td style="padding:0 0 24px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#fcf3f7;border-radius:12px"><tr><td style="padding:20px;${FONT}">
${p.imageUrl ? `<a href="${esc(p.url)}"><img src="${esc(p.imageUrl)}" width="520" alt="" style="display:block;width:100%;max-width:520px;height:auto;border-radius:8px;margin:0 0 16px"></a>` : ""}
<p style="margin:0 0 8px;font-size:19px;line-height:1.3;font-weight:bold"><a href="${esc(p.url)}" style="color:#2b0a1f;text-decoration:none">${esc(p.title)}</a></p>
${p.excerpt ? `<p style="margin:0 0 12px;font-size:16px;line-height:1.5;color:#54404c">${esc(p.excerpt)}</p>` : ""}
<p style="margin:0;font-size:16px"><a href="${esc(p.url)}" style="color:#a01a50;font-weight:bold">Citește pe site</a></p>
</td></tr></table>
</td></tr>`,
    )
    .join("");

  const html = `<!DOCTYPE html>
<html lang="ro">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(issue.subject)}</title></head>
<body style="margin:0;padding:0;background:#f5f0f3">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f5f0f3"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:16px">
<tr><td style="padding:28px 32px 0;${FONT};font-size:18px;font-weight:bold"><a href="${SITE_URL}" style="color:#b8235f;text-decoration:none">Vă Ajutăm din Dej</a></td></tr>
<tr><td style="padding:20px 32px 8px;${FONT};font-size:17px;line-height:1.6;color:#2b0a1f">
<h1 style="margin:0 0 18px;font-size:26px;line-height:1.25">${esc(issue.subject)}</h1>
${paragraphs.map((p) => `<p style="margin:0 0 18px">${richText(p)}</p>`).join("\n")}
</td></tr>
${posts ? `<tr><td style="padding:8px 32px 0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${posts}</table></td></tr>` : ""}
<tr><td style="padding:20px 32px 28px;border-top:1px solid #eadfe5;${FONT};font-size:13px;line-height:1.6;color:#6c5a65">
Primești acest e-mail pentru că ai fost de acord să primești noutăți de la <a href="${SITE_URL}" style="color:#6c5a65">Vă Ajutăm din Dej</a>.
<a href="${esc(unsubscribe)}" style="color:#6c5a65">Dezabonează-te</a><br>
${ORG}, ${ORG_ADDRESS}
</td></tr>
</table>
</td></tr></table>
</body>
</html>`;

  const text = [
    issue.subject,
    ...paragraphs,
    ...issue.posts.map((p) => [p.title, p.excerpt, p.url].filter(Boolean).join("\n")),
    `--\nPrimești acest e-mail pentru că ai fost de acord să primești noutăți de la Vă Ajutăm din Dej.\nDezabonare: ${unsubscribe}\n${ORG}, ${ORG_ADDRESS}`,
  ].join("\n\n");

  return { html, text };
}
