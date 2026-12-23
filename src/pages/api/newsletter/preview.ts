import { previewIssue } from "@/lib/newsletter";
import { newsletterRoute } from "@/lib/newsletter-api";

export default newsletterRoute("GET", async (req) => ({ html: await previewIssue(req.query.id) }));
