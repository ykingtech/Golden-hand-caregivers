const roles = new Set(['CLIENT', 'CAREGIVER', 'NURSE']);

function emailComposeUrls(value) {
  const address = typeof value === 'string' ? value.trim() : '';
  if (!/^[^\s@,;:?&#]+@[^\s@,;:?&#]+\.[^\s@,;:?&#]+$/.test(address) || address.length > 254) {
    throw new Error('This account does not have a valid email address.');
  }
  const email = encodeURIComponent(address);
  return {
    mailto: 'mailto:' + email.replace('%40', '@'),
    web: 'https://mail.google.com/mail/?view=cm&fs=1&to=' + email,
  };
}

async function openEmailComposer({ shell, app }, email) {
  const urls = emailComposeUrls(email);
  try {
    const name = app.getApplicationNameForProtocol(urls.mailto);
    if (name && !/chrome|edge|firefox|brave|opera|browser/i.test(name)) {
      await shell.openExternal(urls.mailto);
      return;
    }
  } catch (_) {
    // Windows can have no registered mail application.
  }
  await shell.openExternal(urls.web);
}

async function pushAnnouncement({ db, messaging, administrator, audience, messageId }) {
  const role = typeof audience === 'string' && audience.startsWith('role_') ? audience.slice(5) : '';
  if ((audience !== 'all' && !roles.has(role)) || typeof messageId !== 'string' || !/^[A-Za-z0-9]{20}$/.test(messageId)) {
    throw new Error('Select a valid announcement.');
  }
  const announcement = await db.collection('app_announcements').doc(audience).collection('messages').doc(messageId).get();
  const item = announcement.data();
  if (!item || item.createdBy !== administrator.uid || item.action !== 'DISMISS' ||
      !(item.expiresAt?.toMillis() > Date.now()) || typeof item.title !== 'string' ||
      typeof item.message !== 'string' || !item.title.trim() || !item.message.trim() ||
      item.title.length > 111 || item.message.length > 1000) {
    throw new Error('The announcement is unavailable for push delivery.');
  }
  const users = await db.collection('users').select('role', 'fcmToken', 'isDeleted', 'accountDeletionPending').get();
  const tokens = new Set();
  for (const user of users.docs) {
    const data = user.data();
    if (data.isDeleted === true || data.accountDeletionPending === true) continue;
    const rawRole = String(data.role ?? '').trim().toUpperCase();
    const userRole = roles.has(rawRole) ? rawRole : 'CLIENT';
    if (role && role !== userRole) continue;
    if (typeof data.fcmToken === 'string' && data.fcmToken.trim()) tokens.add(data.fcmToken.trim());
  }
  const devices = [...tokens];
  const critical = item.priority === 'CRITICAL';
  let sent = 0;
  let failed = 0;
  for (let start = 0; start < devices.length; start += 500) {
    const batch = devices.slice(start, start + 500);
    try {
      const result = await messaging.sendEachForMulticast({
        tokens: batch,
        notification: { title: item.title, body: item.message },
        data: { type: 'announcement', announcementId: messageId, priority: critical ? 'CRITICAL' : 'NORMAL' },
        android: { priority: critical ? 'high' : 'normal' },
        apns: { headers: { 'apns-priority': '10' } },
      });
      sent += result.successCount;
      failed += result.failureCount;
    } catch (_) {
      failed += batch.length;
    }
  }
  return { sent, failed };
}

module.exports = { emailComposeUrls, openEmailComposer, pushAnnouncement };
