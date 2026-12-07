// Fictional diner data only. Free-text notes do not belong in the audit record.
export function auditRecord(order) {
    return { ticket: order.ticket, item: order.item };
}
