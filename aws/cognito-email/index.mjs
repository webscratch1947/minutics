import { createHmac } from "node:crypto";
import { buildClient, CommitmentPolicy, KmsKeyringNode } from "@aws-crypto/client-node";

const poolId = "ap-south-1_QAdugNxC2";
const { decrypt } = buildClient(CommitmentPolicy.REQUIRE_ENCRYPT_ALLOW_DECRYPT);
const keyring = new KmsKeyringNode({ keyIds: [process.env.COGNITO_MAIL_KMS_KEY_ARN] });
const purposes = {
  CustomEmailSender_SignUp: "signup",
  CustomEmailSender_ResendCode: "signup",
  CustomEmailSender_ForgotPassword: "reset",
  CustomEmailSender_Authentication: "signin",
  CustomEmailSender_UpdateUserAttribute: "email",
  CustomEmailSender_VerifyUserAttribute: "email",
  CustomEmailSender_AdminCreateUser: "invite",
  CustomEmailSender_AccountTakeOverNotification: "signin",
};

export async function handler(event) {
  const purpose = purposes[event.triggerSource];
  if (event.userPoolId !== poolId || !purpose || !event.request?.code) {
    throw new Error("Unexpected Minutics Cognito email event");
  }
  const { plaintext, messageHeader } = await decrypt(keyring, Buffer.from(event.request.code, "base64"));
  if (messageHeader.encryptionContext["userpool-id"] !== poolId) {
    throw new Error("Unexpected Cognito email encryption context");
  }
  const email = event.request.userAttributes.email;
  const decrypted = plaintext.toString("utf8");
  const code = purpose === "invite" ? decrypted.replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&amp;", "&") : decrypted;
  const issuedAt = Date.now();
  const signature = createHmac("sha256", process.env.MINUTICS_COGNITO_MAIL_SECRET)
    .update(JSON.stringify([email, code, purpose, issuedAt])).digest("hex");
  const response = await fetch("https://app.minutics.com/api/session", {
    method: "POST",
    headers: { "content-type": "application/json", "x-minutics-mail-signature": signature },
    body: JSON.stringify({ mode: "cognito-email", email, code, purpose, issuedAt }),
    signal: AbortSignal.timeout(14000),
  });
  if (!response.ok) throw new Error("Minutics email delivery failed with HTTP " + response.status);
  console.info("Minutics Brevo accepted Cognito email", event.triggerSource);
}
