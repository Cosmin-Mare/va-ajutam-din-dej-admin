import { saveDraft } from "@/lib/newsletter";
import { newsletterRoute } from "@/lib/newsletter-api";

export default newsletterRoute("POST", async (req) => ({ issue: await saveDraft(req.body ?? {}) }));
