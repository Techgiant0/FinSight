// Keep the release tag, asset URL, and visible download size in sync.
const version = '1.0.4-preview';
const githubRepoUrl = 'https://github.com/Techgiant0/FinSight';
const apkFileName = `FinSight-${version}.apk`;
const apkBytes = 67_458_054;

export const RELEASE_CONFIG = {
  version,
  packageId: 'ng.finsight.mobile.preview',
  minAndroidVersion: 'Android 7.0+',
  githubRepoUrl,
  githubReleaseUrl: `${githubRepoUrl}/releases/tag/v${version}`,
  apkDownloadUrl: `${githubRepoUrl}/releases/download/v${version}/${apkFileName}`,
  apkFileName,
  apkBytes,
  apkFileSize: `${(apkBytes / 1_000_000).toFixed(1)} MB`,
  apkSha256: '53cfdaf6190430cafa5fd19168dd7d32e107cc45d7d9347198adee29ab1b9365',
} as const;
