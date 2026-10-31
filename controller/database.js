const { Output, SubOutput, Komponen, SubKomponen, Item, SubInvoice, PersonalCost, sequelize } = require('../models');
const { Op } = require('sequelize');

// Report
exports.getRealizationTree = async (req, res) => {
    try {
        const data = await Output.findAll({
            attributes: [
                'id',
                'name',
                'year',
                [
                    sequelize.fn('COALESCE', sequelize.fn('SUM', sequelize.col('SubOutputs.Komponens.SubKomponens.Items.SubInvoices.amount')), 0),
                    'totalRealisasiOutput'
                ]
            ],
            where: { year: req.query.year },
            include: [
                {
                    model: SubOutput,
                    attributes: [
                        'id',
                        'name',
                        [
                            sequelize.fn('COALESCE', sequelize.fn('SUM', sequelize.col('SubOutputs.Komponens.SubKomponens.Items.SubInvoices.amount')), 0),
                            'totalRealisasiSubOutput'
                        ]
                    ],
                    required: false,
                    include: [
                        {
                            model: Komponen,
                            attributes: [
                                'id',
                                'name',
                                [
                                    sequelize.fn('COALESCE', sequelize.fn('SUM', sequelize.col('SubOutputs.Komponens.SubKomponens.Items.SubInvoices.amount')), 0),
                                    'totalRealisasiKomponen'
                                ]
                            ],
                            required: false,
                            include: [
                                {
                                    model: SubKomponen,
                                    attributes: [
                                        'id',
                                        'name',
                                        [
                                            sequelize.fn('COALESCE', sequelize.fn('SUM', sequelize.col('SubOutputs.Komponens.SubKomponens.Items.SubInvoices.amount')), 0),
                                            'totalRealisasiSubKomponen'
                                        ]
                                    ],
                                    required: false,
                                    include: [
                                        {
                                            model: Item,
                                            attributes: [
                                                'id',
                                                'name',
                                                [
                                                    sequelize.fn('COALESCE', sequelize.fn('SUM', sequelize.col('SubOutputs.Komponens.SubKomponens.Items.SubInvoices.amount')), 0),
                                                    'totalRealisasiItem'
                                                ]
                                            ],
                                            required: false,
                                            include: [
                                                {
                                                    model: SubInvoice,
                                                    attributes: [], // Hanya join untuk hitung SUM
                                                    required: false
                                                }
                                            ]
                                        }
                                    ]
                                }
                            ]
                        }
                    ]
                }
            ],
            // Grouping berjenjang berdasarkan seluruh ID agar agregasi SUM tepat per level
            group: [
                'Output.id',
                'SubOutputs.id',
                'SubOutputs.Komponens.id',
                'SubOutputs.Komponens.SubKomponens.id',
                'SubOutputs.Komponens.SubKomponens.Items.id'
            ]
        });

        return res.status(200).json({
            success: true,
            message: 'Berhasil mengambil seluruh data realisasi secara berjenjang',
            data: data
        });
    } catch (error) {
        console.error(error);
        return res.status(500).json({
            success: false,
            message: error.message
        });
    }
};

// Database
exports.getOutput = async (req, res) => {
    try {
        const data = await Output.findAll();
        return res.status(200).json({
            success: true,
            message: 'Berhasil mengambil seluruh data Output',
            data: data
        });
    } catch (error) {
        console.error(error);
        return res.status(500).json({
            success: false,
            message: error.message
        });
    }
};

exports.addOutput = async (req,res) => {
    try {
        const { name, year } = req.body;
        const newOutput = await Output.create({ name, year });
        return res.status(201).json({
            success: true,
            message: 'Output berhasil ditambahkan',
            data: newOutput
        });
    } catch (error) {
        console.error(error);
        return res.status(500).json({
            success: false,
            message: error.message
        });
    }   
}

exports.editOutput = async (req, res) => {
    try {
        const { id } = req.params;
        const { name, year } = req.body;
        const updatedOutput = await Output.update({ name, year }, { where: { id } });
        return res.status(200).json({
            success: true,
            message: 'Output berhasil diperbarui',
            data: updatedOutput
        });
    } catch (error) {
        console.error(error);
        return res.status(500).json({
            success: false,
            message: error.message
        });
    }
}

// Relasi langsung maupun bertingkat harus diperiksa sebelum menghapus induk.
const databaseEntities = {
    SubOutput: { model: SubOutput, fields: ['name', 'OutputId'], children: ['Komponen', 'SubKomponen', 'Item'] },
    Komponen: { model: Komponen, fields: ['name', 'OutputId', 'SubOutputId'], children: ['SubKomponen', 'Item'] },
    SubKomponen: { model: SubKomponen, fields: ['name', 'OutputId', 'SubOutputId', 'KomponenId'], children: ['Item'] },
    Item: { model: Item, fields: ['name', 'OutputId', 'SubOutputId', 'KomponenId', 'SubKomponenId', 'AccountId'], children: [] }
};

const validId = value => /^(\d+)$/.test(String(value)) && Number.isSafeInteger(Number(value)) && Number(value) > 0;

const databaseError = (res, error) => {
    const status = error.name === 'SequelizeForeignKeyConstraintError' ? 409
        : ['SequelizeValidationError', 'SequelizeUniqueConstraintError'].includes(error.name) ? 400 : 500;
    return res.status(status).json({ success: false, message: error.message });
};


async function collectDescendants(entity, id, transaction, itemIds, visited) {
    const key = `${entity}:${id}`;
    if (visited.has(key)) return false;
    visited.add(key);
    if (entity === 'Item') itemIds.add(id);
    let hasChildren = false;
    for (const child of databaseEntities[entity].children) {
        const rows = await databaseEntities[child].model.findAll({
            attributes: ['id'], where: { [`${entity}Id`]: id },
            transaction, lock: transaction.LOCK.UPDATE
        });
        if (rows.length) hasChildren = true;
        for (const row of rows) {
            await collectDescendants(child, row.id, transaction, itemIds, visited);
        }
    }
    return hasChildren;
}

// Mengikuti penamaan get/add/edit/delete pada controller ini.
for (const [entity, { model, fields }] of Object.entries(databaseEntities)) {
    exports[`get${entity}`] = async (req, res) => {
        try {
            if (req.params?.id !== undefined) {
                if (!validId(req.params.id)) return res.status(400).json({ success: false, message: 'ID tidak valid' });
                const data = await model.findByPk(req.params.id);
                if (!data) return res.status(404).json({ success: false, message: `${entity} tidak ditemukan` });
                return res.status(200).json({ success: true, data });
            }
            const where = {};
            for (const field of fields.filter(field => field.endsWith('Id'))) {
                if (req.query?.[field] !== undefined) {
                    if (!validId(req.query[field])) return res.status(400).json({ success: false, message: `${field} tidak valid` });
                    where[field] = req.query[field];
                }
            }
            const data = await model.findAll({ where, order: [['id', 'ASC']] });
            return res.status(200).json({ success: true, message: `Berhasil mengambil data ${entity}`, data });
        } catch (error) { return databaseError(res, error); }
    };

    for (const action of ['add', 'edit']) {
        exports[`${action}${entity}`] = async (req, res) => {
            try {
                let record;
                if (action === 'edit') {
                    if (!validId(req.params.id)) return res.status(400).json({ success: false, message: 'ID tidak valid' });
                    record = await model.findByPk(req.params.id);
                    if (!record) return res.status(404).json({ success: false, message: `${entity} tidak ditemukan` });
                }
                const body = req.body || {};
                const data = Object.fromEntries(fields.filter(field => body[field] !== undefined).map(field => [field, body[field]]));
                if ((action === 'add' || data.name !== undefined) && (typeof data.name !== 'string' || !data.name.trim())) {
                    return res.status(400).json({ success: false, message: 'name wajib diisi' });
                }
                if (data.name !== undefined) data.name = data.name.trim();
                for (const field of fields.filter(field => field.endsWith('Id'))) {
                    if (data[field] !== undefined && data[field] !== null && !validId(data[field])) {
                        return res.status(400).json({ success: false, message: `${field} tidak valid` });
                    }
                }
                if (!Object.keys(data).length) return res.status(400).json({ success: false, message: 'Tidak ada data untuk diperbarui' });
                const result = record ? await record.update(data) : await model.create(data);
                return res.status(action === 'add' ? 201 : 200).json({
                    success: true, message: `${entity} berhasil ${action === 'add' ? 'ditambahkan' : 'diperbarui'}`, data: result
                });
            } catch (error) { return databaseError(res, error); }
        };
    }

    exports[`delete${entity}`] = async (req, res) => {
        try {
            const id = req.params.id;
            if (!validId(id)) return res.status(400).json({ success: false, message: 'ID tidak valid' });
            const result = await sequelize.transaction(async transaction => {
                const record = await model.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
                if (!record) return { status: 404, message: `${entity} tidak ditemukan` };
                const itemIds = new Set();
                const hasChildren = await collectDescendants(entity, record.id, transaction, itemIds, new Set());
                if (itemIds.size) {
                    for (const usage of [SubInvoice, PersonalCost]) {
                        const used = await usage.findOne({
                            attributes: ['id'], where: { ItemId: { [Op.in]: [...itemIds] } },
                            transaction, lock: transaction.LOCK.UPDATE
                        });
                        if (used) return { status: 409, message: `${entity} tidak dapat dihapus karena sudah digunakan di subinvoice atau personalcost` };
                    }
                }
                if (hasChildren) return { status: 409, message: `${entity} masih memiliki data anak. Hapus data anak terlebih dahulu` };
                await record.destroy({ transaction });
                return { status: 200, message: `${entity} berhasil dihapus` };
            });
            return res.status(result.status).json({ success: result.status === 200, message: result.message });
        } catch (error) { return databaseError(res, error); }
    };
}
