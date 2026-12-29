import crypto from "node:crypto";
import { ALL_SHIFTS, SHIFT_LABELS } from "./constants";
import { buildDailyBranchTableMatrix } from "./table-format";
import type { SalesEntry, SheetPayload } from "./types";

export function isGoogleSheetsConfigured(): boolean {
  return Boolean(
    process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL &&
      process.env.GOOGLE_PRIVATE_KEY &&
      process.env.GOOGLE_SPREADSHEET_ID
  );
}

function base64UrlEncode(input: Buffer | string): string {
  return Buffer.from(input)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

async function getGoogleAccessToken(): Promise<string> {
  const email = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL!;
  const privateKey = process.env.GOOGLE_PRIVATE_KEY!.replace(/\\n/g, "\n");
  const now = Math.floor(Date.now() / 1000);

  const header = base64UrlEncode(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claim = base64UrlEncode(
    JSON.stringify({
      iss: email,
      scope: "https://www.googleapis.com/auth/spreadsheets",
      aud: "https://oauth2.googleapis.com/token",
      exp: now + 3600,
      iat: now,
    })
  );
  const signingInput = `${header}.${claim}`;
  const signer = crypto.createSign("RSA-SHA256");
  signer.update(signingInput);
  signer.end();
  const signature = base64UrlEncode(signer.sign(privateKey));
  const jwt = `${signingInput}.${signature}`;

  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: jwt,
    }),
  });
  if (!tokenRes.ok) {
    const errText = await tokenRes.text();
    throw new Error(`Google OAuth failed: ${errText}`);
  }
  const tokenJson = (await tokenRes.json()) as { access_token: string };
  return tokenJson.access_token;
}

export async function syncSheetToGoogle(
  payload: SheetPayload
): Promise<{ spreadsheetUrl: string; sheetTitle: string }> {
  const spreadsheetId = process.env.GOOGLE_SPREADSHEET_ID!;
  const sheetTitle = payload.date;
  const accessToken = await getGoogleAccessToken();

  // Check if sheet tab exists
  const metaRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}?fields=sheets.properties.title`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  if (!metaRes.ok) {
    throw new Error(`Failed to fetch spreadsheet metadata: ${await metaRes.text()}`);
  }
  const metaJson = (await metaRes.json()) as {
    sheets?: { properties: { title: string } }[];
  };
  const exists = metaJson.sheets?.some(
    (s) => s.properties.title === sheetTitle
  );

  if (!exists) {
    const addRes = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}:batchUpdate`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          requests: [{ addSheet: { properties: { title: sheetTitle } } }],
        }),
      }
    );
    if (!addRes.ok) {
      throw new Error(`Failed to create sheet tab: ${await addRes.text()}`);
    }
  }

  // Build entry & submission maps (matches Main Page table format exactly)
  const entryMap = new Map<string, SalesEntry>();
  for (const e of payload.entries) {
    entryMap.set(`${e.branch_code}:${e.shift}:${e.row_id}`, e);
  }
  const submissionSet = new Set<string>();
  for (const s of payload.submissions) {
    submissionSet.add(`${s.branch_code}:${s.shift}`);
  }

  const values: (string | number)[][] = [];
  values.push([`DailySale รายงานยอดขายประจำวันที่ ${payload.date}`]);
  values.push([]);

  for (const shift of ALL_SHIFTS) {
    values.push([`ผลัด: ${SHIFT_LABELS[shift]}`]);
    const tableMatrix = buildDailyBranchTableMatrix(
      payload.branches,
      payload.rows,
      entryMap,
      submissionSet,
      shift
    );
    values.push(...tableMatrix);
    values.push([]);
  }

  // Clear existing range first
  const encodedTitle = encodeURIComponent(`'${sheetTitle}'`);
  await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${encodedTitle}:clear`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );

  // Write values
  const updateRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${encodedTitle}!A1?valueInputOption=USER_ENTERED`,
    {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ values }),
    }
  );
  if (!updateRes.ok) {
    throw new Error(`Failed to write sheet values: ${await updateRes.text()}`);
  }

  return {
    spreadsheetUrl: `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`,
    sheetTitle,
  };
}
