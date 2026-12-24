import type { NextApiRequest, NextApiResponse } from "next";
import { adminDeleteForm230 } from "@/lib/firestore-form230";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "DELETE") {
    return res.status(405).json({ message: "Method Not Allowed" });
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
