// One-time import of permit and school fee budget items into the live site's
// database via its public API (same approach as import-budget-items.mjs).
//
// Adds 5 line items, all under the "Permit fees" category:
//   - 3 County of San Luis Obispo permit invoices (as of 10/14/2026)
//   - 2 school fee estimates ($5.17/SF residential rate)
//
// Idempotent: safe to re-run. Dedupes by exact description match against
// existing budget items, so re-running won't create duplicates.
//
// Requires AGENT_API_KEY in the environment (writes are now protected).
//
// Usage:
//   node scripts/import-permit-fees.mjs
//   node scripts/import-permit-fees.mjs --dry-run   (print what would be created)
//   node scripts/import-permit-fees.mjs --local     (targets localhost:3000)

const useLocal = process.argv.includes("--local");
const dryRun = process.argv.includes("--dry-run");
const BASE_URL = useLocal ? "http://localhost:3000" : "https://1330paseodecaballo.com";

const COUNTY = "County of San Luis Obispo - Planning & Building";

const items = [
  {
    description: "Building permit RBLD2026-00081 (1330 Paseo de Caballo)",
    budgetedAmount: 9813.67,
    vendor: COUNTY,
    dueDate: "2026-09-24",
    notes:
      "Invoice INV2026-06781, invoiced 9/24/2026, status Past Due as of 10/14/2026. Includes public facilities fees, fire, SMIP, alternate material request, construction waste plan, tech surcharge. County voids the application after 15 days of non-payment.",
  },
  {
    description: "Building permit RALT2026-00054 (1332 Paseo de Caballo)",
    budgetedAmount: 11473.3,
    vendor: COUNTY,
    dueDate: "2026-09-24",
    notes:
      "Invoice INV2026-06783, invoiced 9/24/2026, status Past Due as of 10/14/2026. Includes public facilities fees, fire, residential inspection ($1,954.35), SMIP, construction waste plan, tech surcharge. County voids the application after 15 days of non-payment.",
  },
  {
    description: "Grading permit GRAD2026-00079",
    budgetedAmount: 187.61,
    vendor: COUNTY,
    dueDate: "2026-08-13",
    notes:
      "Invoice INV2026-05583, invoiced 8/13/2026, status Past Due as of 10/14/2026. Technology surcharge. County voids the application after 15 days of non-payment.",
  },
  {
    description: "School fees - RBLD2026-00081",
    budgetedAmount: 22458.48,
    notes: "Estimate: 4,344 SF x $5.17/SF residential rate. School fees form for RBLD2026-00081.",
  },
  {
    description: "School fees - 1332 Paseo de Caballo",
    budgetedAmount: 6204,
    notes: "Estimate: 1,200 SF x $5.17/SF residential rate.",
  },
];

async function main() {
  console.log(`Target: ${BASE_URL}${dryRun ? " (dry run)" : ""}`);

  const existingRes = await fetch(`${BASE_URL}/api/budget-items`);
  if (!existingRes.ok) {
    throw new Error(`Failed to fetch existing budget items (${existingRes.status})`);
  }
  const existingJson = await existingRes.json();
  const existing = new Set(
    (existingJson.data || []).map((b) => b.description.trim().toLowerCase())
  );

  let created = 0;
  let skipped = 0;
  let total = 0;

  for (const item of items) {
    total += item.budgetedAmount;

    if (existing.has(item.description.trim().toLowerCase())) {
      console.log(`SKIP (already exists): ${item.description}`);
      skipped++;
      continue;
    }

    if (dryRun) {
      console.log(`WOULD CREATE: ${item.description} - $${item.budgetedAmount.toLocaleString()}`);
      continue;
    }

    const res = await fetch(`${BASE_URL}/api/budget-items`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": process.env.AGENT_API_KEY || "",
      },
      body: JSON.stringify({
        category: "Permit fees",
        description: item.description,
        budgetedAmount: item.budgetedAmount,
        vendor: item.vendor || null,
        dueDate: item.dueDate || null,
        status: "pending",
        notes: item.notes || null,
      }),
    });

    if (!res.ok) {
      const errBody = await res.text();
      console.error(`FAILED: ${item.description} -> ${res.status} ${errBody}`);
      continue;
    }

    console.log(`CREATED: ${item.description} - $${item.budgetedAmount.toLocaleString()}`);
    created++;
  }

  console.log(
    `\nDone. Created ${created}, skipped ${skipped} (already existed). Total across all ${items.length} line items: $${total.toLocaleString(undefined, { minimumFractionDigits: 2 })}.`
  );
}

main().catch((err) => {
  console.error("Import failed:", err);
  process.exit(1);
});
