import { useState } from "react";
import Head from "next/head";
import { useRouter } from "next/router";
import ui from "@/styles/ui.module.css";
import styles from "./login.module.css";

export default function Login() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const router = useRouter();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      if (response.ok) {
        await router.push("/");
        return;
      }
      const data = (await response.json().catch(() => ({}))) as { message?: string };
      setError(data.message || "Autentificare eșuată");
    } catch {
      setError("Serverul nu răspunde. Verifică conexiunea și încearcă din nou.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={styles.page}>
      <Head>
        <title>Autentificare · Admin Vă Ajutăm din Dej</title>
      </Head>
      <section className={styles.brandPanel}>
        <a
          className={styles.brandName}
          href="https://vaajutamdindej.ro"
          target="_blank"
          rel="noopener noreferrer"
        >
          Vă Ajutăm
          <br />
          din Dej
        </a>
        <p className={styles.brandSub}>Administrarea site-ului asociației</p>
      </section>

      <section className={styles.formPanel}>
        <form className={styles.form} onSubmit={handleSubmit}>
          <h1 className={styles.title}>Intră în cont</h1>
          <p className={styles.lead}>Acces doar pentru administratorii asociației.</p>

          <div className={ui.field}>
            <label htmlFor="username" className={ui.label}>
              Utilizator
            </label>
            <input
              type="text"
              id="username"
              className={ui.input}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoComplete="username"
              autoFocus
              required
            />
          </div>
          <div className={ui.field}>
            <label htmlFor="password" className={ui.label}>
              Parolă
            </label>
            <input
              type="password"
              id="password"
              className={ui.input}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              required
            />
          </div>

          {error ? (
            <p className={`${ui.banner} ${ui.bannerError}`} role="alert">
              {error}
            </p>
          ) : null}

          <button type="submit" className={`${ui.btn} ${ui.btnPrimary} ${styles.submit}`} disabled={busy}>
            {busy ? <span className={ui.spinner} aria-hidden /> : null}
            {busy ? "Se verifică…" : "Intră în cont"}
          </button>

          <p className={styles.foot}>
            Site public:{" "}
            <a href="https://vaajutamdindej.ro" target="_blank" rel="noopener noreferrer">
              vaajutamdindej.ro
            </a>
          </p>
        </form>
      </section>
    </div>
  );
}
