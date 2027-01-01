// Keep the release tag, asset URL, and visible download size in sync.
const version = '1.0.8';
const githubRepoUrl = 'https://github.com/Techgiant0/FinSight';
const apkFileName = `Finsight-${version}.apk`;
const apkBytes = 65_885_169;

export const RELEASE_CONFIG = {
  version,
  packageId: 'ng.finsight.mobile.test108',
  minAndroidVersion: 'Android 7.0+',
  githubRepoUrl,
  githubReleaseUrl: `${githubRepoUrl}/releases/tag/v${version}`,
  apkDownloadUrl: `${githubRepoUrl}/releases/download/v${version}/${apkFileName}`,
  apkFileName,
  apkBytes,
  apkFileSize: `${(apkBytes / 1_000_000).toFixed(1)} MB`,
  apkSha256: 'e9a6e99457b5c05b7ce8dec09a31900e96eae88c87e17ba9e8d4104ccac3d7cf',
} as const;
