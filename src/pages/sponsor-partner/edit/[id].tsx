import { useState, useEffect, useMemo, useCallback } from "react";
import { useRouter } from "next/router";
import Link from "next/link";
import EditorFrame, { type EditorSaveState } from "@/components/EditorFrame";
import AdminLayout from "@/components/AdminLayout";
import EntityImageEditor from "@/components/EntityImageEditor";
import form from "@/styles/form.module.css";
import pe from "@/styles/postEditor.module.css";
import { useAdminAutosave } from "@/hooks/useAdminAutosave";
import { jsonSerialize, type SponsorPartnerFormPayload } from "@/hooks/entityFormTypes";

interface Row {
  id: number;
  name: string;
  websiteUrl: string;
  role: "sponsor" | "partner";
  sortKey: number;
  logoUrl?: string;
}

export default function EditSponsorPartner() {
  const [row, setRow] = useState<Row | null>(null);
  const [name, setName] = useState("");
  const [websiteUrl, setWebsiteUrl] = useState("");
  const [role, setRole] = useState<"sponsor" | "partner">("sponsor");
  const [sortKey, setSortKey] = useState(0);
  const [savedSnapshot, setSavedSnapshot] = useState<SponsorPartnerFormPayload | null>(null);
  const [loadError, setLoadError] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [manualBusy, setManualBusy] = useState(false);
  const router = useRouter();
  const { id } = router.query;
  const parsed = typeof id === "string" ? Number.parseInt(id, 10) : undefined;
  const numericId = parsed != null && !Number.isNaN(parsed) ? parsed : undefined;

  const values = useMemo<SponsorPartnerFormPayload>(() => {
    const sk = Number.isNaN(sortKey) ? 0 : sortKey;
    return { name, websiteUrl, role, sortKey: sk };
  }, [name, websiteUrl, role, sortKey]);

  const onSaveSuccess = useCallback((payload: SponsorPartnerFormPayload) => {
    setSavedSnapshot(payload);
    setRow((r) =>
      r
        ? {
            ...r,
            name: payload.name,
            websiteUrl: payload.websiteUrl,
            role: payload.role,
            sortKey: payload.sortKey,
          }
        : r
    );
    setRole(payload.role);
    setSortKey(payload.sortKey);
  }, []);

  const buildBody = useCallback((entityId: number, v: SponsorPartnerFormPayload) => {
    return {
      id: entityId,
      name: v.name,
      websiteUrl: v.websiteUrl,
      role: v.role,
      sortKey: v.sortKey,
    };
  }, []);

  const { dirty, status: saveStatus, errorMessage, lastSavedAt, saveNow, retry } = useAdminAutosave({
    entityId: numericId,
    values,
    savedSnapshot,
    enabled: !isLoading && !loadError && row != null && savedSnapshot != null,
    serialize: jsonSerialize,
    endpoint: "/api/sponsor-partner/edit",
    buildRequestBody: buildBody,
    onSaveSuccess,
    debounceMs: 1400,
  });

  useEffect(() => {
    if (id && typeof id === "string") {
      void fetchRow(id);
    }
  }, [id]);

  const fetchRow = async (qid: string) => {
    setIsLoading(true);
    try {
      const response = await fetch(`/api/sponsor-partner/get?id=${qid}`);
      if (response.ok) {
        const data = (await response.json()) as Row;
        setRow(data);
        setName(data.name);
        setWebsiteUrl(data.websiteUrl);
        setRole(data.role);
        setSortKey(data.sortKey);
        setSavedSnapshot({
          name: data.name,
          websiteUrl: data.websiteUrl,
          role: data.role,
          sortKey: data.sortKey,
        });
        setLoadError("");
      } else {
        setLoadError("Înregistrarea nu a putut fi încărcată.");
      }
    } catch (error) {
      console.error("Error fetching sponsor/partener:", error);
      setLoadError("A apărut o eroare la încărcare.");
    } finally {
      setIsLoading(false);
    }
  };

  const refetchRow = () => {
    if (id && typeof id === "string") {
      void fetchRow(id);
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
      <AdminLayout title="Sponsor / partener">
        <div className={form.loading} role="status">Se încarcă…</div>
      </AdminLayout>
    );
  }

  if (loadError) {
    return (
      <AdminLayout title="Sponsor / partener">
        <div className={form.errorPage} role="alert">
          <p>{loadError}</p>
          <Link href="/#sponsors">Înapoi la listă</Link>
        </div>
      </AdminLayout>
    );
  }

  if (!row || numericId == null) {
    return (
      <AdminLayout title="Sponsor / partener">
        <div className={form.errorPage} role="alert">
          <p>Înregistrare inexistentă.</p>
          <Link href="/#sponsors">Înapoi la listă</Link>
        </div>
      </AdminLayout>
    );
  }

  const save: EditorSaveState = {
    dirty,
    status: saveStatus,
    errorMessage,
    lastSavedAt,
    retry,
    manualBusy,
  };
  const isPartner = role === "partner";

  return (
    <AdminLayout title={name.trim() || (isPartner ? "Partener" : "Sponsor")} activeNav={isPartner ? "partners" : "sponsors"}>
      <EditorFrame
        section={
          isPartner
            ? { label: "Parteneri", href: "/#partners" }
            : { label: "Sponsori", href: "/#sponsors" }
        }
        kind={isPartner ? "Partener" : "Sponsor"}
        id={numericId}
        title={name}
        untitled="Fără nume"
        formId="vad-sponsor-form"
        save={save}
        newLinks={[
          { href: "/sponsor-partner/create?role=sponsor", label: "un sponsor nou" },
          { href: "/sponsor-partner/create?role=partner", label: "un partener nou" },
        ]}
        asideLabel="Logo"
        aside={
          <EntityImageEditor
            entity="sponsor_partner"
            id={numericId}
            logoUrl={row.logoUrl}
            onUpdate={refetchRow}
          />
        }
      >
        <form id="vad-sponsor-form" onSubmit={(e) => void onManualSave(e)}>
          <div className={form.form}>
            <div className={form.formGroup}>
              <label htmlFor="name">Nume afișat pe site</label>
              <input
                type="text"
                id="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="ex. denumirea firmei sau a asociației"
                autoComplete="off"
              />
            </div>
            <div className={form.formGroup}>
              <label htmlFor="role">Apare în lista</label>
              <select
                id="role"
                value={role}
                onChange={(e) => setRole(e.target.value as "sponsor" | "partner")}
              >
                <option value="sponsor">Sponsori (grila de sus pe /parteneri)</option>
                <option value="partner">Parteneri (grila de jos pe /parteneri)</option>
              </select>
            </div>
            <div className={pe.fieldRow}>
              <div className={form.formGroup}>
                <label htmlFor="websiteUrl">Site web (opțional)</label>
                <input
                  type="url"
                  id="websiteUrl"
                  value={websiteUrl}
                  onChange={(e) => setWebsiteUrl(e.target.value)}
                  placeholder="https://…"
                />
                <span className={pe.fieldHint}>Dacă lipsește, https:// se adaugă la salvare.</span>
              </div>
              <div className={form.formGroup}>
                <label htmlFor="sortKey">Poziție în listă</label>
                <input
                  type="number"
                  id="sortKey"
                  value={sortKey}
                  onChange={(e) => {
                    const v = e.target.value;
                    if (v === "") {
                      setSortKey(0);
                      return;
                    }
                    const n = Number.parseFloat(v);
                    setSortKey(Number.isNaN(n) ? 0 : n);
                  }}
                  min={0}
                  step={1}
                />
                <span className={pe.fieldHint}>Numerele mici apar primele.</span>
              </div>
            </div>
          </div>
        </form>
      </EditorFrame>
    </AdminLayout>
  );
}
