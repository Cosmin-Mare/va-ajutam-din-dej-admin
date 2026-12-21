import { useState, useEffect, useMemo, useCallback } from "react";
import { useRouter } from "next/router";
import Link from "next/link";
import EditorFrame, { type EditorSaveState } from "@/components/EditorFrame";
import AdminLayout from "@/components/AdminLayout";
import EntityImageEditor from "@/components/EntityImageEditor";
import form from "@/styles/form.module.css";
import pe from "@/styles/postEditor.module.css";
import { useAdminAutosave } from "@/hooks/useAdminAutosave";
import { jsonSerialize, type ProjectFormPayload } from "@/hooks/entityFormTypes";

interface Project {
  id: number;
  title: string;
  content: string;
  type: string;
  thumbnailUrl?: string;
  galleryUrls?: string[];
}

export default function EditProject() {
  const [project, setProject] = useState<Project | null>(null);
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [type, setType] = useState("");
  const [savedSnapshot, setSavedSnapshot] = useState<ProjectFormPayload | null>(null);
  const [loadError, setLoadError] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [manualBusy, setManualBusy] = useState(false);
  const router = useRouter();
  const { id } = router.query;
  const parsed = typeof id === "string" ? Number.parseInt(id, 10) : undefined;
  const numericId = parsed != null && !Number.isNaN(parsed) ? parsed : undefined;

  const values = useMemo<ProjectFormPayload>(
    () => ({ title, content, type }),
    [title, content, type]
  );

  const onSaveSuccess = useCallback((payload: ProjectFormPayload) => {
    setSavedSnapshot(payload);
    setProject((p) => (p ? { ...p, ...payload } : p));
  }, []);

  const buildProjectBody = useCallback(
    (entityId: number, v: ProjectFormPayload) => ({
      id: entityId,
      title: v.title,
      content: v.content,
      type: v.type,
    }),
    []
  );

  const { dirty, status, errorMessage, lastSavedAt, saveNow, retry } = useAdminAutosave({
    entityId: numericId,
    values,
    savedSnapshot,
    enabled: !isLoading && !loadError && project != null && savedSnapshot != null,
    serialize: jsonSerialize,
    endpoint: "/api/project/edit",
    buildRequestBody: buildProjectBody,
    onSaveSuccess,
    debounceMs: 1400,
  });

  useEffect(() => {
    if (id && typeof id === "string") {
      void fetchProject(id);
    }
  }, [id]);

  const fetchProject = async (projectId: string) => {
    setIsLoading(true);
    try {
      const response = await fetch(`/api/project/get?id=${projectId}`);
      if (response.ok) {
        const data = (await response.json()) as Project;
        setProject(data);
        setTitle(data.title);
        setContent(data.content);
        setType(data.type);
        setSavedSnapshot({
          title: data.title,
          content: data.content,
          type: data.type,
        });
        setLoadError("");
      } else {
        setLoadError("Proiectul nu a putut fi încărcat.");
      }
    } catch (error) {
      console.error("Error fetching project:", error);
      setLoadError("A apărut o eroare la încărcarea proiectului.");
    } finally {
      setIsLoading(false);
    }
  };

  const refetchProject = () => {
    if (id && typeof id === "string") {
      void fetchProject(id);
    }
  };

  const onManualSave = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setManualBusy(true);
    try {
      await saveNow();
    } finally {
      setManualBusy(false);
    }
  };

  if (isLoading) {
    return (
      <AdminLayout title="Proiect">
        <div className={form.loading} role="status">Se încarcă…</div>
      </AdminLayout>
    );
  }

  if (loadError) {
    return (
      <AdminLayout title="Proiect">
        <div className={form.errorPage} role="alert">
          <p>{loadError}</p>
          <Link href="/#projects">Înapoi la listă</Link>
        </div>
      </AdminLayout>
    );
  }

  if (!project || numericId == null) {
    return (
      <AdminLayout title="Proiect">
        <div className={form.errorPage} role="alert">
          <p>Proiect inexistent.</p>
          <Link href="/#projects">Înapoi la listă</Link>
        </div>
      </AdminLayout>
    );
  }

  const save: EditorSaveState = { dirty, status, errorMessage, lastSavedAt, retry, manualBusy };

  return (
    <AdminLayout title={title.trim() || "Proiect"}>
      <EditorFrame
        section={{ label: "Proiecte", href: "/#projects" }}
        kind="Proiect"
        id={numericId}
        title={title}
        untitled="Proiect fără titlu"
        formId="vad-project-form"
        save={save}
        newLinks={[{ href: "/project/create", label: "un proiect nou" }]}
        asideLabel="Imagini"
        aside={
          <EntityImageEditor
            entity="project"
            id={numericId}
            thumbnailUrl={project.thumbnailUrl}
            galleryUrls={project.galleryUrls}
            onUpdate={refetchProject}
          />
        }
      >
        <form id="vad-project-form" onSubmit={(e) => void onManualSave(e)}>
          <div className={form.form}>
            <div className={form.formGroup}>
              <label htmlFor="title">Titlu</label>
              <input
                type="text"
                id="title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Titlul proiectului"
                autoComplete="off"
              />
            </div>
            <div className={form.formGroup}>
              <label htmlFor="content">Descriere</label>
              <textarea
                id="content"
                className={pe.contentTextarea}
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder="Descrierea proiectului…"
              />
            </div>
            <div className={form.formGroup}>
              <label htmlFor="type">Tip</label>
              <input
                type="text"
                id="type"
                value={type}
                onChange={(e) => setType(e.target.value)}
                placeholder="p"
                style={{ maxWidth: "16rem" }}
              />
              <span className={pe.fieldHint}>
                Folosit la filtrare pe site (ex. social, educație). Lasă „p” dacă nu ai un cod dedicat.
              </span>
            </div>
          </div>
        </form>
      </EditorFrame>
    </AdminLayout>
  );
}
