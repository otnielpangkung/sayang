
const { User, Assignment, Invoice, Personal, PersonalCost, PersonalFollower, Cost, Item, Division } = require('../models')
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

// Assignment
exports.getAllAssignment = async (req, res) => {
    try {
        let assignments = await Assignment.findAll({
            include: [
                {
                    model: Division,
                    attributes: ['name']
                }
            ]
        })

        if(req.user.role !== 'admin' && req.user.role !== 'super admin' && req.user.role !== 'ppk' && req.user.role !== 'operator') {
            assignments = assignments.filter(assignment => assignment.DivisionId == req.user.DivisionId || assignment.ppk == req.user.id)
        }

        if(req.query.DivisionId && req.query.DivisionId !== '') {
            assignments = assignments.filter(assignment => assignment.DivisionId == req.query.DivisionId)
        }

        if(req.query.keyword && req.query.keyword !== '') {
            assignments = assignments.filter(assignment => assignment.number.toLowerCase().includes(req.query.keyword.toLowerCase()) 
            || assignment.kegiatan.toLowerCase().includes(req.query.keyword.toLowerCase()));
        }

        if (req.query.page || req.query.limit) {
        console.log("yesss");
        
        let dataLength = assignments.length;
        const startIndex = (req.query.page - 1) * req.query.limit;
        const endIndex = req.query.page * req.query.limit;
        const dataTable = assignments.slice(startIndex, endIndex);
        console.log("saas", dataTable.length);
        
        return res.status(200).json({
            data2: {
                dataTable,
                dataLength,
            },
            message: "Data retrieved successfully",
        })
        } else {
            return res.status(200).json(assignments)   
        }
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
            date, startDate, endDate, ppk, account, paymentType, notes 
        } = req.body;
        
        let UserId = req.user.id;
        let DivisionId = req.user.DivisionId;
        let type = 2
        // 1. Buat Invoice terlebih dahulu menggunakan fungsi bantuan
        const invoice = await createInvoiceHelper({
            account,
            date,
            ppk,
            notes,
            UserId,
            DivisionId,
            paymentType,
            type 
        });

        // 2. Buat Assignment dengan mengaitkan InvoiceId yang baru dibuat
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
            InvoiceId: invoice.id // Mengambil ID dari invoice yang baru dibuat
        });

        res.status(201).json({
            message: 'Assignment and Invoice created successfully',
            data: {
                assignment,
                invoice
            }
        });
    } catch (error) {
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
        
        const assignment = await Assignment.findByPk(id);
        if (!assignment) {
            return res.status(404).json({ message: 'Assignment not found' });
        }
        await Personal.destroy({ where: { AssignmentId: id } });
        await PersonalFollower.destroy({ where: { AssignmentId: id } });
        await PersonalCost.destroy({ where: { AssignmentId: id } });
        await Invoice.destroy({ where: {  id: assignment.InvoiceId } });
        await assignment.destroy();
        res.status(200).json({ message: 'Assignment deleted successfully' });
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Internal Server Error' });
    }
};

exports.updateAssignment = async(req,res) => {
    try {
        const { id } = req.params;
        const { number, kegiatan, destination, departure, transport, date, startDate, endDate, ppk, account, paymentType, notes } = req.body;
        const assignment = await Assignment.findByPk(id);
        if (!assignment) {
            return res.status(404).json({ message: 'Assignment not found' });
        }
        assignment.number = number;
        assignment.kegiatan = kegiatan;
        assignment.destination = destination;
        assignment.departure = departure;
        assignment.transport = transport;
        assignment.date = date;
        assignment.startDate = startDate;
        assignment.endDate = endDate;
        assignment.ppk = ppk;
        assignment.account = account;
        assignment.paymentType = paymentType;
        assignment.notes = notes;
        await assignment.save();
        res.status(200).json({ message: 'Assignment updated successfully', data: assignment });
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Internal Server Error' });
    }
}

// Person
const savePersonalCosts = async (PersonalId, AssignmentId, costs) => {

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

    await PersonalCost.bulkCreate(personalCosts);
};

const savePersonalFollowers = async (PersonalId, followers) => {

    if (!Array.isArray(followers) || followers.length === 0) {
        return;
    }

    const personalFollowers = followers.map(follower => ({
        name: follower.name,
        PersonalId,
        birthDate: follower.birthDate,
        notes: follower.notes || null
    }));

    await PersonalFollower.bulkCreate(personalFollowers);
};


exports.getPersonByAssignment = async (req, res) => {
    try {
        const { AssignmentId } = req.params;

        const persons = await Personal.findAll({
            where: {
                AssignmentId
            },
            attributes: [
                'id',
                'name',
                'startDate',
                'endDate'
            ],
            order: [
                ['name', 'ASC']
            ]
        });

        const personalCosts = await PersonalCost.findAll({
            where: {
                AssignmentId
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
            data: result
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

        // Buat Personal
        const personal = await Personal.create({
            name,
            AssignmentId,
            nip,
            pangkat,
            golongan,
            startDate,
            endDate,
            notes
        });

        // Buat PersonalCost
        await savePersonalFollowers(
            personal.id,
            followers
        );
        await savePersonalCosts(
            personal.id,
            AssignmentId,
            costs
        );

        // Buat PersonalFollower

        res.status(201).json({
            message: 'Personal added successfully',
            data: personal
        });

    } catch (error) {
        console.error(error);

        res.status(500).json({
            message: error.message || 'Internal Server Error'
        });
    }
};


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

        // Cari Personal
        const personal = await Personal.findByPk(id);

        if (!personal) {
            return res.status(404).json({
                message: 'Personal not found'
            });
        }

        // Update Personal
        await personal.update({
            name,
            AssignmentId,
            nip,
            pangkat,
            golongan,
            startDate,
            endDate,
            notes
        });

        // Hapus Cost lama
        await PersonalCost.destroy({
            where: {
                PersonalId: id
            }
        });

        // Buat Cost baru
        await savePersonalCosts(
            id,
            AssignmentId,
            costs
        );

        // Hapus Follower lama
        await PersonalFollower.destroy({
            where: {
                PersonalId: id
            }
        });

        // Buat Follower baru
        await savePersonalFollowers(
            id,
            followers
        );

        res.status(200).json({
            message: 'Personal updated successfully',
            data: personal
        });

    } catch (error) {
        console.error(error);

        res.status(500).json({
            message: error.message || 'Internal Server Error'
        });
    }
};

exports.deletePerson = async (req, res) => {
    try {
        const { id } = req.params;

        // 1. Cari Personal
        const personal = await Personal.findByPk(id);

        if (!personal) {
            return res.status(404).json({
                message: 'Personal not found'
            });
        }

        // 2. Hapus semua PersonalCost
        await PersonalCost.destroy({
            where: {
                PersonalId: id
            }
        });

        // 3. Hapus Personal
        await personal.destroy();

        res.status(200).json({
            message: 'Personal deleted successfully'
        });

    } catch (error) {
        console.error(error);

        res.status(500).json({
            message: 'Internal Server Error'
        });
    }
}

exports.getPeronalCost = async (req, res) => {
    try {
        const { id } = req.params;

        const costs = await PersonalCost.findAll({
            where: {
                PersonalId: id
            }
        });

        res.status(200).json({
            message: 'Personal costs retrieved successfully',
            data: costs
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
        const personals = await Personal.findAll({
            include: [
                {
                    model: Assignment,
                    attributes: {
                        exclude: ['createdAt', 'updatedAt']
                    }
                }, {
                    model: PersonalCost,
                    attributes: {
                        exclude: ['createdAt', 'updatedAt']
                    }
                }
            ]
        });

        // meminimallisir kecemburan yang sering jalan
        if(req.user.role !== 'admin' && req.user.role !== 'super admin' && req.user.role !== 'ppk' && req.user.role !== 'operator') {
            personals = personals.filter(personal => personal.id === req.user.id);
        }
        
        if(req.query.keyword && req.query.keyword !== '') {
            personals = personals.filter(personal => personal.name.toLowerCase().includes(req.query.keyword.toLowerCase()) 
            || personal.nip.toLowerCase().includes(req.query.keyword.toLowerCase()));
        }

        if(req.query )

        res.status(200).json({
            message: 'Personals retrieved successfully',
            data: personals
        });
    } catch (error) {
        console.error(error);
        res.status(500).json({
            message: 'Internal Server Error'
        });
    }
}
// cost
exports.getCost = async (req, res) => {
    try {
        const costs = await Cost.findAll();
        res.status(200).json({
            message: 'Costs retrieved successfully',
            data: costs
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
