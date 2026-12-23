import { campaignResult } from "@/lib/newsletter";
import { newsletterRoute } from "@/lib/newsletter-api";

export default newsletterRoute("GET", async (req) => ({ rows: await campaignResult(req.query.id) }));
