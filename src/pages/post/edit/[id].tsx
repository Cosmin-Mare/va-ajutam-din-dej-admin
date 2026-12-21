import { useState, useEffect, useMemo, useCallback } from "react";
import { useRouter } from "next/router";
import Link from "next/link";
import EditorFrame, { type EditorSaveState } from "@/components/EditorFrame";
import AdminLayout from "@/components/AdminLayout";
import EntityImageEditor from "@/components/EntityImageEditor";
import form from "@/styles/form.module.css";
import pe from "@/styles/postEditor.module.css";
import { useAdminAutosave } from "@/hooks/useAdminAutosave";
import { jsonSerialize, type PostFormPayload } from "@/hooks/entityFormTypes";

interface Post {
  id: number;
  title: string;
  content: string;
  link: string;
  date: string;
  thumbnailUrl?: string;
  galleryUrls?: string[];
}

export default function EditPost() {
  const [post, setPost] = useState<Post | null>(null);
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [link, setLink] = useState("");
  const [date, setDate] = useState("");
  const [savedSnapshot, setSavedSnapshot] = useState<PostFormPayload | null>(null);
  const [loadError, setLoadError] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [manualBusy, setManualBusy] = useState(false);
  const router = useRouter();
  const { id } = router.query;
  const postId = typeof id === "string" ? Number.parseInt(id, 10) : undefined;
  const numericId = postId != null && !Number.isNaN(postId) ? postId : undefined;

  const values = useMemo<PostFormPayload>(
    () => ({ title, content, link, date }),
    [title, content, link, date]
  );

  const onSaveSuccess = useCallback((payload: PostFormPayload) => {
    setSavedSnapshot(payload);
    setPost((p) => (p ? { ...p, ...payload } : p));
  }, []);

  const buildPostBody = useCallback((id: number, v: PostFormPayload) => ({ id, ...v }), []);

  const { dirty, status, errorMessage, lastSavedAt, saveNow, retry } = useAdminAutosave({
    entityId: numericId,
    values,
    savedSnapshot,
    enabled: !isLoading && !loadError && post != null && savedSnapshot != null,
    serialize: jsonSerialize,
    endpoint: "/api/post/edit",
    buildRequestBody: buildPostBody,
    onSaveSuccess,
    debounceMs: 1400,
  });

  useEffect(() => {
    if (id && typeof id === "string") {
      void fetchPost(id);
    }
  }, [id]);

  const fetchPost = async (postIdStr: string) => {
    setIsLoading(true);
    try {
      const response = await fetch(`/api/post/get?id=${postIdStr}`);
      if (response.ok) {
        const data = (await response.json()) as Post;
        setPost(data);
        setTitle(data.title);
        setContent(data.content);
        setLink(data.link);
        const datePart = data.date.includes("T") ? data.date.split("T")[0] : data.date.slice(0, 10);
        setDate(datePart);
        setSavedSnapshot({
          title: data.title,
          content: data.content,
          link: data.link,
          date: datePart,
        });
        setLoadError("");
      } else {
        setLoadError("Postarea nu a putut fi încărcată.");
      }
    } catch (error) {
      console.error("Error fetching post:", error);
      setLoadError("A apărut o eroare la încărcarea postării.");
    } finally {
      setIsLoading(false);
    }
  };

  const refetchPost = () => {
    if (id && typeof id === "string") {
      void fetchPost(id);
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
      <AdminLayout title="Postare">
        <div className={form.loading} role="status">Se încarcă…</div>
      </AdminLayout>
    );
  }

  if (loadError) {
    return (
      <AdminLayout title="Postare">
        <div className={form.errorPage} role="alert">
          <p>{loadError}</p>
          <Link href="/#posts">Înapoi la listă</Link>
        </div>
      </AdminLayout>
    );
  }

  if (!post || numericId == null) {
    return (
      <AdminLayout title="Postare">
        <div className={form.errorPage} role="alert">
          <p>Postare inexistentă.</p>
          <Link href="/#posts">Înapoi la listă</Link>
        </div>
      </AdminLayout>
    );
  }

  const save: EditorSaveState = { dirty, status, errorMessage, lastSavedAt, retry, manualBusy };

  return (
    <AdminLayout title={title.trim() || "Postare"}>
      <EditorFrame
        section={{ label: "Noutăți", href: "/#posts" }}
        kind="Postare"
        id={numericId}
        title={title}
        untitled="Postare fără titlu"
        formId="vad-post-form"
        save={save}
        newLinks={[{ href: "/post/create", label: "o postare nouă" }]}
        asideLabel="Imagini"
        aside={
          <EntityImageEditor
            entity="post"
            id={numericId}
            thumbnailUrl={post.thumbnailUrl}
            galleryUrls={post.galleryUrls}
            onUpdate={refetchPost}
          />
        }
      >
        <form id="vad-post-form" onSubmit={(e) => void onManualSave(e)}>
          <div className={form.form}>
            <div className={form.formGroup}>
              <label htmlFor="title">Titlu</label>
              <input
                type="text"
                id="title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Titlul afișat pe site"
                autoComplete="off"
              />
            </div>
            <div className={form.formGroup}>
              <label htmlFor="content">Conținut</label>
              <textarea
                id="content"
                className={pe.contentTextarea}
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder="Textul noutății…"
              />
            </div>
            <div className={pe.fieldRow}>
              <div className={form.formGroup}>
                <label htmlFor="date">Data publicării</label>
                <input type="date" id="date" value={date} onChange={(e) => setDate(e.target.value)} required />
                <span className={pe.fieldHint}>Noutățile sunt ordonate după această dată.</span>
              </div>
              <div className={form.formGroup}>
                <label htmlFor="link">Link Facebook (opțional)</label>
                <input
                  type="url"
                  id="link"
                  value={link}
                  onChange={(e) => setLink(e.target.value)}
                  placeholder="https://www.facebook.com/…"
                />
              </div>
            </div>
          </div>
        </form>
      </EditorFrame>
    </AdminLayout>
  );
}
