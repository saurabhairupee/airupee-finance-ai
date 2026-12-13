// Examples shown inside the app so new users understand each tool quickly.
// Everything here is FICTIONAL sample data — no real companies, people or GSTINs.
//
// Example results are pre-written (no AI call, no quota used). They are plain text on purpose,
// because results are displayed as plain text. Tax/GST *rates* are deliberately NOT quoted in the
// saved examples, so nothing here can go out of date when rates change.

// One-click example questions (these DO run the tool, so they use 1 query when submitted)
export const SAMPLE_QUERIES = {
  chat: [
    "Explain IFRS 15 five-step revenue recognition with a simple SaaS example.",
    "How do I record an annual software subscription paid upfront in my books?",
    "What is the difference between accrual and cash accounting? Give a small-business example.",
  ],
  tax: [
    "Compare old vs new tax regime for ₹12 lakh salary with ₹1.5 lakh in 80C.",
    "What is the GST rate and HSN code for mobile phones?",
    "What is the TDS rate under Section 194C for contractor payments?",
    "Explain how GST input tax credit works with a simple example.",
  ],
  email: [
    "A vendor's invoice of ₹2,50,000 is 45 days overdue. Politely ask for a payment timeline.",
    "Ask my manager to approve a ₹1,50,000 software purchase and explain the business case.",
    "Reply to an auditor asking for supporting documents for a journal entry.",
  ],
  ratio: [
    "Revenue ₹5,00,00,000; COGS ₹3,00,00,000; Net profit ₹40,00,000; Current assets ₹1,20,00,000; Current liabilities ₹80,00,000; Total debt ₹1,00,00,000; Equity ₹2,00,00,000.",
  ],
  variance: [
    "Revenue budget ₹50,00,000 actual ₹44,00,000; Marketing budget ₹3,00,000 actual ₹4,20,000; Salaries budget ₹18,00,000 actual ₹17,50,000. Explain the drivers and suggest actions.",
  ],
  commentary: [
    "Draft a board update for Q2: revenue up 12% year on year, gross margin down 1.5 points due to raw material costs, cash balance ₹3.2 crore, two new enterprise customers signed.",
  ],
  cashflow: [
    "Opening cash ₹10,00,000; monthly inflows ₹8,00,000; monthly outflows ₹9,00,000; a one-off ₹6,00,000 tax payment in month 3. Forecast 6 months and flag liquidity risk.",
  ],
};

// What each sample file contains (shown next to the "Load sample" button)
export const SAMPLE_BLURBS = {
  fraud: "A fictional vendor payment ledger for one month (15 payments). It has deliberate problems planted in it — a duplicate payment, split payments and amounts sitting just under an approval limit.",
  invoice: "A fictional software invoice with one deliberate tax mistake in it, plus a licence that covers a full year.",
  contract: "A fictional services agreement with several one-sided clauses planted in it, such as automatic price increases and a very low liability cap.",
  gst_reco: "A fictional Purchase Register and GSTR-2B for the same month, with a few differences planted between them — a vendor who hasn't filed, an amount mismatch and an unbooked invoice.",
  email: "Not sure what this tool produces? See a sample set of three drafts for an overdue vendor payment.",
};

// Pre-written example results. Email uses the same shape the live tool returns (variants).
export const EXAMPLE_RESULTS = {
  email: {
    variants: [
      {
        label: "Formal reminder",
        subject: "Payment reminder: Invoice [Invoice No.] for ₹2,50,000 (45 days overdue)",
        body:
`Dear [Vendor Contact Name],

I hope you are well. Our records show that Invoice [Invoice No.] dated [Invoice Date] for ₹2,50,000 remains unpaid and is now 45 days past its due date.

Could you please let us know the expected payment date, or share any query on the invoice that is holding up payment? If it has already been paid, kindly send the transaction reference so we can reconcile it.

We value our working relationship and would like to close this out at the earliest.

Regards,
[Your Name]
[Designation], [Company Name]`,
      },
      {
        label: "Firm follow-up",
        subject: "Second reminder — Invoice [Invoice No.], ₹2,50,000 overdue by 45 days",
        body:
`Dear [Vendor Contact Name],

This is a follow-up to our earlier correspondence. Invoice [Invoice No.] for ₹2,50,000 is now 45 days overdue and we have not received a payment date.

Please confirm in writing, within 5 working days, either (a) the payment date, or (b) the specific issue preventing payment. If we do not hear back, we will escalate this internally and may have to review the terms of our ongoing engagement.

We would much prefer to resolve this directly and promptly.

Regards,
[Your Name]
[Designation], [Company Name]`,
      },
      {
        label: "Friendly nudge",
        subject: "Quick check-in on Invoice [Invoice No.]",
        body:
`Hi [Vendor Contact Name],

Hope all is well! A quick check-in on Invoice [Invoice No.] (₹2,50,000) — it looks like it slipped past its due date a while ago.

Could you let me know when we can expect payment, or whether anything is needed from our side to move it along? Happy to jump on a quick call if that's easier.

Thanks so much,
[Your Name]`,
      },
    ],
  },

  fraud:
`FRAUD CHECK — SAMPLE RESULT
Document: Vendor Payment Ledger, June 2026 (15 payments, total ₹18,47,599)
Approval policy stated in the ledger: Approver 1 up to ₹49,999 per payment; Finance Head from ₹50,000.

RISK SUMMARY
9 of the 15 entries (₹11,53,599, about 62% of the value) are touched by at least one red flag. These are patterns to verify, not proof of wrongdoing.

HIGH RISK
1. Possible duplicate payment — Vendor B (Catering)
   05-Jun: "Catering - client event" ₹49,900 appears twice, same date, same vendor, same approver.
   Check: invoice numbers and bank debits. If one is a duplicate, ₹49,900 should be recovered.

2. Split payment to avoid the approval limit — Vendor C (Printing)
   09-Jun: ₹49,500 + ₹49,500 ("brochures" and "brochures (part 2)"). Together ₹99,000, which would have needed Finance Head approval, but each part was approved by Approver 1.
   Check: was this one purchase? Compare the invoices and the purchase order.

3. Possible split payment — Vendor I (Media)
   21-Jun: ₹95,000 (Finance Head) plus ₹49,999 "ads support" (Approver 1), same day. The second amount is ₹1 below the limit.
   Check: what the ₹49,999 covers and whether it belongs on the first invoice.

MEDIUM RISK
4. Clustering just under the limit
   6 payments fall between ₹45,000 and ₹49,999 (₹2,98,599 in total), all approved by Approver 1: Vendor B ×2, Vendor C ×2, Vendor I and Vendor K (₹49,800). 6 of the 8 payments under the limit sit within 10% of it.
   Check: a review of Approver 1's approvals for the quarter.

5. Same retainer paid twice in one month — Vendor D (Advisory)
   12-Jun and 27-Jun: "Consulting - monthly retainer" ₹3,80,000 each (₹7,60,000 in total).
   Check: the contract. If the retainer is monthly, one payment may be an overpayment.

NO ISSUE NOTED
The remaining 6 entries (Vendors A, E, F, G, H and J) show no obvious pattern on their own.

SUGGESTED NEXT STEPS
• Pull invoices, purchase orders and bank statements for entries 1–5.
• Ask the vendors for statements of account.
• Review whether the ₹50,000 approval limit invites splitting, and consider a rule that flags same-vendor, same-day payments.

This is an automated screen of the data provided. Verify with source documents before drawing conclusions.`,

  invoice:
`INVOICE CHECK & GL CODING — SAMPLE RESULT

EXTRACTED DETAILS
Vendor: Vendor E Software Services Pvt. Ltd. (GSTIN 27AAAAA1111A1Z5, Maharashtra)
Bill to: Demo Buyer Pvt. Ltd. (GSTIN 29AAAAA0000A1Z5, Karnataka)
Invoice no.: VE/2026-27/0101 · Date: 07-Jun-2026 · Due: 07-Jul-2026
Place of supply: Karnataka (29)
Taxable value: ₹1,20,000 · GST: ₹21,600 · Invoice total: ₹1,41,600

LINE ITEMS
1. Annual software licence renewal, Jun 2026 – May 2027 (SAC 997331): ₹1,00,000
2. Implementation and configuration support, 20 hrs × ₹1,000 (SAC 998313): ₹20,000

ISSUES FOUND
1. HIGH — Wrong type of GST charged.
   The supplier is in Maharashtra (state code 27) and the place of supply is Karnataka (29). That is an inter-state supply, so IGST should be charged. The invoice shows CGST 9% + SGST 9% instead.
   The total tax is the same, but the buyer may not be able to claim input credit on CGST/SGST of the wrong state. Ask the vendor for a corrected invoice (or a credit note and a fresh invoice) before booking the tax.

2. MEDIUM — Licence covers 12 months.
   The licence period is Jun 2026 – May 2027, so the cost should not all hit June.

3. CHECK — Withholding tax.
   Confirm whether TDS applies to these payments before releasing the money.

PASSED CHECKS
• Arithmetic is correct: ₹1,00,000 + ₹20,000 = ₹1,20,000; tax and total add up.
• GSTIN format looks valid for both parties (not verified against the GST portal).
• Invoice number, date and due date are present.

SUGGESTED GL CODING (example names — map these to your own chart of accounts)
Line 1, ₹1,00,000 → Dr Prepaid expenses – software licences; release ₹8,333 a month to Software expense over 12 months.
Line 2, ₹20,000 → Dr IT / professional services expense.
GST ₹21,600 → Dr Input IGST receivable, once the invoice is corrected. Hold the tax line until then.
Total payable → Cr Accounts payable – Vendor E ₹1,41,600 (less any TDS).

Automated suggestion. Please review before posting.`,

  contract:
`CONTRACT RISK REVIEW — SAMPLE RESULT
Document: Master Services Agreement between Demo Buyer Pvt. Ltd. (Client) and Vendor D Advisory Services (Vendor)

KEY FINANCIAL TERMS
• Retainer: ₹3,80,000 a month, invoiced in advance on the 1st, payable within 7 days
• Term: 24 months from 01-Jul-2026, then renews automatically for 12-month periods
• Late payment interest: 24% a year
• Fee increase: 15% every year, automatically
• Vendor's liability cap: one month of fees (about ₹3,80,000)

HIGH RISK
1. Automatic 15% annual increase, no consent needed (Clause 3)
   Year 2 would be ₹4,37,000 a month. Over the first 24 months the Client would pay about ₹98.04 lakh, versus ₹91.2 lakh with no increase.
   Suggest: a fixed price for the initial term, or a cap tied to an inflation index, and a right to approve any increase.

2. Early termination: 180 days' notice plus 50% of the remaining contract value (Clause 2)
   Ending the contract at the end of year 1 could cost roughly ₹26.2 lakh (50% of year-2 fees), on top of the 180-day notice period.
   Suggest: termination for convenience on 30–60 days' notice with a small fixed fee, and a right to terminate for cause.

3. One-sided liability and indemnity (Clauses 4 and 5)
   The Vendor's liability is capped at one month of fees, while the Client must indemnify the Vendor with no cap, even for claims caused by the Vendor's own negligence.
   Suggest: a mutual cap (for example 12 months of fees) and removing the indemnity for the Vendor's own negligence.

MEDIUM RISK
4. Automatic renewal with a 90-day notice window (Clause 1)
   To stop the first renewal, notice is due by about 1 April 2028. Put it in the calendar now.

5. Exclusivity (Clause 6)
   The Client cannot use another firm for similar services, but the Vendor has no minimum service commitment.
   Suggest: limit exclusivity to defined services, or remove it.

6. Governing law is Singapore for two Indian companies (Clause 8)
   Disputes would be costly and harder to run.
   Suggest: Indian law, with arbitration seated in India, or at least a neutral and agreed forum.

7. 24% late-payment interest and a 7-day payment window (Clause 3)
   Both are tight for the Client. Suggest a longer payment period and a lower interest rate.

LOWER RISK
8. Confidentiality lasts only 2 years after the term (Clause 7). Consider longer protection for financial and client data.

NOT FOUND IN THIS DOCUMENT
No service levels or performance standards, no data protection clause, and no right to terminate for the Vendor's breach.

This is a plain-English screen, not legal advice. Have a lawyer review before signing.`,

  gst_reco:
`GST RECONCILIATION — SAMPLE RESULT
Purchase Register (your books) vs GSTR-2B (vendor-reported), June 2026

SUMMARY
                      Purchase Register    GSTR-2B
Invoices              10                   9
Taxable value         ₹3,37,000            ₹2,23,000
GST                   ₹60,660              ₹40,140

• Matched exactly: 7 invoices
• Amount mismatch: 1 invoice
• In your books but missing from GSTR-2B: 2 invoices
• In GSTR-2B but missing from your books: 1 invoice

MATCHED (no action needed)
A-1001, A-1002, B-0450, B-0461, C-0091, E-7701, F-0320. GST on these is ₹27,360.

MISMATCH
C-0087 (Vendor C, 09-Jun)
  Your books: taxable ₹60,000, GST ₹10,800
  GSTR-2B:    taxable ₹56,000, GST ₹10,080
  Difference: ₹4,000 taxable, ₹720 GST.
  Likely causes: a discount or credit note the vendor reported but you have not booked, or a vendor reporting error. Check the invoice.

MISSING FROM GSTR-2B — ITC AT RISK: ₹22,500
D-0203 (Vendor D, 12-Jun): taxable ₹80,000, GST ₹14,400
D-0219 (Vendor D, 26-Jun): taxable ₹45,000, GST ₹8,100
Input credit can be claimed only on invoices that appear in GSTR-2B. Until Vendor D reports these, ₹22,500 of credit cannot be claimed this month.

MISSING FROM YOUR BOOKS
G-0099 (Vendor G, 30-Jun): taxable ₹15,000, GST ₹2,700
The vendor reported it but it is not in your Purchase Register. Confirm whether the goods or services were received, then book it. If they were not, ask the vendor to correct it.

WHAT YOU CAN CLAIM
Per GSTR-2B, credit of ₹40,140 is shown. Your books show ₹60,660, so ₹20,520 is not yet available:
  ₹22,500 (Vendor D not reported) + ₹720 (Vendor C mismatch) − ₹2,700 (G-0099 not yet booked) = ₹20,520.

VENDOR WATCH
Vendor D: both June invoices (₹1,25,000 taxable) are missing. This could be late filing or a wrong GSTIN or period on their side. If it repeats next month, consider holding payments and reviewing the relationship.

ACTION ITEMS
1. Contact Vendor D about D-0203 and D-0219 and ask them to file or correct.
2. Ask Vendor C to explain the ₹720 difference on C-0087, and check for an unbooked credit note.
3. Verify and book G-0099, or query it with Vendor G.
4. Claim credit only up to the GSTR-2B figures this month.
5. Re-run this reconciliation next month for the items still open.

Automated analysis of the two documents provided. Verify against the GST portal before filing.`,
};
