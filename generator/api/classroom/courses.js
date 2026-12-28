const {open, getCookie, cookie} = require('../_session');
module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const session = open(getCookie(req, 'g_session') || '');
    if (!session) return res.status(401).json({error: 'Not connected.'});
    const courses = [];
    let pageToken = '';
    do {
      const r = await fetch('https://classroom.googleapis.com/v1/courses?' + new URLSearchParams({courseStates: 'ACTIVE', pageSize: '100', pageToken,
        ...(req.query.role === 'teacher' ? {teacherId: 'me'} : req.query.role === 'student' ? {studentId: 'me'} : {})}),
        {headers: {authorization: 'Bearer ' + session.token}});
      const j = await r.json();
      if (!r.ok) {
        if (r.status === 401) res.setHeader('Set-Cookie', cookie('g_session', '', 0));
        return res.status(r.status).json({error: j.error?.message || 'Google Classroom request failed.'});
      }
      courses.push(...(j.courses || []).map(c => ({id: c.id, name: c.name, section: c.section || '', link: c.alternateLink})));
      pageToken = j.nextPageToken || '';
    } while (pageToken);
    res.json({courses});
  } catch (e) { console.error(e); res.status(500).json({error: 'Server error. Check the Vercel logs.'}); }
};
