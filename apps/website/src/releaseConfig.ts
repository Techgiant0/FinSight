export interface ReleaseMetadata {
  version: string;
  packageId: string;
  minAndroidVersion: string;
  minSdk: number;
  githubRepoUrl: string;
  githubReleaseUrl: string;
  apkDownloadUrl: string;
  apkFileName: string;
  apkFileSize: string;
  apkSha256: string;
  apkAvailable: boolean;
}

/**
 * Single source of truth for FinSight public distribution links.
 * `apkAvailable` stays false until the signed EAS release build is verified
 * and published as a public GitHub Release asset.
 */
export const RELEASE_CONFIG: ReleaseMetadata = {
  version: '1.0.1',
  packageId: 'ng.finsight.mobile',
  minAndroidVersion: 'Android 7.0+ (API 24+)',
  minSdk: 24,
  githubRepoUrl: 'https://github.com/Techgiant0/FinSight',
  githubReleaseUrl: 'https://github.com/Techgiant0/FinSight/releases/tag/v1.0.1',
  apkDownloadUrl: 'https://github.com/Techgiant0/FinSight/releases/download/v1.0.1/FinSight-v1.0.1-android.apk',
  apkFileName: 'FinSight-v1.0.1-android.apk',
  apkFileSize: '102.7 MB (107,654,387 bytes)',
  apkSha256: '58a8c25f454a9f1496d34780cc227697cb3197a5573ced7d31ee94b3931c0ea1',
  apkAvailable: true,
};

