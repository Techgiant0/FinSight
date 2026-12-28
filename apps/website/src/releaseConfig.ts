// Keep the release tag, asset URL, and visible download size in sync.
const version = '1.0.7';
const githubRepoUrl = 'https://github.com/Techgiant0/FinSight';
const apkFileName = `Finsight-${version}.apk`;
const apkBytes = 65_882_881;

export const RELEASE_CONFIG = {
  version,
  packageId: 'ng.finsight.mobile.test107',
  minAndroidVersion: 'Android 7.0+',
  githubRepoUrl,
  githubReleaseUrl: `${githubRepoUrl}/releases/tag/v${version}`,
  apkDownloadUrl: `${githubRepoUrl}/releases/download/v${version}/${apkFileName}`,
  apkFileName,
  apkBytes,
  apkFileSize: `${(apkBytes / 1_000_000).toFixed(1)} MB`,
  apkSha256: '0c975f1e1533d4f0ba6e31e8920d8102be4c80d9d4344059b00bd5e12dcdcd4c',
} as const;
