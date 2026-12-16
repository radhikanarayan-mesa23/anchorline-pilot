import MailComposer from "nodemailer/lib/mail-composer";
import { env } from "./env";
import { sendRaw } from "./gmail";

export async function sendMail(to: string[], subject: string, text: string, inReplyTo?: string) {
  const html = `<pre style="font:14px/1.5 -apple-system,Segoe UI,Arial,sans-serif;white-space:pre-wrap">${text.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</pre>`;
  const raw: Buffer = await new Promise((res, rej) =>
    new MailComposer({ from: env("GMAIL_ADDRESS"), to, subject, text, html, ...(inReplyTo ? { inReplyTo, references: inReplyTo } : {}) }).compile().build((e, m) => (e ? rej(e) : res(m))),
  );
  await sendRaw(raw);
}
