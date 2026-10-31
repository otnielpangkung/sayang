const jwt = require("jsonwebtoken")

function tokenGenerate(user) {
    var token = jwt.sign(user, "apotek ku yang mantapz")
    return token
}

function cekToken(token) {
    return jwt.verify(token, "apotek ku yang mantapz")
}

module.exports = { tokenGenerate, cekToken }