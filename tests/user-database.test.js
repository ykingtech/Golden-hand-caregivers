const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const { runInNewContext } = require('node:vm');

const dashboard = readFileSync(join(__dirname, '../index.html'), 'utf8');

function makeUserDatabase() {
  const table = { innerHTML: '' };
  const registrations = [];
  const timeouts = new Map();
  let nextTimer = 0;
  const globals = {
    console: { error() {} },
    window: {
      currentAdminAccess: { role: 'SUPER_ADMIN' },
      currentUserFilter: 'CAREGIVER',
      currentGenderFilter: 'ALL',
      allBookingsMap: {},
      loadAuthCreationTimesForProfiles() {},
      renderSupplierCaregiverPicker() {},
    },
    document: { getElementById: id => id === 'all-users-table-body' ? table : {} },
    lucide: { createIcons() {} },
    escapeOps: String,
    isApprovedStaff: () => false,
    formatAccountCreated: () => 'Not available',
    renderOperations() {},
    db: {},
    collection: () => ({}),
    onSnapshot(_query, _options, receive, fail) {
      const registration = { receive, fail, stopped: false };
      registrations.push(registration);
      return () => { registration.stopped = true; };
    },
    setTimeout(callback) {
      timeouts.set(++nextTimer, callback);
      return nextTimer;
    },
    clearTimeout: id => timeouts.delete(id),
  };
  runInNewContext(
    'let usersUnsubscribe = null; let usersLoadTimer = null;' +
      dashboard.slice(dashboard.indexOf('function isNurseProfile('), dashboard.indexOf('window.deleteManagedUser =')) +
      dashboard.slice(dashboard.indexOf('function stopUserDatabaseListener('), dashboard.indexOf('window.loadAuthCreationTimesForProfiles =')),
    globals,
  );
  globals.window.loadAllUsers();
  return { table, registrations, timeouts, retry: globals.window.loadAllUsers };
}

function snapshot(records, fromCache = false) {
  return {
    empty: records.length === 0,
    metadata: { fromCache },
    forEach: callback => records.forEach(record => callback({ id: record.id, data: () => record })),
  };
}

test('legacy Firestore field types do not block the User Database', () => {
  const { table, registrations } = makeUserDatabase();
  registrations[0].receive(snapshot([
    { id: 'legacy-staff', role: 'CAREGIVER', name: 'Legacy staff', categories: {}, gender: 2 },
    { id: 'normal-staff', role: 'CAREGIVER', name: 'Other staff', categories: ['Caregiver'], gender: 'Female' },
  ]));
  assert.match(table.innerHTML, /Legacy staff/);
  assert.match(table.innerHTML, /Other staff/);
});

test('User Database handles slow, empty and denied reads and can retry', () => {
  const { table, registrations, timeouts, retry } = makeUserDatabase();
  registrations[0].receive(snapshot([], true));
  assert.match(table.innerHTML, /Loading data/);
  [...timeouts.values()][0]();
  assert.match(table.innerHTML, /taking longer/);
  registrations[0].receive(snapshot([]));
  assert.match(table.innerHTML, /No available staff/);
  retry();
  assert.equal(registrations[0].stopped, true);
  registrations[1].fail({ code: 'permission-denied' });
  assert.match(table.innerHTML, /authorized admin account/);
});
