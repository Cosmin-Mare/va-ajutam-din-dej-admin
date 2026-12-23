import { sendTest } from "@/lib/newsletter";
import { newsletterRoute } from "@/lib/newsletter-api";
import { createMailer, mailSettings } from "@/lib/newsletter-mail";
import { NewsletterError } from "@/lib/newsletter-people";

export const config = { maxDuration: 60 };

export default newsletterRoute("POST", async (req) => {
  if (!mailSettings().configured) throw new NewsletterError("Trimiterea nu este încă pornită.", 503);
  const mailer = createMailer();
  try {
    return { issue: await sendTest(req.body?.id, req.body?.email, mailer) };
  } finally {
    mailer.close();
  }
});
