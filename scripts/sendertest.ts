import { simpleParser } from "mailparser";
import { listRecent, getRaw } from "../src/lib/gmail";
import { handleEmail, authorise } from "../src/lib/inbox";
import { neon } from "@neondatabase/serverless";
import { loadConfig, setConfig } from "../src/lib/db";

const WHO = "radhikanarayan9661@gmail.com";
(async () => {
  process.env.AUTHORISED_SENDER = WHO;            // test-only override; production stays on squad_1
  const before = await loadConfig();
  const t0 = Date.now();
  while (Date.now() - t0 < 9 * 60_000) {
    for (const id of await listRecent()) {
      const m = await simpleParser(await getRaw(id));
      const from = m.from?.value?.[0]?.address?.toLowerCase();
      if (from !== WHO || !/anchorline test/i.test(m.subject ?? "")) continue;
      const ar = String(m.headers.get("authentication-results") ?? "");
      console.log("FOUND:", m.subject, "| verdicts:", (ar.match(/\b(spf|dkim|dmarc)=\w+/gi) ?? []).join(" "));
      await neon(process.env.DATABASE_URL!).query("delete from emails where message_id = $1", [m.messageId ?? ""]);       // in case the live cron already logged it as ignored
      const res: any = await handleEmail(m);
      console.log("RESULT authorised:", res.authorised, "| applied:", JSON.stringify(res.applied));
      console.log("REPLY SENT TO SENDER:\n" + (res.reply ?? res.verdict));
      // revert the harmless test change
      for (const k of ["banned_tickers", "banned_sectors", "max_position_pct", "cash_floor_pct", "paused"]) {
        const now = (await loadConfig() as any)[k], was = (before as any)[k];
        if (JSON.stringify(now) !== JSON.stringify(was)) { await setConfig(k, was, "test-revert", null as any, "revert sender-rule test"); console.log("reverted", k, "->", JSON.stringify(was)); }
      }
      // and show the lookalike rule on the same message headers
      console.log("plus-alias check:", JSON.stringify(authorise("radhikanarayan9661+x@gmail.com", ar, WHO)));
      process.exit(0);
    }
    await new Promise(r => setTimeout(r, 15_000));
  }
  console.log("TIMEOUT: no matching email arrived in 9 minutes");
  process.exit(1);
})();
