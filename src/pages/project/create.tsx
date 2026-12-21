import CreateDraft from "@/components/CreateDraft";

export default function CreateProject() {
  return (
    <CreateDraft
      title="Proiect nou"
      lead={
        <p>
          Creăm un proiect gol și te ducem direct în editor. Titlul, descrierea și tipul se salvează
          automat cât scrii; coperta și galeria le adaugi din panoul din dreapta.
        </p>
      }
      endpoint="/api/project/create"
      body={{}}
      editBase="/project/edit/"
      back={{ href: "/#projects", label: "Proiecte" }}
      failMessage="Nu am putut crea proiectul. Încearcă din nou."
    />
  );
}
