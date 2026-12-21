import CreateDraft from "@/components/CreateDraft";

export default function CreatePost() {
  return (
    <CreateDraft
      title="Postare nouă"
      lead={
        <p>
          Creăm o postare goală și te ducem direct în editor. Titlul, textul și data se salvează
          automat cât scrii; coperta și galeria le adaugi din panoul din dreapta.
        </p>
      }
      endpoint="/api/post/create"
      body={{}}
      editBase="/post/edit/"
      back={{ href: "/#posts", label: "Noutăți" }}
      failMessage="Nu am putut crea postarea. Încearcă din nou."
    />
  );
}
