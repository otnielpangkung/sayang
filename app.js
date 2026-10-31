const express = require('express');
const cors = require('cors');
const morgan = require('morgan');
const router = require('./router');
const app = express();
const port = process.env.PORT || 3001;

app.use(morgan('combined'));
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.get('/', (req, res) => res.send('Masuk Employee Travel'));
app.use('/', router);

if (require.main === module) {
    app.listen(port, () => console.log(`Server listening at http://localhost:${port}`));
}

module.exports = app;
