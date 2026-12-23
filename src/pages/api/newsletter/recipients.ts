import { confirmRecipients } from "@/lib/newsletter";
import { newsletterRoute } from "@/lib/newsletter-api";

export default newsletterRoute("GET", (req) => confirmRecipients(req.query.id));
