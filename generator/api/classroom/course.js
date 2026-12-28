const {open, getCookie, cookie} = require('../_session');
const files = x => (x.materials || []).map(m => m.driveFile?.driveFile || m.link || m.youtubeVideo || m.form).filter(Boolean)
  .map(f => ({title: f.title || f.url || 'Attachment', url: f.alternateLink || f.url || f.formUrl})).filter(f => /^https:/.test(f.url));
module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const session = open(getCookie(req, 'g_session') || ''), id = String(req.query.id || '');
    if (!session) return res.status(401).json({error: 'Not connected.'});
    if (!/^\d+$/.test(id)) return res.status(400).json({error: 'Bad class id.'});
    const list = async (path, key) => {   // null = Google refused this part
      const r = await fetch(`https://classroom.googleapis.com/v1/courses/${id}/${path}?pageSize=20&orderBy=updateTime%20desc`, {headers: {authorization: 'Bearer ' + session.token}});
      if (r.status === 401) throw Object.assign(new Error('Not connected.'), {status: 401});
      if (!r.ok) return null;
      return ((await r.json())[key] || []).map(x => ({title: x.title || '', text: x.text || x.description || '', time: x.updateTime, dueDate: x.dueDate, files: files(x)}));
    };
    if (req.query.only === 'work') return res.json({work: await list('courseWork', 'courseWork') || []});
    const [work, announcements, materials] = await Promise.all([list('courseWork', 'courseWork'), list('announcements', 'announcements'), list('courseWorkMaterials', 'courseWorkMaterial')]);
    res.json({work, announcements, materials});
  } catch (e) {
    console.error(e);
    if (e.status === 401) res.setHeader('Set-Cookie', cookie('g_session', '', 0));
    res.status(e.status || 500).json({error: e.status ? e.message : 'Server error.'});
  }
};
