// Payment stages 30 / 30 / 40 and what the client portal is allowed to see.
export const LABELS = ["Upfront payment (30%)", "Progress payment (30%)", "Final payment (40%)"];
export const STAGES = ["awaiting_deposit", "in_progress", "milestone_payment_due", "final_payment_due", "delivered"];
export const STAGE_TEXT = {
  awaiting_deposit: "Waiting for the upfront payment. Work starts once it is received.",
  in_progress: "Your project is in progress.",
  milestone_payment_due: "The agreed milestone is reached. The progress payment is due.",
  final_payment_due: "The work is complete. The final payment is due; the final documents are released once it is received.",
  delivered: "Complete. Your final documents are ready."
};
export function amounts(totalCents) {
  const a = Math.round(totalCents * 0.3), b = Math.round(totalCents * 0.3);
  return [a, b, totalCents - a - b];
}
export function portalView(p) {
  const paid = [p.paid1, p.paid2, p.paid3], amt = amounts(p.total_cents);
  const next = paid.findIndex(x => !x);
  return {
    title: p.title, currency: p.currency, totalCents: p.total_cents,
    stage: p.stage, stageText: STAGE_TEXT[p.stage] || "", message: p.message || "",
    stages: LABELS.map((label, i) => ({
      n: i + 1, label, amountCents: amt[i], paidAt: paid[i] || null,
      status: paid[i] ? "paid" : i === next ? "due" : "upcoming"
    })),
    draftUrl: p.draft_url || "",
    deliveryUrl: p.paid3 ? (p.delivery_url || "") : ""   // only after the final payment is confirmed
  };
}
