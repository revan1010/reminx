import { AppShell } from "@/components/AppShell";

export default function Home() {
  return (
    <main className="shell">
      <header className="masthead">
        <h1>Reminx</h1>
        <p className="tagline">See how much your family receives with each provider. Compare before you send.</p>
        <p className="disclaimer">
          Reminx only compares. It does not send money. Quotes are indicative, not guaranteed prices.
        </p>
      </header>
      <AppShell />
      <footer className="footer">
        <p>
          Data from provider websites, exchanges and published fee schedules, checked every hour. Reminx stores no
          personal data and uses no cookies.{" "}
          <a href="https://github.com/revan1010/reminx">Source code</a>.
        </p>
      </footer>
    </main>
  );
}
