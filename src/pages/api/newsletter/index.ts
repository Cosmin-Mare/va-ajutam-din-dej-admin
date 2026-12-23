import { listIssues } from "@/lib/newsletter";
import { newsletterRoute } from "@/lib/newsletter-api";
import { mailSettings } from "@/lib/newsletter-mail";
import { listLists, listPeople } from "@/lib/newsletter-people";

export default newsletterRoute("GET", async () => {
  const [people, lists, issues] = await Promise.all([listPeople(), listLists(), listIssues()]);
  const { configured, from, replyTo } = mailSettings();
  return { people, lists, issues, sender: { configured, from, replyTo } };
});
