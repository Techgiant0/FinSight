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
  version: '1.0.2',
  packageId: 'ng.finsight.mobile',
  minAndroidVersion: 'Android 7.0+ (API 24+)',
  minSdk: 24,
  githubRepoUrl: 'https://github.com/Techgiant0/FinSight',
  githubReleaseUrl: 'https://github.com/Techgiant0/FinSight/releases/tag/v1.0.2',
  apkDownloadUrl: 'https://github.com/Techgiant0/FinSight/releases/download/v1.0.2/FinSight-v1.0.2-android.apk',
  apkFileName: 'FinSight-v1.0.2-android.apk',
  apkFileSize: '102.7 MB (107,687,515 bytes)',
  apkSha256: '10d5e13e70ab8c922fc685f2338d7d8c88ba51fa0c36806140b6f0e6178dbcf5',
  apkAvailable: true,
};

