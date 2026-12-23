import { newsletterRoute } from "@/lib/newsletter-api";
import { saveList } from "@/lib/newsletter-people";

export default newsletterRoute("POST", async (req) => saveList(req.body ?? {}));
