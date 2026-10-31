const { User,Division } = require('../models');
const { bcryptPass, cekPass } = require('../helper/bcrypt');
const { tokenGenerate } = require('../helper/token');

// user
exports.login = async (req, res) => {
  try {

    console.log(req.body,"-----------");
    
    const { username, password } = req.body;
    if (!username || !password) {
      return res.status(400).json({ message: 'Username dan password diperlukan' });
    }

    const data = await User.findOne({ where: { username } });
    if (!data) {
      return res.status(401).json({ message: 'Username tidak ditemukan' });
    }
    // console.log("1");
    
    const isPasswordValid = cekPass(password, data.password);
    if (!isPasswordValid) {
      return res.status(401).json({ message: 'Password salah' });
    }
    // console.log("2");
    let user =  {
      id: data.id,
      username: data.username,
      role: data.role,
      DivisionId: data.DivisionId
    }
    // console.log("3", user);
    
    const access_token = tokenGenerate(user);
    // console.log('4',access_token);
    
    res.status(200).json({ message: 'Login berhasil',role: data.role, access_token, username: data.username, DivisionId: data.DivisionId }, console.log("Login Berhasil"));
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Terjadi kesalahan server' });
  }
};

exports.addUser = async (req, res) => {
  try {
    const { username, password, role, DivisionId, nip, pangkat, golongan, name } = req.body;
    if (!username || !password || !role) {
      return res.status(400).json({ message: 'Username, password, dan role diperlukan' });
    }

    const existingUser = await User.findOne({ where: { username } });
    if (existingUser) {
      return res.status(409).json({ message: 'Username sudah ada' });
    }

    const newUser = await User.create({ DivisionId, username, password, role, nip, pangkat, golongan, name });
    res.status(201).json({ message: 'User berhasil ditambahkan', user: { id: newUser.id, username: newUser.username, role: newUser.role } });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Terjadi kesalahan server' });
  }
};

exports.getAllUsers = async (req, res) => {
  try {
    const users = await User.findAll({
      include: {
        model: Division,
        attributes: ['name'],
      },
    }, {
      attributes: { exclude: ['password', 'createdAt', 'updatedAt'] }
    });
    res.status(200).json({ users });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Terjadi kesalahan server' });
  }
};

exports.getOneUser = async (req, res) => {
  try {
    const { id } = req.params;
    const user = await User.findByPk(id, {
      include: {
        model: Division,
        attributes: ['name'],
      },
    }, {
      attributes: { exclude: ['password', 'createdAt', 'updatedAt'] }
    });
    if (!user) {
      return res.status(404).json({ message: 'User tidak ditemukan' });
    }
    res.status(200).json({ user });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Terjadi kesalahan server' });
  }
}

// division
exports.getAllDivision = async (req, res) => {
  try {
    const divisions = await Division.findAll();
    res.status(200).json({ divisions });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Terjadi kesalahan server' });
  }
}

exports.addDivision = async (req, res) => {
  try {
    const { name } = req.body;
    const newDivision = await Division.create({ name });
    res.status(201).json({ message: 'Division berhasil ditambahkan', division: { id: newDivision.id, name: newDivision.name } });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Terjadi kesalahan server' });
  }
}

exports.updateDivision = async (req, res) => {
  try {
    const { id } = req.params;
    const { name } = req.body;
    let division = await Division.findByPk(id);
    if (!division) {
      return res.status(404).json({ message: 'Division tidak ditemukan' });
    }
    division.name = name;
    await division.save();
    res.status(200).json({ message: 'Division berhasil diperbarui', division: { id: division.id, name: division.name } });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Terjadi kesalahan server' });
  }
}
exports.deleteDivision = async (req, res) => {
  try {
    const { id } = req.params;
    let division = await Division.findByPk(id);
    if (!division) {
      return res.status(404).json({ message: 'Division tidak ditemukan' });
    }
    await division.destroy();
    res.status(200).json({ message: 'Division berhasil dihapus' });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Terjadi kesalahan server' });
  }
}