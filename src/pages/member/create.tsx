import CreateDraft from "@/components/CreateDraft";

export default function CreateMember() {
  return (
    <CreateDraft
      title="Membru nou"
      lead={
        <p>
          Creăm o fișă goală și te ducem direct în editor. Numele, rolul și linkul se salvează
          automat cât scrii; fotografia o încarci din panoul din dreapta.
        </p>
      }
      endpoint="/api/member/create"
      body={{}}
      editBase="/member/edit/"
      back={{ href: "/#members", label: "Membri" }}
      failMessage="Nu am putut crea membrul. Încearcă din nou."
    />
  );
}
