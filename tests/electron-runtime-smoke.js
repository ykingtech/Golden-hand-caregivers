const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const wait = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));
const resultPath = process.env.GOLDEN_HAND_SMOKE_RESULT;
app.setPath('userData', path.join(os.tmpdir(), 'golden-hand-admin-smoke'));
app.disableHardwareAcceleration();

function finish(exitCode, payload) {
  if (resultPath) fs.writeFileSync(resultPath, JSON.stringify(payload, null, 2));
  app.exit(exitCode);
}

app.whenReady().then(async () => {
  const window = new BrowserWindow({
    show: false,
    webPreferences: {
      preload: path.join(__dirname, '..', 'electron', 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  try {
    await window.loadFile(path.join(__dirname, '..', 'index.html'));
    await wait(5000);
    const result = await window.webContents.executeJavaScript(`(() => {
      renderDesktopUpdateStatus({
        currentVersion: '1.0.6',
        status: 'downloading',
        percent: 37,
        message: 'Runtime updater test'
      });
      document.getElementById('kyc-status-filter').value = 'PENDING';
      window.allKycApplications = [
        { id: 'older-user', name: 'Older Applicant', role: 'CLIENT', kycStatus: 'PENDING', kycSubmittedAt: Date.now() - 86400000, nicFrontUrl: 'data:image/png;base64,AAAA' },
        { id: 'newer-user', name: 'Newest Applicant', role: 'CAREGIVER', kycStatus: 'PENDING', kycSubmittedAt: Date.now(), nicFrontUrl: 'data:image/png;base64,AAAA' }
      ].sort((first, second) => kycSubmissionMillis(second) - kycSubmissionMillis(first));
      renderKycApplications();
      document.getElementById('comm-ann-tab').click();
      const timing = document.getElementById('comm-timing');
      timing.value = 'scheduled';
      timing.dispatchEvent(new Event('change', { bubbles: true }));
      return {
        title: document.title,
        updaterPanel: Boolean(document.getElementById('desktop-update-status')),
        updaterText: document.getElementById('desktop-update-status')?.textContent,
        updaterProgress: document.getElementById('desktop-update-progress')?.style.width,
        checkDisabled: document.getElementById('desktop-check-update')?.disabled,
        draggableTabs: document.querySelectorAll('aside nav ul > li[draggable=true]').length,
        liveSummary: Boolean(document.getElementById('ops-job-list')),
        callCenterFullscreen: typeof toggleCallCenterFullscreen,
        mapFullscreen: typeof toggleMapFullscreen,
        accountCreated: Boolean(document.getElementById('modal-account-created')),
        updateBridge: Boolean(window.goldenHandAdmin?.checkForUpdates),
        manualAssignmentsSection: Boolean(document.getElementById('section-manualjobs')),
        manualAssignmentModal: Boolean(document.getElementById('manual-assignment-modal')),
        manualStaffPicker: Boolean(document.getElementById('manual-staff-picker-banner')),
        manualStaffSelector: typeof selectManualStaff,
        manualAssignmentLoader: typeof loadManualAssignments,
        manualAssignmentSaver: typeof saveManualAssignment,
        releaseNotesPopup: typeof showPendingDesktopReleaseNotes,
        approvedStaffHelper: typeof isApprovedStaff,
        registrationFeeRemoved: !document.getElementById('setting-reg-fee') && !document.body.textContent.includes('PENDING FEE'),
        companyBankSettings: Boolean(document.getElementById('setting-company-account-number')),
        supplierAccessPanel: Boolean(document.getElementById('dashboard-access-management')),
        supplierUserSaver: typeof saveDashboardUserAccount,
        supplierCaregiverPicker: typeof renderSupplierCaregiverPicker,
        secureDocumentBridge: typeof window.goldenHandAdmin?.fetchSecureDocument,
        kycDashboard: Boolean(document.getElementById('kyc-stat-pending') && document.getElementById('kyc-search')),
        kycRenderer: typeof renderKycApplications,
        professionalViewer: typeof openDocumentViewer,
        viewerRetry: typeof retryViewerDocument,
        newestKycFirst: document.querySelector('#pending-table-body tr')?.textContent.includes('Newest Applicant') || false,
        communicationsTab: Boolean(document.getElementById('tab-communications') && document.querySelectorAll('#comm-fields input').length === 6),
        announcementFields: Boolean(document.getElementById('comm-priority') && document.getElementById('comm-push')),
        announcementList: !document.getElementById('comm-live').classList.contains('hidden'),
        announcementStartTime: !document.getElementById('comm-start-field').classList.contains('hidden'),
        announcementScheduleDisablesPush: document.getElementById('comm-push').disabled,
        nvqProfile: Boolean(document.getElementById('modal-nvq-section')),
        composeBridge: typeof window.goldenHandAdmin?.openEmailComposer,
        pushBridge: typeof window.goldenHandAdmin?.pushAnnouncement,
      };
    })()`);

    const expected = {
      communicationsTab: true,
      announcementFields: true,
      announcementList: true,
      announcementStartTime: true,
      announcementScheduleDisablesPush: true,
      nvqProfile: true,
      composeBridge: 'function',
      pushBridge: 'function',
      updaterPanel: true,
      updaterText: 'Runtime updater test',
      updaterProgress: '37%',
      checkDisabled: true,
      liveSummary: true,
      callCenterFullscreen: 'function',
      mapFullscreen: 'function',
      accountCreated: true,
      updateBridge: true,
      manualAssignmentsSection: true,
      manualAssignmentModal: true,
      manualStaffPicker: true,
      manualStaffSelector: 'function',
      manualAssignmentLoader: 'function',
      manualAssignmentSaver: 'function',
      releaseNotesPopup: 'function',
      approvedStaffHelper: 'function',
      registrationFeeRemoved: true,
      companyBankSettings: true,
      supplierAccessPanel: true,
      supplierUserSaver: 'function',
      supplierCaregiverPicker: 'function',
      secureDocumentBridge: 'function',
      kycDashboard: true,
      kycRenderer: 'function',
      professionalViewer: 'function',
      viewerRetry: 'function',
      newestKycFirst: true,
    };
    for (const [key, value] of Object.entries(expected)) {
      if (result[key] !== value) throw new Error(`${key}: expected ${value}, received ${result[key]}`);
    }
    if (result.draggableTabs < 15) throw new Error(`Only ${result.draggableTabs} sidebar tabs became draggable.`);
    finish(0, { ok: true, result });
  } catch (error) {
    finish(1, { ok: false, error: error.stack || error.message || String(error) });
  }
});
