const accountFields = [
  "#plan", "email", "planSince", "deviceId", "lastLoginAt", "lastSeenAt", "createdAt", "updatedAt",
  "pwResetHash", "pwResetExp", "pwResetAtt", "pwResetAt",
  "emailVerified", "emailVerifyHash", "emailVerifyExp",
  "billingProductId", "billingPurchaseToken", "billingVerifiedAt", "billingExpiryAt", "billingOrderId",
  "referralCode", "referralCount", "referralExpiryAt", "referralPlanSince", "referralMonthsGranted",
];

export function userLedgerTombstone(table, uid, now = Date.now()) {
  return {
    TableName: table,
    Key: { uid },
    UpdateExpression: "SET deletedAt = :now REMOVE " + accountFields.join(", "),
    ExpressionAttributeNames: { "#plan": "plan" },
    ExpressionAttributeValues: { ":now": now },
  };
}
