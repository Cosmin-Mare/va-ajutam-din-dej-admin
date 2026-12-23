import { newsletterRoute } from "@/lib/newsletter-api";
import { addPerson } from "@/lib/newsletter-people";

export default newsletterRoute("POST", async (req) => {
  await addPerson(req.body ?? {});
  return { ok: true };
});
