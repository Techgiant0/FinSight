// Keep the release tag, asset URL, and visible download size in sync.
const version = '1.0.5-preview';
const githubRepoUrl = 'https://github.com/Techgiant0/FinSight';
const apkFileName = `FinSight-${version}.apk`;
const apkBytes = 65_762_285;

export const RELEASE_CONFIG = {
  version,
  packageId: 'ng.finsight.mobile.voicepreview',
  minAndroidVersion: 'Android 7.0+',
  githubRepoUrl,
  githubReleaseUrl: `${githubRepoUrl}/releases/tag/v${version}`,
  apkDownloadUrl: `${githubRepoUrl}/releases/download/v${version}/${apkFileName}`,
  apkFileName,
  apkBytes,
  apkFileSize: `${(apkBytes / 1_000_000).toFixed(1)} MB`,
  apkSha256: '2534bb4ee6335709e147139e7bd123acaeb08eced18e40cbbad360c8edf6c6df',
} as const;
