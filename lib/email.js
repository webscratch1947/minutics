// Multi-provider transactional email with automatic fallback.
// Tries providers in order; if one fails (e.g. rate-limited / quota),
// it falls through to the next. Secrets come from env, never the repo.
//   BREVO_SMTP_KEY                  -> Brevo (SMTP API key; existing provider)
//   AWS_SES_* / AWS_REGION          -> Amazon SES (AWS account already in use)
//   RESEND_API_KEY                  -> Resend
//   SENDGRID_API_KEY                -> SendGrid
//   POSTMARK_SERVER_TOKEN           -> Postmark
//   EMAIL_FROM (default noreply@minutics.com)
// Order override: EMAIL_PROVIDER_ORDER="brevo,ses,resend,sendgrid,postmark"

const FROM = process.env.EMAIL_FROM || "noreply@minutics.com";

async function sendBrevo(to, subject, html, text) {
  if (!process.env.BREVO_SMTP_KEY) throw new Error("no brevo");
  const r = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "api-key": process.env.BREVO_SMTP_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({
      sender: { email: FROM, name: "Minutics" },
      to: [{ email: to }],
      subject,
      htmlContent: html,
      textContent: text,
    }),
  });
  if (!r.ok) throw new Error("brevo " + r.status);
}

async function sendSes(to, subject, html, text) {
  // Uses the AWS account; credentials resolved by the AWS SDK chain.
  const { SESv2Client, SendEmailCommand } = await import("@aws-sdk/client-sesv2");
  const ses = new SESv2Client({ region: process.env.AWS_REGION || "ap-south-1" });
  await ses.send(new SendEmailCommand({
    FromEmailAddress: FROM,
    Destination: { ToAddresses: [to] },
    Content: { Simple: { Subject: { Data: subject }, Body: { Html: { Data: html }, Text: { Data: text } } } },
  }));
}

async function sendResend(to, subject, html, text) {
  if (!process.env.RESEND_API_KEY) throw new Error("no resend");
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: "Bearer " + process.env.RESEND_API_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ from: FROM, to: [to], subject, html, text }),
  });
  if (!r.ok) throw new Error("resend " + r.status);
}

async function sendSendGrid(to, subject, html, text) {
  if (!process.env.SENDGRID_API_KEY) throw new Error("no sendgrid");
  const r = await fetch("https://api.sendgrid.com/v3/mail/send", {
    method: "POST",
    headers: { Authorization: "Bearer " + process.env.SENDGRID_API_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({
      personalizations: [{ to: [{ email: to }] }],
      from: { email: FROM, name: "Minutics" },
      subject,
      content: [{ type: "text/plain", value: text }, { type: "text/html", value: html }],
    }),
  });
  if (!r.ok) throw new Error("sendgrid " + r.status);
}

async function sendPostmark(to, subject, html, text) {
  if (!process.env.POSTMARK_SERVER_TOKEN) throw new Error("no postmark");
  const r = await fetch("https://api.postmarkapp.com/email", {
    method: "POST",
    headers: { "X-Postmark-Server-Token": process.env.POSTMARK_SERVER_TOKEN, "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ From: FROM, To: to, Subject: subject, HtmlBody: html, TextBody: text, MessageStream: "outbound" }),
  });
  if (!r.ok) throw new Error("postmark " + r.status);
}

const SENDERS = { brevo: sendBrevo, ses: sendSes, resend: sendResend, sendgrid: sendSendGrid, postmark: sendPostmark };

export async function sendEmail({ to, subject, html, text }) {
  const order = (process.env.EMAIL_PROVIDER_ORDER || "brevo,ses,resend,sendgrid,postmark")
    .split(",").map((s) => s.trim()).filter((s) => SENDERS[s]);
  const errors = [];
  for (const name of order) {
    try { await SENDERS[name](to, subject, html, text); return { ok: true, provider: name }; }
    catch (e) { errors.push(name + ": " + (e && e.message)); /* try next provider on any failure incl. rate limit */ }
  }
  throw new Error("all email providers failed: " + errors.join(" | "));
}
