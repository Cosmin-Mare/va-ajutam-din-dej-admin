import { newsletterRoute } from "@/lib/newsletter-api";
import { setListMember } from "@/lib/newsletter-people";

export default newsletterRoute("POST", async (req) => {
  await setListMember(req.body?.id, req.body?.personId, req.body?.on);
  return { ok: true };
});
