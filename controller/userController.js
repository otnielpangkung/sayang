const { list, search } = require('../services/pagination');
const { User, Division, Role } = require('../models');
const { bcryptPass, cekPass } = require('../helper/bcrypt');
const { tokenGenerate } = require('../helper/token');
const { effectivePermissions, isTataUsaha } = require('../services/permissions');

const userDetails = {
  include: [{ model: Division, attributes: ['name'] }, { model: Role, attributes: ['code'] }],
  attributes: { exclude: ['password', 'createdAt', 'updatedAt', 'roleId'] }
};

function serializeUser(user) {
  const { Role: role, ...details } = user.get({ plain: true });
  return { ...details, role: role.code };
}

// user
exports.login = async (req, res) => {
  try {
    const { username, password } = req.body;
    if (!username || !password) {
      return res.status(400).json({ message: 'Username dan password diperlukan' });
    }

    const data = await User.findOne({
      where: { username },
      include: [{ model: Role, attributes: ['code'] }, { model: Division, attributes: ['name'] }]
    });
    if (!data) {
      return res.status(401).json({ message: 'Username tidak ditemukan' });
    }
    const isPasswordValid = cekPass(password, data.password);
    if (!isPasswordValid) {
      return res.status(401).json({ message: 'Password salah' });
    }
    const role = data.Role?.code;
    if (!role) {
      return res.status(403).json({ message: 'Role tidak dikenali' });
    }
    if (role === 'verifikator' && !isTataUsaha(data.Division?.name)) {
      return res.status(403).json({ message: 'Verifikator hanya dapat ditempatkan di Tata Usaha' });
    }
    const user = {
      id: data.id,
      username: data.username,
      role,
      DivisionId: data.DivisionId
    };
    const access_token = tokenGenerate(user);
    res.status(200).json({ message: 'Login berhasil', role, access_token, username: data.username, DivisionId: data.DivisionId });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Terjadi kesalahan server' });
  }
};

exports.addUser = async (req, res) => {
  try {
    const { username, password, role, DivisionId, nip, pangkat, golongan, name } = req.body;
    if (!username || typeof password !== 'string' || !password || !role) {
      return res.status(400).json({ message: 'Username, password, dan role diperlukan' });
    }
    const settings = typeof role === 'string' && await Role.findOne({ where: { code: role } });
    if (!settings) {
      return res.status(400).json({ message: 'Role tidak dikenali' });
    }

    if (req.user.role !== 'superAdmin' &&
        effectivePermissions(settings.code, settings.permissions).some(permission => !req.permissions.has(permission))) {
      return res.status(403).json({ message: 'Anda hanya dapat membuat akun dengan izin yang Anda miliki' });
    }

    if (settings.code === 'operator' || settings.code === 'verifikator') {
      const divisionId = Number(DivisionId);
      const division = Number.isSafeInteger(divisionId) && divisionId > 0 && await Division.findByPk(divisionId);
      if (!division || (settings.code === 'verifikator' && !isTataUsaha(division.name))) {
        const message = settings.code === 'verifikator'
          ? 'Verifikator hanya dapat ditempatkan di Tata Usaha'
          : 'Operator wajib memiliki bidang yang valid';
        return res.status(400).json({ message });
      }
    }

    const existingUser = await User.findOne({ where: { username } });
    if (existingUser) {
      return res.status(409).json({ message: 'Username sudah ada' });
    }

    const newUser = await User.create({ DivisionId, username, password: bcryptPass(password), roleId: settings.id, nip, pangkat, golongan, name });
    res.status(201).json({ message: 'User berhasil ditambahkan', user: { id: newUser.id, username: newUser.username, role: settings.code } });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Terjadi kesalahan server' });
  }
};

exports.getAllUsers = async (req, res) => {
  try {
    const { rows: users, pagination } = await list(User, req.query, {
      ...userDetails,
      where: search(req.query.keyword, ['User.id', 'User.name', 'User.username', 'Role.code', 'Division.name']),
      order: [['id', 'ASC']]
    });
    res.status(200).json({ users: users.map(serializeUser), pagination });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Terjadi kesalahan server' });
  }
};

exports.getPpkOptions = async (req, res, next) => {
  try {
    const data = await User.findAll({
      attributes: ['id', 'name'],
      include: [{ model: Role, attributes: [], where: { code: 'ppk' } }],
      order: [['name', 'ASC'], ['id', 'ASC']]
    });
    return res.status(200).json({ data });
  } catch (error) {
    next(error);
  }
};

exports.getOneUser = async (req, res) => {
  try {
    const { id } = req.params;
    const user = await User.findByPk(id, userDetails);
    if (!user) {
      return res.status(404).json({ message: 'User tidak ditemukan' });
    }
    res.status(200).json({ user: serializeUser(user) });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Terjadi kesalahan server' });
  }
}

// division
exports.getAllDivision = async (req, res) => {
  try {
    const { rows: divisions, pagination } = await list(Division, req.query, {
      where: search(req.query.keyword, ['Division.id', 'Division.name']),
      order: [['id', 'ASC']]
    });
    res.status(200).json({ divisions, pagination });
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

exports.changePassword = async (req, res) => {
  const { currentPassword, newPassword } = req.body || {};
  if (typeof currentPassword !== 'string' || !currentPassword) {
    return res.status(400).json({ message: 'Kata sandi saat ini wajib diisi.' });
  }
  if (typeof newPassword !== 'string' || newPassword.trim().length < 8 || Buffer.byteLength(newPassword, 'utf8') > 72) {
    return res.status(400).json({ message: 'Kata sandi baru harus minimal 8 karakter dan maksimal 72 byte.' });
  }

  const user = await User.findByPk(req.user.id, { attributes: ['id', 'password'] });
  if (!user || !cekPass(currentPassword, user.password)) {
    return res.status(400).json({ message: 'Kata sandi saat ini salah.' });
  }
  if (cekPass(newPassword, user.password)) {
    return res.status(400).json({ message: 'Gunakan kata sandi baru yang berbeda.' });
  }

  const [updated] = await User.update({ password: bcryptPass(newPassword) }, {
    where: { id: user.id, password: user.password }
  });
  if (!updated) return res.status(409).json({ message: 'Kata sandi sudah berubah. Coba lagi.' });
  return res.json({ message: 'Kata sandi berhasil diubah.' });
};
