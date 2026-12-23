import type { NextApiHandler, NextApiRequest, NextApiResponse } from "next";
import { NewsletterError } from "@/lib/newsletter-people";

/** Shared by the newsletter routes: method check, and errors the page can show. */
export function newsletterRoute(
  method: "GET" | "POST",
  run: (req: NextApiRequest, res: NextApiResponse) => Promise<unknown>,
): NextApiHandler {
  return async (req, res) => {
    if (req.method !== method) {
      res.setHeader("Allow", method);
      return res.status(405).json({ message: "Method Not Allowed" });
    }
    res.setHeader("Cache-Control", "no-store");
    try {
      return res.status(200).json(await run(req, res));
    } catch (e) {
      if (e instanceof NewsletterError) return res.status(e.status).json({ message: e.message });
      console.error("[api/newsletter]", e instanceof Error ? `${e.name} ${(e as { code?: unknown }).code ?? ""}` : "error");
      return res.status(500).json({ message: "Ceva nu a mers pe server. Încearcă din nou." });
    }
  };
}
