
const { User, Assignment, Invoice, Personal, PersonalCost,SubInvoice, PersonalFollower, Cost, Item, Division } = require('../models')
const { Op } = require('sequelize')
const moment = require('moment');

// Fungsi pembantu untuk membuat Invoice
const createInvoiceHelper = async (data) => {
    const currentYear = new Date().getFullYear();
    
    // Cari invoice terakhir di tahun yang sama untuk menentukan nomor urut
    const lastInvoice = await Invoice.findOne({
        where: {
            number: {
                [Op.like]: `%/${currentYear}`
            }
        },
        order: [['id', 'DESC']]
    });

    let newNumber = 1;
    if (lastInvoice && lastInvoice.number) {
        const lastParts = lastInvoice.number.split('/');
        newNumber = parseInt(lastParts[0]) + 1;
    }

    // Format nomor menjadi 0001, 0002, dst.
    const formattedNumber = `${newNumber.toString().padStart(4, '0')}/${currentYear}`;

    const invoice = await Invoice.create({
        number: formattedNumber,
        type: data.type, // Sesuai instruksi type = 2
        account: data.account,
        date: data.date,
        ppk: data.ppk,
        notes: data.notes,
        UserId: data.UserId,
        DivisionId: data.DivisionId,
        paymentType: data.paymentType
    });

    return invoice;
};

const createSubInvoiceHelper = async (data) => {

}

exports.addInvoice = async (req, res) => {
    try {
        const {
            number,
            date,
            ppk,
            account,
            paymentType,
            notes,
            subInvoices
        } = req.body;

        const UserId = req.user.id;
        const DivisionId = req.user.DivisionId;
        const type = 1;

        // =====================================
        // 1. CEK SUB INVOICES
        // =====================================

        if (!Array.isArray(subInvoices) || subInvoices.length === 0) {
            return res.status(400).json({
                success: false,
                message: 'SubInvoice wajib diisi'
            });
        }

        // Cek semua SubInvoice terlebih dahulu
        for (let i = 0; i < subInvoices.length; i++) {
            const subInvoice = subInvoices[i];

            if (!subInvoice.ItemId) {
                return res.status(400).json({
                    success: false,
                    message: `ItemId pada SubInvoice ke-${i + 1} wajib diisi`
                });
            }

            if (
                subInvoice.amount === undefined ||
                subInvoice.amount === null ||
                subInvoice.amount === '' ||
                Number(subInvoice.amount) <= 0
            ) {
                return res.status(400).json({
                    success: false,
                    message: `Amount pada SubInvoice ke-${i + 1} wajib diisi dan harus lebih dari 0`
                });
            }
        }

        // =====================================
        // 2. BUAT INVOICE
        // =====================================

        const invoice = await createInvoiceHelper({
            number, date, ppk, account, paymentType, notes, UserId, DivisionId, type
        });

        // =====================================
        // 3. BUAT SUB INVOICE
        // =====================================

        for (const subInvoice of subInvoices) {

            await SubInvoice.create({
                notes: subInvoice.notes || null,
                InvoiceId: invoice.id,
                ItemId: subInvoice.ItemId,
                amount: Number(subInvoice.amount),
                TaxId: subInvoice.TaxId || null
            });

        }

        // =====================================
        // 4. RESPONSE
        // =====================================

        return res.status(201).json({
            success: true,
            message: 'Invoice berhasil dibuat',
            data: invoice
        });

    } catch (error) {

        console.error(error);

        return res.status(500).json({
            success: false,
            message: error.message
        });
    }
};

exports.getAllInvoice = async (req, res) => {

    try {
        const { keyword, startDate, endDate } = req.query;
        const invoices = await Invoice.findAll({
            include : [
                {
                    model: Division,
                    attributes: ['name']
                }
            ]
        })

        if(keyword && keyword !== '') {
            invoices = invoices.filter(invoice => invoice.number.toLowerCase().includes(keyword.toLowerCase()) || invoice.notes.toLowerCase().includes(keyword.toLowerCase()));
        }

        if(startDate && startDate !== '') {
            invoices = invoices.filter(invoice => invoice.date >= startDate);
        }

        if(endDate && endDate !== '') {
            invoices = invoices.filter(invoice => invoice.date <= endDate);
        }
        
        return res.status(200).json({
            success: true,
            message: 'Invoice berhasil didapatkan',
            data: invoices
        });
    } catch (error) {
        console.error(error);
        return res.status(500).json({
            success: false,
            message: error.message
        });
    }

}

exports.getSubInvoice = async (req, res) => {
    try {
        const { id } = req.params;
        const subInvoices = await SubInvoice.findAll(
            { 
                where: { InvoiceId: id },
                include: [
                    {
                        model: Item,
                        attributes: ['name']
                    },
                    {
                        model: Tax,
                        attributes: ['name']
                    }
                ] 
            });
        return res.status(200).json({
            success: true,
            message: 'SubInvoice berhasil didapatkan',
            data: subInvoices
        });
    } catch (error) {
        console.error(error);
        return res.status(500).json({
            success: false,
            message: error.message
        });
    }
}

exports.updateInvoice = async (req,res) => {
    try {

        const { id } = req.params;
        const { number, date, ppk, account, paymentType, notes } = req.body;
        const invoice = await Invoice.findByPk(id);
        if(!invoice) {
            return res.status(404).json({
                success: false,
                message: 'Invoice tidak ditemukan'
            });
        }
        invoice.number = number;
        invoice.date = date;
        invoice.ppk = ppk;
        invoice.account = account;
        invoice.paymentType = paymentType;
        invoice.notes = notes;
        await invoice.save();

        await SubInvoice.destroy({
            where: {
                InvoiceId: id
            }
        })

        const subInvoices = req.body.subInvoices;
        for (const subInvoice of subInvoices) {
            await SubInvoice.create({
                notes: subInvoice.notes || null,
                InvoiceId: invoice.id,
                ItemId: subInvoice.ItemId,
                amount: Number(subInvoice.amount),
                TaxId: subInvoice.TaxId || null
            });
        }   
        return res.status(200).json({
            success: true,
            message: 'Invoice berhasil diupdate',
            data: invoice
        });
        
    } catch (error) {
        console.error(error);
        return res.status(500).json({
            success: false,
            message: error.message
        });
    }
}

// isApprove
exports.updateApprove = async (req, res) => {
    try {
        const { id } = req.params;
        
        let invoice = await Invoice.findByPk(id);
        
        if(!invoice) {
            return res.status(404).json({
                success: false,
                message: 'Invoice tidak ditemukan'
            });
        }

        let status = invoice.isApprove == 1 ? 0 : 1;
        
        await invoice.update({
            isApprove: status
            }, { where: { id}
        });

        return res.status(200).json({
            success: true,
            message: 'Invoice berhasil diupdate',
            data: invoice
        });
    } catch (error) {
        console.error(error);
        return res.status(500).json({
            success: false,
            message: error.message
        });
    }
}

// payDate update
exports.editPayDate = async (req,res) => {
    try {
        const { id } = req.params;
        const { payDate } = req.body;
        const invoice = await Invoice.findByPk(id);
        if(!invoice) {
            return res.status(404).json({
                success: false,
                message: 'Invoice tidak ditemukan'
            });
        }
        invoice.payDate = payDate;
        await invoice.save();
        return res.status(200).json({
            success: true,
            message: 'Invoice berhasil diupdate',
            data: invoice
        });
    } catch (error) {
        console.error(error);
        return res.status(500).json({
            success: false,
            message: error.message
        });
    }
}