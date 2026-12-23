import { newsletterRoute } from "@/lib/newsletter-api";
import { renamePerson } from "@/lib/newsletter-people";

export default newsletterRoute("POST", async (req) => {
  await renamePerson(req.body?.id, req.body?.name);
  return { ok: true };
});
