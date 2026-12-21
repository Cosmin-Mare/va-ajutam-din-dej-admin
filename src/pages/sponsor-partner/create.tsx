import { useRouter } from "next/router";
import CreateDraft from "@/components/CreateDraft";

function roleFromQuery(q: string | string[] | undefined): "sponsor" | "partner" | undefined {
  const v = Array.isArray(q) ? q[0] : q;
  if (v === "partner" || v === "sponsor") return v;
  return undefined;
}

export default function CreateSponsorPartner() {
  const router = useRouter();
  const role = roleFromQuery(router.query.role) ?? "sponsor";
  const isPartner = role === "partner";

  return (
    <CreateDraft
      title={isPartner ? "Partener nou" : "Sponsor nou"}
      lead={
        <p>
          Creăm o înregistrare de <strong>{isPartner ? "partener" : "sponsor"}</strong> și te ducem
          în editor (tipul se poate schimba acolo). Numele, site-ul și poziția se salvează automat;
          logo-ul îl încarci din panoul din dreapta.
        </p>
      }
      endpoint="/api/sponsor-partner/create"
      body={{ role }}
      editBase="/sponsor-partner/edit/"
      back={isPartner ? { href: "/#partners", label: "Parteneri" } : { href: "/#sponsors", label: "Sponsori" }}
      activeNav={isPartner ? "partners" : "sponsors"}
      disabled={!router.isReady}
      failMessage="Nu am putut crea înregistrarea. Încearcă din nou."
    />
  );
}
