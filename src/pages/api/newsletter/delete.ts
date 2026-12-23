import { deleteDraft } from "@/lib/newsletter";
import { newsletterRoute } from "@/lib/newsletter-api";

export default newsletterRoute("POST", async (req) => {
  await deleteDraft(req.body?.id);
  return { ok: true };
});
