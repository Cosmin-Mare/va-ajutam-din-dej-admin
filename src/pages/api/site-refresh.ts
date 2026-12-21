import type { NextApiRequest, NextApiResponse } from "next";
import { isRefreshKind, refreshSite } from "@/lib/site-refresh";

export const config = {
  maxDuration: 30,
};

/** Called by the editor a few seconds after the last save, see `lib/site-refresh-client.ts`. */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ message: "Method Not Allowed" });
  }
  const kind = req.body?.kind;
  const id = Number(req.body?.id);
  if (!isRefreshKind(kind)) {
    return res.status(400).json({ message: "Tip invalid" });
  }
  const ok = await refreshSite(kind, Number.isInteger(id) && id > 0 ? id : undefined);
  return res.status(ok ? 200 : 502).json({ ok });
}
