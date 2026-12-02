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
  version: '1.0.0',
  packageId: 'ng.finsight.mobile',
  minAndroidVersion: 'Android 7.0+ (API 24+)',
  minSdk: 24,
  githubRepoUrl: 'https://github.com/Techgiant0/FinSight',
  githubReleaseUrl: 'https://github.com/Techgiant0/FinSight/releases/tag/v1.0.0',
  apkDownloadUrl: 'https://github.com/Techgiant0/FinSight/releases/download/v1.0.0/FinSight-v1.0.0-android.apk',
  apkFileName: 'FinSight-v1.0.0-android.apk',
  apkFileSize: 'Pending final cloud build verification',
  apkSha256: 'Pending final release upload',
  apkAvailable: false,
};

