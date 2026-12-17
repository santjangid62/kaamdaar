const base = 'http://127.0.0.1:54137';
const post = async (path, body, token) => {
  const r = await fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: JSON.stringify(body) });
  const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t.slice(0,300); }
  return { status: r.status, j };
};
const t0 = Date.now();
const login = await post('/api/auth', { action: 'qa_verify', phone: '+919000000002', otp: '123456', role: 'provider', platform: 'mobile_app', deviceId: 'test-device-' + Date.now(), deviceName: 'Test Device' });
console.log('login', login.status, Date.now()-t0, 'ms', 'token?', !!login.j.sessionToken, 'err:', login.j.error);
const token = login.j.sessionToken;
if (!token) process.exit(0);
const meR = await fetch(base + '/api/providers/me?phone=' + encodeURIComponent('+919000000002'), { headers: { Authorization: 'Bearer ' + token } });
const meT = await meR.text(); let me; try { me = JSON.parse(meT); } catch { me = meT.slice(0,300); }
console.log('me', meR.status, me.provider && {id:me.provider.id, photo:me.provider.profilePhoto, aadhaar:me.provider.docAadhaar, dl:me.provider.docDrivingLicence, pv:me.provider.docPoliceVerification, addr:me.provider.docAddressProof});
const photoR = await fetch(base + '/api/uploads/upl_seedphoto3');
console.log('photo', photoR.status, photoR.headers.get('content-type'), photoR.headers.get('cache-control'), (await photoR.arrayBuffer()).byteLength);
const docR = await fetch(base + '/api/uploads/upl_seeddoc1', { headers: { Authorization: 'Bearer ' + token } });
console.log('doc', docR.status, docR.headers.get('content-type'), docR.headers.get('cache-control'), (await docR.arrayBuffer()).byteLength);
