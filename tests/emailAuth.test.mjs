import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EMAIL_ALREADY_USED_MESSAGE,
  GENERIC_LOGIN_ERROR,
  HELLO_EMAIL,
  approveApplication,
  approveDirectDoctor,
  changeDoctorPassword,
  findPatientByEmail,
  getDoctorProfileOverride,
  listMail,
  loginDoctorAccount,
  loginPatientAccount,
  registerPatient,
  saveDoctorProfileLocal,
  submitApplication,
} from '../src/lib/doctorRegistry.js';
const originalFetch = globalThis.fetch;

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: (key) => map.delete(key),
    clear: () => map.clear(),
  };
}

function installMockWindow() {
  delete globalThis.document;
  globalThis.fetch = originalFetch;
  const listeners = new Map();
  const storage = createMemoryStorage();
  globalThis.window = {
    localStorage: storage,
    addEventListener: (type, fn) => {
      const list = listeners.get(type) || [];
      listeners.set(type, [...list, fn]);
    },
    removeEventListener: (type, fn) => {
      const list = listeners.get(type) || [];
      listeners.set(type, list.filter((item) => item !== fn));
    },
    dispatchEvent: (event) => {
      const list = listeners.get(event.type) || [];
      for (const fn of list) fn(event);
    },
  };
  globalThis.Event = class MockEvent {
    constructor(type) {
      this.type = type;
    }
  };
}

function mockSessionLogin(accounts) {
  globalThis.document = { cookie: 'nayacura_csrf=test-token' };
  globalThis.fetch = async (_url, options) => {
    const body = JSON.parse(options.body);
    const account = accounts.find(item => item.email === (body.email || body.identifier) && item.password === body.password);
    if (!account) return new Response(JSON.stringify({ message: GENERIC_LOGIN_ERROR }), { status: 401 });
    const { password: _password, ...user } = account;
    return new Response(JSON.stringify({ user: { ...user, role: user.role.toUpperCase() }, account: user }), { status: 200 });
  };
}

test('patient email registration sends welcome mail from hello@nayacura.com without phone number', () => {
  installMockWindow();

  const { patient, welcomeMail } = registerPatient({
    name: 'Karthik S.',
    email: 'karthik@example.com',
    password: 'Password123',
  });

  assert.equal(patient.email, 'karthik@example.com');
  assert.equal(patient.phone, undefined);
  assert.equal(welcomeMail.from, HELLO_EMAIL);
  assert.equal(welcomeMail.to, 'karthik@example.com');
  assert.match(welcomeMail.subject, /Welcome to Nayacura/i);
  assert.equal(findPatientByEmail('karthik@example.com')?.id, patient.id);
});

test('doctor registration sends welcome mail and admin approval sends email & password credentials from hello@nayacura.com', () => {
  installMockWindow();

  const app = submitApplication({
    fullName: 'Dr. Maya Sharma',
    email: 'maya.sharma@hospital.org',
    city: 'Chennai',
    languages: 'English, Tamil',
    specialty: 'Clinical Sexology',
    qualification: 'MBBS, MD',
    university: 'Madras Medical College',
    graduationYear: '2018',
    experience: '8',
    council: 'TNMC',
    regNo: 'TNMC-88120',
    certificateName: 'cert.pdf',
  });

  const welcomeMail = listMail().find((m) => m.to === 'maya.sharma@hospital.org' && m.type === 'doctor-welcome');
  assert.ok(welcomeMail);
  assert.equal(welcomeMail.from, HELLO_EMAIL);

  const approved = approveApplication(app.id);
  assert.equal(approved.account.email, 'maya.sharma@hospital.org');
  assert.ok(approved.account.password.startsWith('Naya@'));

  const credMail = approved.mails.find((m) => m.type === 'credentials');
  assert.ok(credMail);
  assert.equal(credMail.from, HELLO_EMAIL);
  assert.equal(credMail.to, 'maya.sharma@hospital.org');
  assert.ok(credMail.body.includes(approved.account.email));
  assert.ok(credMail.body.includes(approved.account.password));

  const direct = approveDirectDoctor({
    id: 'DOC-REQ-1082',
    name: 'Dr. K. Annamalai',
    email: 'dr.annamalai@medtrust.org',
    regNo: 'TN-MED-84920',
    council: 'TNMC',
    specialty: 'Clinical Andrologist',
  });
  assert.equal(direct.account.email, 'dr.annamalai@medtrust.org');
  assert.equal(direct.mails[1].from, HELLO_EMAIL);
  assert.ok(direct.mails[1].body.includes(direct.account.password));
});

test('rejects already registered, cross-role, and reserved emails with an already-used error', () => {
  installMockWindow();

  registerPatient({
    name: 'First Patient',
    email: 'Repeat.User@Example.com',
    password: 'Password123',
  });

  assert.throws(
    () =>
      registerPatient({
        name: 'Second Patient',
        email: 'repeat.user@example.com',
        password: 'Password456',
      }),
    (err) => err?.message === EMAIL_ALREADY_USED_MESSAGE && /already used/i.test(err.message),
  );

  assert.throws(
    () =>
      registerPatient({
        name: 'Doctor Overlap',
        email: 'dr.arvind@nayacura.clinic',
        password: 'Password123',
      }),
    /already used/i,
  );

  submitApplication({
    fullName: 'Dr. Priya Nair',
    email: 'priya.nair@clinic.org',
    city: 'Chennai',
    languages: 'English, Tamil',
    specialty: 'Clinical Sexology',
    qualification: 'MBBS, MD',
    university: 'Madras Medical College',
    graduationYear: '2016',
    experience: '10',
    council: 'TNMC',
    regNo: 'TNMC-99110',
    certificateName: 'cert.pdf',
  });

  assert.throws(
    () =>
      submitApplication({
        fullName: 'Dr. Priya Duplicate',
        email: 'PRIYA.NAIR@clinic.org',
        city: 'Chennai',
        languages: 'English',
        specialty: 'Clinical Sexology',
        qualification: 'MBBS, MD',
        university: 'Madras Medical College',
        graduationYear: '2016',
        experience: '10',
        council: 'TNMC',
        regNo: 'TNMC-99110',
        certificateName: 'cert.pdf',
      }),
    /already used/i,
  );
});

test('clinician profile/photo edits persist and password changes update login verification', async () => {
  installMockWindow();

  const { account } = approveDirectDoctor({
    id: 'DOC-REQ-2099',
    name: 'Dr. Meera Test',
    email: 'meera.test@clinic.org',
    regNo: 'TN-MED-2099',
    council: 'TNMC',
    specialty: 'Clinical Sexologist',
  });

  saveDoctorProfileLocal({
    id: account.id,
    email: account.email,
    name: 'Dr. Meera Updated',
    clinic: 'Nayacura Women & Intimate Wellness Clinic',
    photoUrl: 'data:image/jpeg;base64,ZmFrZQ==',
  });

  const saved = getDoctorProfileOverride(account.email, 'Dr. Meera Updated');
  assert.equal(saved?.clinic, 'Nayacura Women & Intimate Wellness Clinic');
  assert.equal(saved?.photoUrl, 'data:image/jpeg;base64,ZmFrZQ==');

  const wrongPw = await changeDoctorPassword({
    id: account.id,
    email: account.email,
    currentPassword: 'WrongPassword',
    newPassword: 'Updated@999',
  });
  assert.equal(wrongPw.ok, false);
  assert.match(wrongPw.message, /incorrect/i);

  const okPw = await changeDoctorPassword({
    id: account.id,
    email: account.email,
    currentPassword: account.password,
    newPassword: 'Updated@999',
  });
  assert.equal(okPw.ok, true);

  const oldLogin = await loginDoctorAccount(account.email, account.password);
  assert.equal(oldLogin.status, 'invalid_credentials');
  assert.equal(oldLogin.message, GENERIC_LOGIN_ERROR);

  const missingLogin = await loginDoctorAccount('unknown.doctor@clinic.org', 'SomePassword123');
  assert.equal(missingLogin.status, 'invalid_credentials');
  assert.equal(missingLogin.message, GENERIC_LOGIN_ERROR);

  submitApplication({
    fullName: 'Dr. Pending Clinician',
    email: 'pending.doc@clinic.org',
    city: 'Chennai',
    languages: 'English',
    specialty: 'Clinical Sexology',
    qualification: 'MBBS',
    experience: '4',
    council: 'TNMC',
    regNo: 'TNMC-44001',
  });
  const pendingLogin = await loginDoctorAccount('pending.doc@clinic.org', 'AnyPassword123');
  assert.equal(pendingLogin.status, 'invalid_credentials');
  assert.equal(pendingLogin.message, GENERIC_LOGIN_ERROR);

  mockSessionLogin([{ ...account, password: 'Updated@999', role: 'doctor' }]);
  const newLogin = await loginDoctorAccount(account.email, 'Updated@999');
  assert.equal(newLogin.status, 'ok');
  assert.equal(newLogin.account.name, 'Dr. Meera Updated');
  assert.equal(newLogin.account.photoUrl, 'data:image/jpeg;base64,ZmFrZQ==');
});

test('patient login returns identical generic error for wrong password and unknown email', async () => {
  installMockWindow();

  registerPatient({
    name: 'Ananya R.',
    email: 'ananya@example.com',
    password: 'SecretPassword1',
  });
  mockSessionLogin([{ id: 'server-patient', name: 'Ananya R.', email: 'ananya@example.com', password: 'SecretPassword1', role: 'patient' }]);

  const ok = await loginPatientAccount('ananya@example.com', 'SecretPassword1');
  assert.equal(ok.status, 'ok');
  assert.equal(ok.user.email, 'ananya@example.com');

  const wrongPw = await loginPatientAccount('ananya@example.com', 'WrongPassword9');
  assert.equal(wrongPw.status, 'invalid_credentials');
  assert.equal(wrongPw.message, GENERIC_LOGIN_ERROR);

  const missingEmail = await loginPatientAccount('not.registered@example.com', 'WrongPassword9');
  assert.equal(missingEmail.status, 'invalid_credentials');
  assert.equal(missingEmail.message, GENERIC_LOGIN_ERROR);
});

test('matching browser-only credentials cannot authenticate without the server', async () => {
  installMockWindow();
  const { patient } = registerPatient({ name: 'Local Only', email: 'local-only@example.com', password: 'Password123' });
  const result = await loginPatientAccount(patient.email, patient.password);
  assert.equal(result.status, 'invalid_credentials');
});
