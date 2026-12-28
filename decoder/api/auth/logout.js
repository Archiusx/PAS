const {cookie} = require('../_session');
module.exports = (req, res) => {
  if (req.method !== 'POST') return res.status(405).end();
  res.setHeader('Set-Cookie', cookie('g_session', '', 0));
  res.status(204).end();
};
