// Settings page (Settings.vue).
export default {
  nodeQuality: {
    title: 'Node quality criteria',
    help: 'Use the latest N probes. Successful probes at or below the latency limit pass; timeouts remain in the denominator. Smaller samples show their actual pass rate without a formal recommendation. The watermark describes historical performance, not a future guarantee. Defaults: 100 probes, 97%. Saving recalculates ratings without starting probes. Existing custom settings are retained.',
    samples: 'Recent observations',
    delay: 'Passing delay limit (ms)',
    watermark: 'Recommendation watermark',
    requiredPasses:
      'At least {passed} of {count} probes must have latency ≤ {delay}ms. No recommendation until the window is full.',
    samplesError: 'Enter an integer from 1 to 100.',
    delayError: 'Enter an integer from 1 to 60000.',
    percentError: 'The recommendation watermark must be an integer from 1 to 100.',
    defaults: 'Restore defaults',
  },
  versionHistory: {
    title: 'Config version history',
    desc: 'How many historical configurations to keep. Older versions beyond this count are pruned automatically after each save. Range {min}–{max}.',
    versionsToKeep: 'Versions to keep',
  },
  language: {
    title: 'Language',
    desc: 'Choose the interface language.',
  },
  update: {
    title: 'Application update',
    desc: 'Check GitHub for new sing-box-easy releases and update in place. The service restarts automatically when the update finishes.',
    currentVersion: 'Current version',
    latestVersion: 'Latest version',
    upToDate: 'You are on the latest version.',
    devBuild:
      'This is an unversioned build, so it cannot be compared against releases. You can still install any release below.',
    updateAvailable: 'A new version is available.',
    checkAgain: 'Check again',
    checking: 'Checking...',
    update: 'Update',
    updateTo: 'Update to {version}',
    chooseVersion: 'Choose a version',
    latestOption: 'Latest release',
    releaseNotes: 'Release notes',
    prerelease: 'Pre-release',
    current: 'Installed',
    checkFailed: 'Could not reach GitHub: {error}',
    confirmTitle: 'Update sing-box-easy?',
    confirmMessage:
      'This replaces the running binary and the web interface with {version}, then restarts the service. The proxy itself keeps running. Continue?',
    progress: {
      recoveryTitle: 'Updating sing-box-easy',
      completeTitle: 'Update complete',
      updating: 'Updating...',
      preparing: 'Downloading and verifying the package...',
      restarting: 'Restarting the service...',
      waiting: 'Waiting for the server to come back...',
      done: 'Reopening this page…',
      failed: 'Update failed',
    },
    // OpenWrt ipk installs: opkg owns the files, and its prerm stops this very
    // service. The panel prepares the package, then installs it through a
    // helper that outlives it — or hands the operator the command.
    opkg: {
      apkManaged:
        'Managed by apk ({arch}). After downloading and verifying the APK, run the displayed command over SSH.',
      managedAuto:
        'This install is managed by opkg ({arch}). Updating downloads and verifies the right .ipk, installs it and restarts the panel. The proxy itself keeps running.',
      downloadOnly: 'Download only',
      downloadOnlyHint: 'Download and verify the package, then run opkg yourself',
      confirmInstall:
        'This installs {version} with opkg and restarts the panel, so this page will lose contact for a few seconds. The proxy itself keeps running. Continue?',
      installNow: 'Install now',
      orRunThis: 'Or run this over SSH yourself:',
      lastFailedTitle: 'The last install of {version} failed',
      lastFailedNote: 'The previous version was kept and is running. This is what opkg reported:',
      managed:
        'This install is managed by opkg ({arch}). The panel cannot replace its own package — it will download and verify the right .ipk and give you the command to run.',
      prepare: 'Prepare package',
      prepareTo: 'Prepare {version}',
      prepareFailed: 'Failed to prepare the package',
      readyTitle: '{version} downloaded to the router',
      verified: 'checksum verified',
      unverified: 'no checksum published — not verified',
      runThis: 'Run this over SSH:',
      orFromFeed: 'Or upgrade from the configured feed:',
      copied: 'Copied',
      copyFailed: 'Could not copy to the clipboard — select the command manually',
      restartNote:
        'The package manager stops the panel, installs the package and starts it again, so this page will briefly lose contact. Reload once it returns.',
    },
    toast: {
      started: 'Update started',
      startFailed: 'Failed to start the update',
      loadFailed: 'Failed to load version information',
      releasesFailed: 'Failed to load the release list',
    },
    retry: 'Try again',
  },
  githubAuth: {
    anonymousLimit:
      'The anonymous GitHub release quota is exhausted. Releases will refresh after authorization.',
    connect: 'Connect GitHub account',
    setupGuide:
      'Select your OAuth app or register one with New OAuth App. Enable and save Device Flow, then copy the Client ID from the app page.',
    getClientId: 'Get a Client ID on GitHub',
    changeId: 'Change OAuth Client ID',
    publicIdOnly:
      'Enter the public Client ID from your app page. GitHub issues the access token after authorization.',
    manageHint: 'Manage GitHub account for release checks',
    missingReleasesHint: 'No versions listed? Connect GitHub to help with API rate limits.',
    clientIdLabel: 'GitHub OAuth client ID',

    title: 'GitHub account',
    desc: 'Without a connected account, GitHub allows only 60 API requests per hour per IP address, which update checks can exhaust — especially behind a shared network. Signing in raises that to 5000 requests per hour.',
    signIn: 'Sign in with GitHub',
    starting: 'Starting...',
    signOut: 'Disconnect',
    connected: 'Connected to GitHub.',
    connectedAs: 'Connected as {login}.',
    disconnected: 'Not connected. Update checks use anonymous, rate-limited access.',
    rateLimitOk: '5000 requests/hour',
    step1: 'Enter this code on GitHub to authorize this device:',
    copy: 'Copy',
    copied: 'Copied',
    openGitHub: 'Open GitHub',
    waiting: 'Waiting for authorization',
    failed: 'Sign-in did not complete.',
    retry: 'Try again',
    scopeHint:
      'No permissions are requested — the token only lifts the API rate limit for public release lookups. Disconnect at any time here or from your GitHub applications settings.',
    notConfigured:
      'GitHub sign-in is not available because this install has no OAuth client ID. Register an OAuth App on GitHub, tick "Enable Device Flow", then paste its client ID below.',
    clientIdHelp:
      'Saved to this install\u2019s database \u2014 no file edit and no restart needed. The client ID is public by design: device flow has no client secret.',
    clientIdSaved: 'Client ID saved \u2014 GitHub sign-in is now available',
    clientIdSaveFailed: 'Failed to save the client ID',
  },
  about: {
    report: {
      title: 'Report a bug',
      desc: 'Opens a new GitHub issue with the versions and system details above filled in. Your hostname, addresses and config are never included, and you can review everything before submitting.',
      open: 'Report a bug',
      copy: 'Copy diagnostics',
      copied: 'Diagnostics copied',
    },
    title: 'About',
    source: 'Source on GitHub',
    app: 'sing-box-easy',
    singBox: 'sing-box',
    platform: 'Platform',
    architecture: 'Architecture',
    kernel: 'Kernel',
    hostname: 'Hostname',
    serviceBackend: 'Service manager',
    cores: '{count} core | {count} cores',
    notInstalled: 'Not installed',
    loadFailed: 'Failed to load system information',
    storage: {
      title: 'Storage',
      free: '{free} free',
      detail: '{used} of {total} used ({percent}%)',
      criticalHint:
        'This filesystem is almost full. Saving subscriptions or config will start failing with a database error that does not mention the disk. Free space, or move the data directory to a larger filesystem.',
    },
    layout: {
      title: 'Navigation layout',
      desc: 'Choose your navigation layout. Saved in this browser and applied immediately. Auto follows the device platform; small screens use a menu drawer.',
      auto: 'Auto',
      sidebar: 'Sidebar',
      topbar: 'Top bar',
    },
  },
  toast: {
    loadFailed: 'Failed to load settings',
    saveFailed: 'Failed to save settings',
    savedTitle: 'Saved',
    savedDetail: 'Settings updated',
  },
}
