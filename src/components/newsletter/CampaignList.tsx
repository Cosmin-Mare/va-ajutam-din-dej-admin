import Link from "next/link";
import type { Issue } from "@/lib/newsletter";
import { audienceLabel, resolveAudience } from "@/lib/newsletter-audience";
import { campaignName, day, outcome, persons, type PageProps } from "@/lib/newsletter-client";
import ui from "@/styles/ui.module.css";
import styles from "./newsletter.module.css";

type Props = PageProps & { sendingId: string | null; onCopy: (issue: Issue) => void };

const STATUS = {
  draft: { label: "Ciornă", tone: "" },
  sending: { label: "Neterminată", tone: ui.badgePink },
  sent: { label: "Trimisă", tone: ui.badgeGreen },
};

export default function CampaignList({ data, busy, sendingId, onCopy }: Props) {
  if (data.issues.length === 0) {
    return (
      <div className={`${ui.panel} ${ui.empty}`}>
        <span className={ui.emptyTitle}>Nicio campanie încă</span>
        Apasă „Campanie nouă”, scrie mesajul și alege cui îl trimiți.
      </div>
    );
  }

  const about = (i: Issue) => {
    if (i.status === "draft") {
      const total = resolveAudience(i.audience, data.people, data.lists).recipients.length;
      return `${audienceLabel(i.audience, data.lists)} · ${persons(total)} · modificată ${day(i.updatedAt)}`;
    }
    if (i.status === "sending") return `${i.sentTo} · ${i.total - (i.progress?.pending ?? 0)} din ${i.total}`;
    return `${i.sentTo} · ${day(i.sentAt)} · ${outcome(i.progress!)}`;
  };

  return (
    <ul className={`${ui.panel} ${styles.list}`}>
      {data.issues.map((i) => (
        <li key={i.id}>
          <span className={styles.campaign}>
            <span className={styles.campaignTitle}>
              <Link href={`/newsletter?campanie=${i.id}`}>{campaignName(i)}</Link>
              <span className={`${ui.badge} ${STATUS[i.status].tone}`}>{sendingId === i.id ? "Se trimite" : STATUS[i.status].label}</span>
            </span>
            {i.name && i.subject ? <span>{i.subject}</span> : null}
            <span className={styles.date}>{about(i)}</span>
          </span>
          <button type="button" className={`${ui.btn} ${ui.btnSecondary} ${ui.btnSm}`} disabled={busy !== ""} onClick={() => onCopy(i)} aria-label={`Copiază campania ${campaignName(i)}`}>
            Copiază
          </button>
        </li>
      ))}
    </ul>
  );
}
