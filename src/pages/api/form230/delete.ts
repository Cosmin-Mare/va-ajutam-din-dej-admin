import type { NextApiRequest, NextApiResponse } from "next";
import { adminDeleteForm230, adminDeleteForm230Many } from "@/lib/firestore-form230";

/** One form with ?id=, or all the ticked ones with { ids } in the body. */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "DELETE") {
    return res.status(405).json({ message: "Method Not Allowed" });
  }
  const ids = (req.body as { ids?: unknown } | undefined)?.ids;
  if (ids !== undefined) {
    if (!Array.isArray(ids) || ids.length === 0 || !ids.every((x) => typeof x === "string" && x)) {
      return res.status(400).json({ message: "Selectează cel puțin un formular." });
    }
    try {
      await adminDeleteForm230Many(ids);
      return res.status(200).json({ ok: true });
    } catch (e) {
      console.error("[form230/delete]", e);
      return res.status(500).json({ message: "Ștergerea nu a reușit. Reîncarcă lista și încearcă din nou." });
    }
  }
  const id = typeof req.query.id === "string" ? req.query.id : "";
  if (!id) return res.status(400).json({ message: "Missing id" });
  try {
    const ok = await adminDeleteForm230(id);
    if (!ok) return res.status(404).json({ message: "Formularul nu mai există." });
    return res.status(200).json({ ok: true });
  } catch (e) {
    console.error("[form230/delete]", e);
    return res.status(500).json({ message: "Ștergerea nu a reușit. Formularul este încă aici; încearcă din nou." });
  }
}
