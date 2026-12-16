import nodemailer from "nodemailer";
import { env } from "./env";
export async function sendMail(to: string[], subject: string, text: string, inReplyTo?: string) {
  const t = nodemailer.createTransport({ host: "smtp.gmail.com", port: 465, secure: true, auth: { user: env("GMAIL_ADDRESS"), pass: env("GMAIL_APP_PASSWORD") } });
  const html = `<pre style="font:14px/1.5 -apple-system,Segoe UI,Arial,sans-serif;white-space:pre-wrap">${text.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</pre>`;
  await t.sendMail({ from: env("GMAIL_ADDRESS"), to, subject, text, html, ...(inReplyTo ? { inReplyTo, references: inReplyTo } : {}) });
}
