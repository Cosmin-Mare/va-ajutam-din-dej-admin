import { listIssues, listSubscribers } from "@/lib/newsletter";
import { newsletterRoute } from "@/lib/newsletter-api";
import { mailSettings } from "@/lib/newsletter-mail";

export default newsletterRoute("GET", async () => {
  const [subscribers, issues] = await Promise.all([listSubscribers(), listIssues()]);
  const { configured, from, replyTo } = mailSettings();
  return { subscribers, issues, sender: { configured, from, replyTo } };
});
