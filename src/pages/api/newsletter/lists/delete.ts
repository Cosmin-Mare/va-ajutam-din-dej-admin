import { newsletterRoute } from "@/lib/newsletter-api";
import { deleteList } from "@/lib/newsletter-people";

export default newsletterRoute("POST", async (req) => {
  await deleteList(req.body?.id);
  return { ok: true };
});
