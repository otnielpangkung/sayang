function isInvoiceLocked(invoice) {
    return Boolean(invoice?.payDate || invoice?.isApproved || invoice?.status === 'approved');
}

function assertInvoiceEditable(invoice) {
    if (isInvoiceLocked(invoice)) {
        throw Object.assign(new Error('Data yang sudah disetujui atau dibayarkan tidak dapat diubah atau dihapus.'), { status: 409 });
    }
}

function canDeleteInvoice(user, invoice) {
    return user?.role === 'superAdmin' || (user?.role === 'operator' && invoice.UserId === user.id);
}

module.exports = { assertInvoiceEditable, canDeleteInvoice, isInvoiceLocked };
