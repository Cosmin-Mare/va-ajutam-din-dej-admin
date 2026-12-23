import { unsubscribeByAdmin } from "@/lib/newsletter-people";
import { newsletterRoute } from "@/lib/newsletter-api";

export default newsletterRoute("POST", async (req) => {
  await unsubscribeByAdmin(req.body?.email);
  return { ok: true };
});
