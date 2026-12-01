// Standard construction-loan documentation checklist shown on the lender portal.
// `auto` items are satisfied from data already in the site (plans, permits,
// budget, awarded bids...). Other items are satisfied by uploading a document
// tagged with that key (Document.lenderCategory).
export type LenderItem = {
  key: string;
  group: string;
  label: string;
  help: string;
  auto?: "plans" | "permits" | "title24" | "soils" | "specs" | "budget" | "schedule" | "subs" | "subInsurance" | "changeOrders";
};

export const LENDER_CHECKLIST: LenderItem[] = [
  // Plans, permits & reports
  { key: "approved_plans", group: "Plans, permits & reports", label: "Approved (stamped) plan set", help: "County-approved architectural, structural and OWTS plans.", auto: "plans" },
  { key: "building_permits", group: "Plans, permits & reports", label: "Building permits (main residence + ADU)", help: "Issued permit cards / permit numbers.", auto: "permits" },
  { key: "specs", group: "Plans, permits & reports", label: "Plans & specifications / product schedules", help: "Specification schedules A–H.", auto: "specs" },
  { key: "title24", group: "Plans, permits & reports", label: "Title 24 energy compliance (CF1R)", help: "Registered CF1R and Manual J/S.", auto: "title24" },
  { key: "soils_report", group: "Plans, permits & reports", label: "Soils / geotechnical & percolation reports", help: "Geotechnical report, perc test for OWTS.", auto: "soils" },
  { key: "survey", group: "Plans, permits & reports", label: "Boundary / topographic survey & site plan", help: "Licensed surveyor's survey and setback certification." },
  { key: "utilities", group: "Plans, permits & reports", label: "Utility will-serve letters", help: "Electric (PG&E), gas, water/well, septic (OWTS) approvals." },

  // Budget, contracts & schedule
  { key: "cost_breakdown", group: "Budget, contracts & schedule", label: "Detailed cost breakdown (construction budget)", help: "Line-item budget with secured (awarded) prices.", auto: "budget" },
  { key: "construction_contract", group: "Budget, contracts & schedule", label: "Construction contract / owner-builder agreement", help: "Executed GC contract or owner-builder disclosure." },
  { key: "builder_qualifications", group: "Budget, contracts & schedule", label: "Builder license, résumé & references", help: "CSLB license, experience, financials if requested." },
  { key: "sub_list", group: "Budget, contracts & schedule", label: "Subcontractor list with licenses & awarded amounts", help: "Built from awarded bids.", auto: "subs" },
  { key: "construction_schedule", group: "Budget, contracts & schedule", label: "Construction schedule / timeline", help: "Milestones and target completion.", auto: "schedule" },
  { key: "draw_schedule", group: "Budget, contracts & schedule", label: "Draw schedule", help: "Planned disbursements by milestone or % complete." },
  { key: "change_orders", group: "Budget, contracts & schedule", label: "Change orders", help: "Approved scope/cost changes.", auto: "changeOrders" },

  // Insurance
  { key: "builders_risk", group: "Insurance", label: "Builder's risk insurance", help: "Lender named as mortgagee / loss payee." },
  { key: "general_liability", group: "Insurance", label: "General liability insurance (owner/GC)", help: "Certificate naming lender as additional insured if required." },
  { key: "sub_insurance", group: "Insurance", label: "Subcontractor insurance certificates", help: "COIs on file for every awarded sub.", auto: "subInsurance" },

  // Title, appraisal & closing
  { key: "appraisal", group: "Title, appraisal & closing", label: "Appraisal (as-complete value)", help: "Ordered by lender; upload a copy for reference." },
  { key: "title_report", group: "Title, appraisal & closing", label: "Preliminary title report", help: "Title commitment / prelim." },
  { key: "flood_cert", group: "Title, appraisal & closing", label: "Flood zone determination", help: "FEMA flood certificate." },
  { key: "proof_of_funds", group: "Title, appraisal & closing", label: "Owner equity / proof of funds", help: "Owner-only financial document; share only with the lender." },

  // During construction
  { key: "draw_requests", group: "During construction", label: "Draw requests", help: "Each draw request with invoices / % complete." },
  { key: "lien_waivers", group: "During construction", label: "Lien releases (conditional & unconditional)", help: "CA statutory lien waivers from GC, subs and suppliers for each draw." },
  { key: "inspections", group: "During construction", label: "Inspection reports", help: "County inspection sign-offs and lender site-inspection reports." },
  { key: "invoices", group: "During construction", label: "Paid invoices & receipts", help: "Supporting backup for draws." },
  { key: "completion", group: "During construction", label: "Final / Notice of Completion & certificate of occupancy", help: "Recorded Notice of Completion, final inspection, CO." },
];
