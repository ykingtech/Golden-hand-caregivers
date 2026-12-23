const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const { runInNewContext } = require('node:vm');
const { openEmailComposer, pushAnnouncement } = require('../electron/communications-service');

test('bulk KYC reminders count only approved accounts once and respect role filters', () => {
  const html = readFileSync(join(__dirname, '../index.html'), 'utf8');
  const role = { value: 'all' };
  const fields = { querySelectorAll: () => [{ value: 'phone' }, { value: 'nvqCertificateUrl' }] };
  const state = {
    document: { getElementById: id => id === 'comm-role' ? role : fields },
    fixtures: [
      { id: 'staff', role: 'caregiver', kycStatus: 'APPROVED' },
      { id: 'client', role: 'CLIENT', kycStatus: 'APPROVED', phone: '0700000000' },
      { id: 'new-staff', role: 'NURSE', kycStatus: 'PENDING' },
      { id: 'legacy-staff', role: 'NURSE', kycStatus: 'VERIFIED', mobile: '0700000000' },
      { id: 'deleted', role: 'CAREGIVER', kycStatus: 'APPROVED', deleted: true },
    ],
  };
  const script = html.slice(html.indexOf('const nvqLabels ='), html.indexOf('function renderCommunications()'));
  runInNewContext(script + '\ncommunicationUsers = fixtures.map(user => ({ ...user, missing: missingReminderFields(user) })); this.recipients = () => communicationSelection().recipients.map(user => user.id);', state);
  assert.deepEqual([...state.recipients()], ['staff', 'legacy-staff']);
  role.value = 'CAREGIVER';
  assert.deepEqual([...state.recipients()], ['staff']);
  role.value = 'CLIENT';
  assert.deepEqual([...state.recipients()], []);
});

test('email opens a filled compose window even if Windows points mailto to a browser', async () => {
  const launch = [];
  const shell = { openExternal: async url => { launch.push(url); } };
  const app = { getApplicationNameForProtocol: () => 'Google Chrome' };
  await openEmailComposer({ app, shell }, 'care+office@example.com');
  assert.equal(launch[0], 'https://mail.google.com/mail/?view=cm&fs=1&to=care%2Boffice%40example.com');
  app.getApplicationNameForProtocol = () => 'Outlook';
  await openEmailComposer({ app, shell }, 'care@example.com');
  assert.equal(launch[1], 'mailto:care@example.com');
  await assert.rejects(openEmailComposer({ app, shell }, 'care@example.com?bcc=elsewhere@example.com'));
});

test('critical push uses only unique active matching role devices', async () => {
  const docs = [
    { role: 'NURSE', fcmToken: 'first' },
    { role: 'nurse', fcmToken: ' first ' },
    { role: 'NURSE', fcmToken: 'deleted', isDeleted: true },
    { role: 'CLIENT', fcmToken: 'other-role' },
    { role: 'NURSE' },
  ].map(data => ({ data: () => data }));
  const item = {
    createdBy: 'admin', action: 'DISMISS', title: 'Critical · Update', message: 'Maintenance',
    expiresAt: { toMillis: () => Date.now() + 60000 }, priority: 'CRITICAL',
  };
  const announcement = { data: () => item };
  const db = { collection: name => name === 'users'
    ? { select: () => ({ get: async () => ({ docs }) }) }
    : { doc: () => ({ collection: () => ({ doc: () => ({ get: async () => announcement }) }) }) } };
  const messages = [];
  const messaging = { sendEachForMulticast: async message => {
    messages.push(message);
    return { successCount: 1, failureCount: 0 };
  } };
  const params = { db, messaging, administrator: { uid: 'admin' }, audience: 'role_NURSE', messageId: '0123456789ABCDEFGHIJ' };
  assert.deepEqual(await pushAnnouncement(params), { sent: 1, failed: 0 });
  assert.deepEqual(messages[0].tokens, ['first']);
  assert.equal(messages[0].android.priority, 'high');
  await assert.rejects(pushAnnouncement({ ...params, audience: 'user_other' }));
  await assert.rejects(pushAnnouncement({ ...params, administrator: { uid: 'other' } }));
});
