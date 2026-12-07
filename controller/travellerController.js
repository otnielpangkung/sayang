const { createNumberedInvoice, lockInvoiceNumbers } = require('../services/invoiceNumber');
const { assertInvoiceEditable, canDeleteInvoice, isInvoiceLocked } = require('../services/invoiceAccess');
const { recordInvoiceHistory } = require('../services/invoiceHistory');
const { getItemsTotals } = require('../services/budgetLevel');
const { list, search } = require('../services/pagination');

const { User, Assignment, Invoice, SubInvoice, Personal, PersonalCost, PersonalFollower, Cost, Item, Division, Output, SubOutput, Komponen, SubKomponen, Account, sequelize } = require('../models')
const { Op, Transaction } = require('sequelize')
const { budgetMak, isTravelAccount } = require('../services/budgetItemLabel');
const moment = require('moment');

const crossDivisionAssignmentRoles = new Set(['superAdmin', 'verifikator', 'kpa']);

function assignmentScope(req) {
    if (crossDivisionAssignmentRoles.has(req.user.role)) return {};
    return req.user.DivisionId == null ? { [Op.and]: [{ id: { [Op.in]: [] } }] } : { DivisionId: req.user.DivisionId };
}

exports.getAssignmentDivisionOptions = async (req, res) => {
    const where = crossDivisionAssignmentRoles.has(req.user.role) ? {} : { id: req.user.DivisionId ?? null };
    const data = await Division.findAll({ where, attributes: ['id', 'name'], order: [['name', 'ASC'], ['id', 'ASC']] });
    return res.json({ data });
};

const invoiceStatusAttributes = ['isApproved', 'status', 'payDate'];

async function lockAssignmentInvoice(assignment, transaction) {
    if (assignment?.closedAt) {
        throw Object.assign(new Error('Surat tugas sudah ditutup.'), { status: 409 });
    }
    if (!assignment?.InvoiceId) return null;
    const invoice = await Invoice.findByPk(assignment.InvoiceId, { transaction, lock: transaction.LOCK.UPDATE });
    assertInvoiceEditable(invoice);
    return invoice;
}

exports.getAssignmentOptions = async (req, res) => {
    const rows = await Assignment.findAll({
        attributes: ['id', 'number', 'kegiatan', 'date', 'startDate', 'OutputId', 'account', 'mak', 'closedAt'],
        include: [{ model: Output, attributes: ['name'] }, { model: Invoice, attributes: invoiceStatusAttributes }],
        where: assignmentScope(req),
        order: [['id', 'DESC']]
    });
    return res.json(rows.filter(row => !row.closedAt && !isInvoiceLocked(row.Invoice)));
};

function makIncludes(account) {
    return [
        { model: Account, attributes: ['code'], where: { code: account } },
        ...[Output, SubOutput, Komponen, SubKomponen].map(model => ({ model, attributes: ['name'] }))
    ];
}

async function validateAssignmentBudget({ OutputId, date, account, mak }, assignmentId, transaction) {
    if (mak != null && (typeof mak !== 'string' || !mak.trim() || mak.length > 255 || OutputId == null)) {
        throw Object.assign(new Error('Pilih MAK sampai akun yang valid'), { status: 400 });
    }
    if (OutputId == null) return;
    if (!Number.isSafeInteger(OutputId) || OutputId < 1 || typeof account !== 'string' || !account.trim()) {
        throw Object.assign(new Error('Pilih output dan akun surat tugas yang valid'), { status: 400 });
    }
    const output = await Output.findOne({ where: { id: OutputId, year: String(date).slice(0, 4) }, transaction });
    const accountFilter = { model: Account, attributes: [], where: { code: account } };
    const item = output && await Item.findOne({
        attributes: ['id'], where: { OutputId }, include: [accountFilter], transaction
    });
    if (!item) {
        throw Object.assign(new Error('Output dan akun harus sesuai dengan tahun tanggal surat tugas'), { status: 400 });
    }
    if (mak != null) {
        const candidates = await Item.findAll({ attributes: ['id'], where: { OutputId }, include: makIncludes(account), transaction });
        if (!candidates.some(candidate => budgetMak(candidate) === mak)) {
            throw Object.assign(new Error('MAK tidak sesuai dengan tahun, output, dan akun surat tugas'), { status: 400 });
        }
    }
    if (!assignmentId) return;
    const costs = await PersonalCost.findAll({ attributes: ['ItemId'], where: { AssignmentId: assignmentId }, transaction });
    await validateCostItems(OutputId, account, mak, costs, transaction);
}

async function validateCostItems(OutputId, account, mak, costs, transaction) {
    const ids = [...new Set(costs.map(cost => String(cost?.ItemId)))];
    if (!ids.length) return;
    const items = await Item.findAll({
        attributes: ['id'], where: { id: { [Op.in]: ids }, OutputId },
        include: makIncludes(account), transaction
    });
    if (items.length !== ids.length || (mak && items.some(item => budgetMak(item) !== mak))) {
        throw Object.assign(new Error('Item rincian biaya harus sesuai dengan anggaran surat tugas'), { status: 400 });
    }
}

async function validatePersonalBudget(req, assignmentId, costs, transaction, personalId) {
    const assignment = await Assignment.findOne({
        where: { ...assignmentScope(req), id: assignmentId ?? null }, transaction, lock: transaction.LOCK.UPDATE
    });
    if (!assignment) throw Object.assign(new Error('Surat tugas tidak ditemukan atau tidak dapat diakses'), { status: 404 });
    await lockAssignmentInvoice(assignment, transaction);
    if (assignment.OutputId && Array.isArray(costs)) {
        await validateCostItems(assignment.OutputId, assignment.account, assignment.mak, costs, transaction);
    }
    if (!Array.isArray(costs) || !costs.length) return;
    const requested = new Map();
    for (const cost of costs) {
        const id = Number(cost.ItemId);
        const amount = Number(cost.amount);
        const quantity = Number(cost.quantity);
        if (cost.amount == null || !Number.isInteger(amount) || amount < 0 || amount > 2147483647
            || !Number.isInteger(quantity) || quantity < 1 || quantity > 2147483647 || !Number.isSafeInteger(id) || id < 1) {
            throw Object.assign(new Error('Nominal, jumlah atau item biaya perjalanan tidak valid.'), { status: 400 });
        }
        requested.set(id, (requested.get(id) ?? 0n) + BigInt(amount) * BigInt(quantity));
    }
    const ids = [...requested.keys()].sort((a, b) => a - b);
    const items = await Item.findAll({ attributes: ['id', 'name'], where: { id: ids }, order: [['id', 'ASC']],
        transaction, lock: transaction.LOCK.UPDATE });
    if (items.length !== ids.length) throw Object.assign(new Error('Item biaya perjalanan tidak ditemukan.'), { status: 400 });
    const totals = new Map((await getItemsTotals(ids, { transaction, personalId })).map(row => [row.id, row]));
    for (const item of items) {
        const { amount, totalRealized, totalBlocked } = totals.get(item.id);
        if (amount == null || requested.get(item.id) > BigInt(amount) - BigInt(totalRealized) - BigInt(totalBlocked)) {
            throw Object.assign(new Error('Biaya perjalanan melebihi sisa anggaran yang dapat digunakan pada item ' + item.name), { status: 400 });
        }
    }
}


async function findScopedAssignment(req, transaction) {
    const assignment = await Assignment.findOne({
        where: { ...assignmentScope(req), id: req.params.id },
        transaction,
        lock: transaction.LOCK.UPDATE
    });
    if (!assignment) throw Object.assign(new Error('Surat tugas tidak ditemukan.'), { status: 404 });
    return assignment;
}

exports.closeAssignment = async (req, res) => {
    try {
        const assignment = await sequelize.transaction(async transaction => {
            const row = await findScopedAssignment(req, transaction);
            if (!row.closedAt) {
                if (row.InvoiceId) await Invoice.findByPk(row.InvoiceId, { transaction, lock: transaction.LOCK.UPDATE });
                await row.update({ closedAt: new Date() }, { transaction });
            }
            return row;
        });
        return res.json({ data: assignment });
    } catch (error) {
        if (!error.status) console.error(error);
        return res.status(error.status || 500).json({ message: error.status ? error.message : 'Gagal menutup surat tugas.' });
    }
};

exports.getNomination = async (req, res) => {
    try {
        const data = await sequelize.transaction(async transaction => {
            const assignment = await findScopedAssignment(req, transaction);
            const creator = await User.findByPk(assignment.UserId, { attributes: ['name'], transaction });
            const ppk = assignment.ppk
                ? await User.findByPk(assignment.ppk, { attributes: ['name', 'nip'], transaction })
                : null;
            const people = await Personal.findAll({
                where: { AssignmentId: assignment.id },
                attributes: ['id', 'name', 'nip', 'pangkat', 'golongan', 'startDate', 'endDate'],
                include: [{
                    model: PersonalCost, separate: true, attributes: ['amount', 'quantity', 'notes'],
                    order: [['id', 'ASC']],
                    include: [
                        { model: Cost, attributes: ['name'] },
                        ...(!assignment.mak ? [{
                            model: Item,
                            attributes: ['id'],
                            include: [
                                { model: Account, attributes: ['code'] },
                                ...[Output, SubOutput, Komponen, SubKomponen].map(model => ({ model, attributes: ['name'] }))
                            ]
                        }] : [])
                    ]
                }],
                order: [['name', 'ASC'], ['id', 'ASC']],
                transaction
            });
            const maks = assignment.mak ? [assignment.mak] : [...new Set(
                people.flatMap(person => person.PersonalCosts)
                    .map(cost => cost.Item && budgetMak(cost.Item))
                    .filter(Boolean)
            )].sort();
            if (!maks.length && assignment.OutputId && assignment.account) {
                const items = await Item.findAll({
                    attributes: ['id'],
                    where: { OutputId: assignment.OutputId },
                    include: makIncludes(assignment.account),
                    transaction
                });
                const candidates = [...new Set(items.map(budgetMak).filter(Boolean))];
                if (candidates.length === 1) maks.push(candidates[0]);
            }
            return { assignment, creator: creator?.name ?? null, people, maks, ppk };
        });
        return res.json({ data });
    } catch (error) {
        if (!error.status) console.error(error);
        return res.status(error.status || 500).json({ message: error.status ? error.message : 'Gagal memuat daftar nominatif.' });
    }
};

// Assignment
exports.getAllAssignment = async (req, res) => {
    try {
        const filters = [search(req.query.keyword, [
            'Assignment.number', 'Assignment.kegiatan', 'Assignment.destination', 'Assignment.startDate', 'Assignment.endDate'
        ])];
        filters.push(assignmentScope(req));
        if (typeof req.query.DivisionId === 'string' && req.query.DivisionId) {
            filters.push({ DivisionId: req.query.DivisionId });
        }
        const { rows, pagination } = await list(Assignment, req.query, {
            where: { [Op.and]: filters },
            include: [
                { model: Division, attributes: ['name'] },
                { model: Invoice, attributes: ['notes', 'paymentType', ...invoiceStatusAttributes] }
            ],
            order: [['startDate', 'DESC'], ['id', 'DESC']]
        });
        if (!pagination) return res.status(200).json(rows);
        return res.status(200).json({
            data2: { dataTable: rows, dataLength: pagination.total },
            pagination,
            message: 'Data retrieved successfully'
        });
    } catch (error) {
        console.error(error);
        res.status(500).json({
            message: 'Terjadi kesalahan server',
            error
        })
    }
}
exports.addAssignment = async (req, res) => {
    try {
        let { 
            number, kegiatan, destination, departure, transport, 
            date, startDate, endDate, ppk, account, paymentType, notes, OutputId, mak
        } = req.body;
        
        let UserId = req.user.id;
        let DivisionId = req.user.DivisionId;
        let type = 2
        const { assignment, invoice } = await sequelize.transaction({ isolationLevel: Transaction.ISOLATION_LEVELS.READ_COMMITTED }, async transaction => {
            await lockInvoiceNumbers(transaction);
            if (!mak || !isTravelAccount(account)) {
                throw Object.assign(new Error('Pilih MAK dengan akun perjalanan dinas 524xxx'), { status: 400 });
            }
            await validateAssignmentBudget({ OutputId, date, account, mak }, null, transaction);
            const invoice = await createNumberedInvoice({
                account,
                date,
                ppk,
                notes,
                UserId,
                DivisionId,
                paymentType,
                type
            }, transaction);
            const assignment = await Assignment.create({
                number, // Nomor assignment dari req.body
                kegiatan,
                destination,
                departure,
                transport,
                date,
                startDate,
                endDate,
                ppk,
                account,
                UserId,
                DivisionId,
                OutputId,
                mak,
                InvoiceId: invoice.id
            }, { transaction });
            await recordInvoiceHistory(invoice, req.user, 'created', transaction, { previousStatus: null });
            return { assignment, invoice };
        });

        res.status(201).json({
            message: 'Assignment and Invoice created successfully',
            data: {
                assignment,
                invoice
            }
        });
    } catch (error) {
        if (error.status) return res.status(error.status).json({ message: error.message });
        console.error(error);
        res.status(500).json({
            message: 'Internal Server Error',
            error: error.message
        });
    }
};

exports.deleteAssignment = async (req, res) => {
    try {
        const { id } = req.params;
        await sequelize.transaction(async transaction => {
            const lock = transaction.LOCK.UPDATE;
            const assignment = await Assignment.findOne({ where: { [Op.and]: [{ id }, assignmentScope(req)] }, transaction, lock });
            if (!assignment) throw Object.assign(new Error('Surat tugas tidak ditemukan.'), { status: 404 });
            const invoice = await lockAssignmentInvoice(assignment, transaction);
            if (invoice && !canDeleteInvoice(req.user, invoice)) {
                throw Object.assign(new Error('Anda tidak berhak menghapus invoice terkait surat tugas ini.'), { status: 403 });
            }
            const people = await Personal.findAll({ attributes: ['id'], where: { AssignmentId: id }, transaction });
            if (people.length) {
                await PersonalFollower.destroy({ where: { PersonalId: people.map(person => person.id) }, transaction });
            }
            await PersonalCost.destroy({ where: { AssignmentId: id }, transaction });
            await Personal.destroy({ where: { AssignmentId: id }, transaction });
            await assignment.destroy({ transaction });
            if (invoice) {
                await Assignment.update({ InvoiceId: null }, { where: { InvoiceId: invoice.id }, transaction });
                await SubInvoice.destroy({ where: { InvoiceId: invoice.id }, transaction });
                await recordInvoiceHistory(invoice, req.user, 'deleted', transaction, { status: null });
                await invoice.destroy({ transaction });
            }
        });
        return res.status(200).json({ message: 'Assignment deleted successfully' });
    } catch (error) {
        if (error.status) return res.status(error.status).json({ message: error.message });
        console.error(error);
        res.status(500).json({ message: 'Internal Server Error' });
    }
};

exports.updateAssignment = async(req,res) => {
    try {
        const { id } = req.params;
        const { number, kegiatan, destination, departure, transport, date, startDate, endDate, ppk, account, paymentType, notes, OutputId, mak } = req.body;
        const assignment = await sequelize.transaction(async transaction => {
            const row = await Assignment.findOne({ where: { [Op.and]: [{ id }, assignmentScope(req)] }, transaction, lock: transaction.LOCK.UPDATE });
            if (!row) return null;
            const invoice = await lockAssignmentInvoice(row, transaction);
            const output = OutputId ?? row.OutputId;
            const selectedMak = mak ?? row.mak;
            if ((selectedMak !== row.mak || account !== row.account || output !== row.OutputId) && !isTravelAccount(account)) {
                throw Object.assign(new Error('Pilih MAK dengan akun perjalanan dinas 524xxx'), { status: 400 });
            }
            await validateAssignmentBudget({ OutputId: output, date, account, mak: selectedMak }, id, transaction);
            await row.update({
                number, kegiatan, destination, departure, transport, date, startDate, endDate, ppk, account, OutputId: output, mak: selectedMak
            }, { transaction });
            if (invoice) {
                await invoice.update({ date, ppk, account, paymentType, notes }, { transaction });
                await recordInvoiceHistory(invoice, req.user, 'updated', transaction);
            }
            return row;
        });
        if (!assignment) return res.status(404).json({ message: 'Assignment not found' });

        res.status(200).json({ message: 'Assignment updated successfully', data: assignment });
    } catch (error) {
        if (error.status) return res.status(error.status).json({ message: error.message });
        console.error(error);
        res.status(500).json({ message: 'Internal Server Error' });
    }
}

// Person
const savePersonalCosts = async (PersonalId, AssignmentId, costs, transaction) => {

    if (!Array.isArray(costs) || costs.length === 0) {
        throw new Error('Costs wajib diisi');
    }

    for (let i = 0; i < costs.length; i++) {
        const cost = costs[i];

        if (
            cost.CostId === undefined ||
            cost.CostId === null ||
            cost.amount === undefined ||
            cost.amount === null ||
            cost.quantity === undefined ||
            cost.quantity === null ||
            cost.ItemId === undefined ||
            cost.ItemId === null
        ) {
            throw new Error(`Data cost ke-${i + 1} tidak lengkap`);
        }
    }

    const personalCosts = costs.map(cost => ({
        PersonalId,
        CostId: cost.CostId,
        amount: cost.amount,
        quantity: cost.quantity,
        AssignmentId,
        ItemId: cost.ItemId,
        notes: cost.notes || null
    }));

    await PersonalCost.bulkCreate(personalCosts, { transaction });
};

const savePersonalFollowers = async (PersonalId, followers, transaction) => {

    if (!Array.isArray(followers) || followers.length === 0) {
        return;
    }

    const personalFollowers = followers.map(follower => ({
        name: follower.name,
        PersonalId,
        birthDate: follower.birthDate,
        notes: follower.notes || null
    }));

    await PersonalFollower.bulkCreate(personalFollowers, { transaction });
};


const personalEditorIncludes = [
    {
        model: PersonalCost,
        separate: true,
        include: [{ model: Item, attributes: ['OutputId', 'AccountId'], include: [{ model: Account, attributes: ['code'] }] }],
        attributes: { exclude: ['createdAt', 'updatedAt'] }
    }, {
        model: PersonalFollower,
        separate: true,
        attributes: ['name', 'birthDate', 'notes']
    }
];

exports.getAssignmentPersonal = async (req, res) => {
    try {
        const { AssignmentId, id } = req.params;
        const row = await Personal.findOne({
            where: { id, AssignmentId },
            include: [
                { model: Assignment, required: true, attributes: [], where: assignmentScope(req) },
                ...personalEditorIncludes
            ]
        });
        if (!row) return res.status(404).json({ message: 'Peserta surat tugas tidak ditemukan.' });
        return res.json({ data: row });
    } catch (error) {
        console.error(error);
        return res.status(500).json({ message: 'Gagal memuat data peserta.' });
    }
};

exports.getPersonByAssignment = async (req, res) => {
    try {
        const { AssignmentId } = req.params;

        const assignment = await Assignment.findOne({
            attributes: ['id'], where: { ...assignmentScope(req), id: AssignmentId }
        });
        if (!assignment) return res.status(404).json({ message: 'Surat tugas tidak ditemukan.' });

        const { rows: persons, pagination } = await list(Personal, req.query, {
            where: {
                AssignmentId
            },
            attributes: [
                'id',
                'name',
                'startDate',
                'endDate'
            ],
            order: [['startDate', 'DESC'], ['id', 'DESC']]
        });

        const personalCosts = await PersonalCost.findAll({
            where: {
                AssignmentId,
                PersonalId: { [Op.in]: persons.map(person => person.id) }
            },
            attributes: [
                'PersonalId',
                'CostId',
                'amount',
                'quantity'
            ]
        });

        const result = persons.map(person => {

            const costs = personalCosts.filter(
                cost => cost.PersonalId === person.id
            );

            const groupedCosts = {};

            costs.forEach(cost => {

                const value = cost.amount * cost.quantity;

                if (!groupedCosts[cost.CostId]) {
                    groupedCosts[cost.CostId] = 0;
                }

                groupedCosts[cost.CostId] += value;
            });

            const costArray = Object.entries(groupedCosts).map(
                ([CostId, amount]) => ({
                    id: Number(CostId),
                    amount
                })
            );

            const total = costArray.reduce(
                (sum, cost) => sum + cost.amount,
                0
            );

            return {
                id: person.id,
                name: person.name,
                startDate: person.startDate,
                endDate: person.endDate,
                costs: costArray,
                total
            };
        });

        res.status(200).json({
            message: 'Data Personal successfully retrieved',
            data: result, pagination
        });

    } catch (error) {
        console.error(error);

        res.status(500).json({
            message: 'Internal Server Error'
        });
    }
};


// Input daftar nama orang (skalian biaya per orang)
exports.addPerson = async (req, res) => {
    try {
        const {
            name,
            AssignmentId,
            nip,
            pangkat,
            golongan,
            startDate,
            endDate,
            notes,
            costs,
            followers
        } = req.body;

        const personal = await sequelize.transaction({ isolationLevel: Transaction.ISOLATION_LEVELS.READ_COMMITTED }, async transaction => {
            await validatePersonalBudget(req, AssignmentId, costs, transaction);
            const row = await Personal.create({
                name, AssignmentId, nip, pangkat, golongan, startDate, endDate, notes
            }, { transaction });
            await savePersonalFollowers(row.id, followers, transaction);
            await savePersonalCosts(row.id, AssignmentId, costs, transaction);
            return row;
        });

        res.status(201).json({
            message: 'Personal added successfully',
            data: personal
        });

    } catch (error) {
        if (error.status) return res.status(error.status).json({ message: error.message });
        console.error(error);

        res.status(500).json({
            message: error.message || 'Internal Server Error'
        });
    }
};


async function lockPersonalForEdit(id, transaction, req) {
    const scopedAssignmentId = req.params.AssignmentId;
    const personal = await Personal.findByPk(id, { transaction });
    if (!personal || (scopedAssignmentId && String(personal.AssignmentId) !== scopedAssignmentId)) return null;
    const lock = transaction.LOCK.UPDATE;
    const assignment = personal.AssignmentId ? await Assignment.findOne({
        where: { ...assignmentScope(req), id: personal.AssignmentId },
        transaction,
        lock
    }) : null;
    if (!assignment) return null;
    await lockAssignmentInvoice(assignment, transaction);
    const current = await Personal.findByPk(id, { transaction, lock });
    if (current && current.AssignmentId !== personal.AssignmentId) {
        throw Object.assign(new Error('Surat tugas pelaku perjalanan telah berubah. Muat ulang data.'), { status: 409 });
    }
    return current;
}

exports.editPerson = async (req, res) => {
    try {
        const { id } = req.params;

        const {
            name,
            AssignmentId,
            nip,
            pangkat,
            golongan,
            startDate,
            endDate,
            notes,
            costs,
            followers
        } = req.body;

        const scopedAssignmentId = req.params.AssignmentId;
        const targetAssignmentId = scopedAssignmentId ?? AssignmentId;
        const personal = await sequelize.transaction({ isolationLevel: Transaction.ISOLATION_LEVELS.READ_COMMITTED }, async transaction => {
            const row = await lockPersonalForEdit(id, transaction, req);
            if (!row) return null;
            await validatePersonalBudget(req, targetAssignmentId, costs, transaction, row.id);
            await row.update({
                name, AssignmentId: targetAssignmentId, nip, pangkat, golongan, startDate, endDate, notes
            }, { transaction });
            await PersonalCost.destroy({ where: { PersonalId: id }, transaction });
            await savePersonalCosts(id, targetAssignmentId, costs, transaction);
            await PersonalFollower.destroy({ where: { PersonalId: id }, transaction });
            await savePersonalFollowers(id, followers, transaction);
            return row;
        });
        if (!personal) return res.status(404).json({ message: 'Personal not found' });

        res.status(200).json({
            message: 'Personal updated successfully',
            data: personal
        });

    } catch (error) {
        if (error.status) return res.status(error.status).json({ message: error.message });
        console.error(error);

        res.status(500).json({
            message: error.message || 'Internal Server Error'
        });
    }
};

exports.deletePerson = async (req, res) => {
    try {
        const { id } = req.params;

        await sequelize.transaction(async transaction => {
            const personal = await lockPersonalForEdit(id, transaction, req);
            if (!personal) throw Object.assign(new Error('Personal not found'), { status: 404 });
            await PersonalCost.destroy({ where: { PersonalId: id }, transaction });
            await PersonalFollower.destroy({ where: { PersonalId: id }, transaction });
            await personal.destroy({ transaction });
        });

        res.status(200).json({
            message: 'Personal deleted successfully'
        });

    } catch (error) {
        if (error.status) return res.status(error.status).json({ message: error.message });
        console.error(error);

        res.status(500).json({
            message: 'Internal Server Error'
        });
    }
}

async function personalReadScope(req) {
    if (req.permissions.has('personals.readAll')) return {};
    const user = await User.findByPk(req.user.id, { attributes: ['nip'] });
    return user?.nip?.trim() ? { nip: user.nip.trim() } : { id: { [Op.in]: [] } };
}

exports.getPeronalCost = async (req, res) => {
    try {
        const { id } = req.params;

        const person = await Personal.findOne({
            attributes: ['id'],
            where: { [Op.and]: [{ id }, await personalReadScope(req)] },
            include: [{ model: Assignment, required: true, attributes: [], where: assignmentScope(req) }]
        });
        if (!person) return res.status(404).json({ message: 'Pelaku perjalanan tidak ditemukan.' });
        const { rows: costs, pagination } = await list(PersonalCost, req.query, {
            where: { PersonalId: id },
            order: [['id', 'ASC']]
        });

        res.status(200).json({
            message: 'Personal costs retrieved successfully',
            data: costs, pagination
        });

    } catch (error) {
        console.error(error);

        res.status(500).json({
            message: 'Internal Server Error'
        });
    }
}

exports.getAllPersonal = async (req, res) => {
    try {
        const where = search(req.query.keyword, ['Personal.name', 'Personal.nip', 'Assignment.number', 'Personal.startDate', 'Personal.endDate']);
        Object.assign(where, await personalReadScope(req));
        const { rows: personals, pagination } = await list(Personal, req.query, {
            where,
            order: [['startDate', 'DESC'], ['id', 'DESC']],
            include: [
                {
                    model: Assignment,
                    where: assignmentScope(req),
                    required: true,
                    attributes: {
                        exclude: ['createdAt', 'updatedAt']
                    },
                    include: [{ model: Invoice, attributes: invoiceStatusAttributes }]
                },
                ...personalEditorIncludes
            ]
        });

        res.status(200).json({
            message: 'Personals retrieved successfully',
            data: personals, pagination
        });
    } catch (error) {
        console.error(error);
        res.status(500).json({
            message: 'Internal Server Error'
        });
    }
}
// cost
exports.getCostOptions = async (req, res) => {
    const costs = await Cost.findAll({ attributes: ['id', 'name'], order: [['name', 'ASC'], ['id', 'ASC']] });
    return res.json({ data: costs.map(cost => ({ value: cost.id, label: cost.name })) });
};

exports.getPeopleOptions = async (req, res) => {
    const keyword = typeof req.query?.keyword === 'string' ? req.query.keyword.trim() : '';
    if (keyword.length < 3) return res.json({ data: [] });
    const people = await User.findAll({
        attributes: ['id', 'name', 'nip', 'pangkat', 'golongan'],
        where: { name: { [Op.ne]: '' }, ...search(keyword, ['User.name', 'User.nip']) },
        order: [['name', 'ASC'], ['id', 'ASC']],
        limit: 20
    });
    return res.json({ data: people });
};

exports.getCost = async (req, res) => {
    try {
        const { rows: costs, pagination } = await list(Cost, req.query, {
            where: search(req.query.keyword, ['Cost.id', 'Cost.name']),
            order: [['id', 'ASC']]
        });
        res.status(200).json({
            message: 'Costs retrieved successfully',
            data: costs, pagination
        });
    } catch (error) {
        console.error(error);
        res.status(500).json({
            message: 'Internal Server Error'
        });
    }
};

exports.addCost = async (req, res) => {
    try {
        const { name } = req.body;
        const newCost = await Cost.create({ name });
        res.status(201).json({
            message: 'Cost added successfully',
            data: newCost
        });
    } catch (error) {
        console.error(error);
        res.status(500).json({
            message: 'Internal Server Error'
        });
    }
}

exports.deleteCost = async (req,res) => {
    try {
        const { id } = req.params;
        const cost = await Cost.findByPk(id);
        if (!cost) {
            return res.status(404).json({
                message: 'Cost not found'
            });
        }

        let personalCost = await PersonalCost.findAll({
            where: {
                CostId: id
            }
        });

        if (personalCost.length > 0) {
            return res.status(400).json({
                message: 'Cost is used in personal cost'
            });
        }

        await cost.destroy();
        res.status(200).json({
            message: 'Cost deleted successfully'
        });
    } catch (error) {
        console.error(error);
        res.status(500).json({
            message: 'Internal Server Error'
        });
    }
}

exports.updateCost = async (req, res) => {
    try {
        const { id } = req.params;
        const { name } = req.body;
        const cost = await Cost.findByPk(id);
        if (!cost) {
            return res.status(404).json({
                message: 'Cost not found'
            });
        }
        cost.name = name;
        await cost.save();
        res.status(200).json({
            message: 'Cost updated successfully',
            data: cost
        });
    } catch (error) {
        console.error(error);
        res.status(500).json({
            message: 'Internal Server Error'
        });
    }
}
