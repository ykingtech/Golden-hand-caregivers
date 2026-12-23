# Golden-hand-caregivers

## Admin updates and app popups

The Windows admin app checks GitHub Releases for stable updates. The existing release workflow builds and publishes the installer and update metadata when a `v` tag matching `package.json` is pushed. Publishing a stable release makes it available to installed admin apps.

For app popups, deploy the Firestore rules from this repository and release the companion Flutter build that reads `app_announcements`. Test delivery to a single test account before sending to a role. Recipients dismiss each popup once per installation, and the app stops showing it after the 30-day expiration.

Use **User Database → Send app popup** for a role or all users. Open a user's **View Details → Send app popup** for an individual. When an approved profile has missing phone or NVQ data, the individual popup can link to the missing-details form. The form saves those details to the account and retains its approval.
