import Link from "next/link";
import { useRouter } from "next/router";
import { useCallback, useEffect, useRef, useState } from "react";
import AdminLayout from "@/components/AdminLayout";
import ConfirmDialog from "@/components/ConfirmDialog";
import Icon from "@/components/Icon";
import CampaignEditor from "@/components/newsletter/CampaignEditor";
import CampaignList from "@/components/newsletter/CampaignList";
import CampaignResult from "@/components/newsletter/CampaignResult";
import ListsTab from "@/components/newsletter/ListsTab";
import PeopleTab from "@/components/newsletter/PeopleTab";
import styles from "@/components/newsletter/newsletter.module.css";
import type { Issue } from "@/lib/newsletter";
import { EVERYONE } from "@/lib/newsletter-audience";
import { api, campaignName, count, outcome, type Overview } from "@/lib/newsletter-client";
import ui from "@/styles/ui.module.css";

const TABS = [
  { id: "campanii", label: "Campanii", href: "/newsletter" },
  { id: "abonati", label: "Abonați", href: "/newsletter?tab=abonati" },
  { id: "liste", label: "Liste", href: "/newsletter?tab=liste" },
];

const isBlank = (i: Issue) => i.status === "draft" && !i.name && !i.subject && !i.body && i.posts.length === 0;

/** One page, so sending goes on while someone looks at another tab. The address says what is open. */
export default function NewsletterPage() {
  const router = useRouter();
  const [data, setData] = useState<Overview | null>(null);
  const [busy, setBusy] = useState("");
  const [sendingId, setSendingId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [deleting, setDeleting] = useState<string | null>(null);
  const messages = useRef<HTMLDivElement>(null);

  const openId = typeof router.query.campanie === "string" ? router.query.campanie : null;
  const tab = openId ? "campanii" : TABS.find((t) => t.id === router.query.tab)?.id ?? "campanii";
  const issue = data?.issues.find((i) => i.id === openId) ?? null;

  const load = useCallback(async () => {
    const next = await api<Overview>("");
    setData(next);
    return next;
  }, []);

  useEffect(() => {
    load().catch((e: Error) => setError(e.message));
  }, [load]);

  // A message belongs to the view it appeared in.
  useEffect(() => {
    const clear = () => {
      setError("");
      setNotice("");
    };
    router.events.on("routeChangeStart", clear);
    return () => router.events.off("routeChangeStart", clear);
  }, [router.events]);

  // The buttons are further down the page than the messages they cause.
  useEffect(() => {
    if (error || notice) messages.current?.scrollIntoView({ block: "nearest" });
  }, [error, notice]);

  useEffect(() => {
    if (!sendingId) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [sendingId]);

  const run = async (kind: string, work: () => Promise<string | void>) => {
    setBusy(kind);
    setError("");
    setNotice("");
    try {
      setNotice((await work()) ?? "");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Ceva nu a mers.");
    } finally {
      setBusy("");
    }
  };

  const onData = (change: (d: Overview) => Overview) => setData((d) => d && change(d));
  const onIssue = (next: Issue) => onData((d) => ({ ...d, issues: d.issues.map((i) => (i.id === next.id ? next : i)) }));
  const open = (id: string) => router.push(`/newsletter?campanie=${id}`);

  const create = () =>
    run("create", async () => {
      const blank = data?.issues.find(isBlank);
      if (blank) return void (await open(blank.id));
      const { issue: made } = await api<{ issue: Issue }>("/save", { name: "", subject: "", body: "", postIds: [], audience: EVERYONE });
      await load();
      await open(made.id);
    });

  const copy = (from: Issue) =>
    run("create", async () => {
      const { issue: made } = await api<{ issue: Issue }>("/save", {
        name: `${campaignName(from).slice(0, 90)} (copie)`,
        subject: from.subject,
        body: from.body,
        postIds: from.posts.map((p) => p.id),
        audience: from.audience,
      });
      await load();
      await open(made.id);
    });

  const remove = () =>
    run("delete", async () => {
      const id = deleting;
      setDeleting(null);
      await api("/delete", { id });
      await router.push("/newsletter");
      await load();
    });

  /** Sends a few at a time until nobody is left or something stops it. */
  const deliver = async (id: string): Promise<string> => {
    setSendingId(id);
    try {
      let last = -1;
      for (;;) {
        const { issue: now, stopped } = await api<{ issue: Issue; stopped: string | null }>("/send", { id });
        onIssue(now);
        if (stopped) throw new Error(stopped);
        if (now.status === "sent") return `Gata: ${outcome(now.progress!)}.`;
        const pending = now.progress?.pending ?? 0;
        if (pending === last) await new Promise((r) => setTimeout(r, 5000));
        last = pending;
      }
    } finally {
      setSendingId(null);
    }
  };

  const page = data ? { data, busy, run, load } : null;
  const active = data?.people.filter((p) => p.status === "active").length ?? 0;

  let view: React.ReactNode = <p className={ui.hint}>{error ? "Pagina nu a putut fi încărcată." : "Se încarcă…"}</p>;
  if (page && router.isReady) {
    if (tab === "abonati") view = <PeopleTab {...page} />;
    else if (tab === "liste") view = <ListsTab {...page} onData={onData} onError={setError} />;
    else if (!openId) view = <CampaignList {...page} sendingId={sendingId} onCopy={copy} />;
    else if (!issue) view = <p className={ui.hint}>Campania nu mai există. <Link className={ui.linkBtn} href="/newsletter">Înapoi la campanii</Link></p>;
    else if (issue.status === "draft") {
      view = (
        <CampaignEditor
          key={issue.id}
          {...page}
          issue={issue}
          onIssue={onIssue}
          onError={setError}
          onStarted={deliver}
          onDelete={() => setDeleting(issue.id)}
        />
      );
    } else {
      view = <CampaignResult key={issue.id} {...page} issue={issue} sending={sendingId === issue.id} onContinue={() => void run("send", () => deliver(issue.id))} />;
    }
  }

  return (
    <AdminLayout title="Newsletter">
      <header className={ui.pageHeader}>
        <div className={ui.pageHeaderText}>
          {openId ? (
            <p className={ui.crumb}><Icon name="back" size={16} /><Link href="/newsletter">Toate campaniile</Link></p>
          ) : null}
          <h1 className={ui.pageTitle}>
            {issue ? campaignName(issue) : "Newsletter"}
            {data && !openId ? <span className={ui.pageTitleCount}>{count(active, "abonat", "abonați")}</span> : null}
          </h1>
          {openId ? null : (
            <p className={ui.pageLead}>Scrie o campanie, alege cui o trimiți, trimite-ți un test, apoi verifică lista și trimite.</p>
          )}
        </div>
        <div className={ui.pageActions}>
          {issue && issue.status !== "draft" ? (
            <button type="button" className={`${ui.btn} ${ui.btnSecondary}`} onClick={() => copy(issue)} disabled={busy !== ""}>Copiază campania</button>
          ) : null}
          {!openId && tab === "campanii" ? (
            <button type="button" className={`${ui.btn} ${ui.btnPrimary}`} onClick={create} disabled={busy !== "" || !data}>
              <Icon name="plus" />
              Campanie nouă
            </button>
          ) : null}
        </div>
      </header>

      {openId ? null : (
        <nav className={styles.tabs} aria-label="Newsletter">
          {TABS.map((t) => (
            <Link key={t.id} href={t.href} aria-current={t.id === tab ? "page" : undefined}>{t.label}</Link>
          ))}
        </nav>
      )}

      <div ref={messages} className={styles.messages}>
        {data && !data.sender.configured ? (
          <div className={`${ui.banner} ${ui.bannerInfo}`}>
            Trimiterea nu este încă pornită. Poți scrie și previzualiza, dar nu pleacă niciun e-mail.
          </div>
        ) : null}
        {error ? <div className={`${ui.banner} ${ui.bannerError}`} role="alert">{error}</div> : null}
        {notice ? <div className={`${ui.banner} ${ui.bannerSuccess}`} role="status">{notice}</div> : null}
      </div>

      {view}

      <ConfirmDialog
        open={deleting !== null}
        title="Ștergi ciorna?"
        body="Ciorna se șterge definitiv."
        confirmLabel="Șterge"
        onConfirm={() => void remove()}
        onClose={() => setDeleting(null)}
      />
    </AdminLayout>
  );
}
