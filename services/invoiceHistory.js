const { InvoiceHistory } = require('../models');

function recordInvoiceHistory(invoice, actor, action, transaction, {
    previousStatus = invoice.status, status = invoice.status, note = null
} = {}) {
    return InvoiceHistory.create({
        InvoiceId: invoice.id,
        action,
        previousStatus,
        status,
        actorId: actor.id,
        actorName: actor.name?.trim() || actor.username,
        actorRole: actor.role,
        note
    }, { transaction });
}

module.exports = { recordInvoiceHistory };
