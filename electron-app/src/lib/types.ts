export type OtpAlgorithm = "SHA1" | "SHA256" | "SHA512";

export type SortOption =
  | "DateAddedDesc"
  | "DateAddedAsc"
  | "AlphabeticalAsc"
  | "AlphabeticalDesc"
  | "CustomOrder"
  | "UsageBased";

export type Route = "home" | "add" | "import" | "manual" | "settings";

export type SecurityCredentialKind = "pin" | "password" | "remotePin" | "remotePassword";

export type SessionChangeReason =
  | "lock-screen"
  | "unlock-screen"
  | "suspend"
  | "resume"
  | "console-connect"
  | "console-disconnect"
  | "remote-connect"
  | "remote-disconnect";

export interface OtpAccount {
  id: string;
  issuer: string;
  accountName: string;
  secret: string;
  algorithm: OtpAlgorithm;
  digits: 6 | 8;
  period: number;
  createdAt: string;
  usageCount?: number;
  lastUsedAt?: string;
}

export interface ParsedAccountImport {
  accounts: OtpAccount[];
  skippedCount: number;
}

export interface BrowserQrReview {
  id: string;
  issuer: string;
  accountName: string;
  algorithm: OtpAlgorithm;
  digits: number;
  period: number;
  saving: boolean;
  error?: string;
  queuedCount: number;
}

export interface BrowserQrState {
  revision: number;
  review?: BrowserQrReview;
}

export interface TotpPreview {
  code: string;
  nextCode: string;
  remainingSeconds: number;
}

export type TotpCodeResult = { success: true; code: string } | { success: false; message?: string };

export interface ProtectionViewState {
  resolution: {
    mode: string;
    isPinEffective: boolean;
    isPasswordEffective: boolean;
    isWindowsHelloEffective: boolean;
    isWindowsHelloRemotePinEffective: boolean;
    isWindowsHelloRemotePasswordEffective: boolean;
    hasPinError: boolean;
    hasPasswordError: boolean;
    hasWindowsHelloError: boolean;
    hasWindowsHelloRemotePinError: boolean;
    hasWindowsHelloRemotePasswordError: boolean;
    hasWindowsHelloRemoteSession: boolean;
    disableUnavailablePin: boolean;
    disableUnavailablePassword: boolean;
    disableUnavailableWindowsHello: boolean;
    disableUnavailableWindowsHelloRemotePin: boolean;
    disableUnavailableWindowsHelloRemotePassword: boolean;
  };
  presentation: ProtectionPresentationDecision;
  pinEnabled: boolean;
  passwordEnabled: boolean;
  windowsHelloEnabled: boolean;
  remotePinEnabled: boolean;
  remotePasswordEnabled: boolean;
}

export interface ProtectionPresentationDecision {
  shouldShowLockScreen: boolean;
  shouldEnsureInitialPage: boolean;
  shouldStartMonitoring: boolean;
}

export interface ProtectionCoreInput {
  pinEnabled: boolean;
  passwordEnabled: boolean;
  windowsHelloEnabled: boolean;
  remotePinEnabled: boolean;
  remotePasswordEnabled: boolean;
  pinStatus: "NotSet" | "Set" | "Error";
  passwordStatus: "NotSet" | "Set" | "Error";
  windowsHelloAvailability: "Available" | "Unavailable" | "RemoteSession" | "Error";
  remotePinStatus: "NotSet" | "Set" | "Error";
  remotePasswordStatus: "NotSet" | "Set" | "Error";
}

export type ProtectionTransitionKind = SecurityCredentialKind | "windowsHello";

export interface ProtectionTransitionInput {
  pinEnabled: boolean;
  passwordEnabled: boolean;
  windowsHelloEnabled: boolean;
  remotePinEnabled: boolean;
  remotePasswordEnabled: boolean;
  kind: ProtectionTransitionKind;
  enabled: boolean;
}

export interface ProtectionTransitionState {
  pinEnabled: boolean;
  passwordEnabled: boolean;
  windowsHelloEnabled: boolean;
  remotePinEnabled: boolean;
  remotePasswordEnabled: boolean;
}

export interface AccountStorageIssue {
  code: string;
  accountId: string;
  message: string;
}

export interface MigrationStatus {
  status: "pending" | "completed" | "failed";
  importedCount: number;
  skippedCount: number;
  issueCount: number;
  message?: string;
  justCompleted?: boolean;
}

export interface AccountLoadResult {
  accounts: OtpAccount[];
  issues: AccountStorageIssue[];
  migration: MigrationStatus;
  databasePath?: string;
}

export type AccountSaveInput = Omit<OtpAccount, "period"> & { period: number | string };

export type AccountValidationField = "secret" | "period";
export type AccountValidationHandler = (field: AccountValidationField, message: string) => void;

export interface AccountSaveResult {
  success: boolean;
  invalidField?: AccountValidationField;
  alreadyExists?: boolean;
  account?: OtpAccount;
  message?: string;
  automaticBackup?: BackupOperationResult;
}

export interface AccountBatchSaveResult {
  results: AccountSaveResult[];
  automaticBackup?: BackupOperationResult;
}

export interface AccountDeleteResult {
  success: boolean;
  message?: string;
  automaticBackup?: BackupOperationResult;
}

export interface AccountUsageResult {
  success: boolean;
  usageCount?: number;
  lastUsedAt?: string;
  message?: string;
}

export interface AccountImportResult {
  importedCount: number;
  failedCount: number;
  automaticBackupFailed: boolean;
}

export interface TrayAccount {
  id: string;
  label: string;
  code: string;
}

export interface TrayState {
  minimizeOnClose: boolean;
  minimizeToTray: boolean;
  showTotpInTray: boolean;
  locked: boolean;
  accounts: TrayAccount[];
}

export interface BackupOperationResult {
  success: boolean;
  errorCode?: string;
  message?: string;
  cancelled?: boolean;
  skipped?: boolean;
  filePath?: string;
  accountCount?: number;
  automaticBackup?: BackupOperationResult;
}

export interface BackupStatus {
  automaticEnabled: boolean;
  customFolderPath: string;
  defaultFolderPath: string;
  effectiveFolderPath: string;
  hasStoredPassword: boolean;
}

export interface BackupConfigurationResult extends BackupStatus, BackupOperationResult {
  success: boolean;
}

export interface BackupImportResult extends BackupOperationResult {
  importedCount?: number;
  replacedCount?: number;
  skippedCount?: number;
  failedCount?: number;
}

export type UpdateAvailabilityStatus =
  | "idle"
  | "checking"
  | "upToDate"
  | "updateAvailable"
  | "downloading"
  | "launchReady"
  | "error"
  | "disabled";

export interface AvailableUpdateInfo {
  version: string;
  displayVersion: string;
  releaseTag: string;
  releaseTitle: string;
  releaseUrl: string;
  isPreRelease: boolean;
  publishedAtUtc?: string | null;
  installerName: string;
  installerUrl: string;
  installerSha256?: string | null;
  releaseNotes: string;
}

export interface UpdateState {
  currentVersion: string;
  selectedChannel: "Stable" | "Pre-release";
  status: UpdateAvailabilityStatus;
  isUpdateAvailable: boolean;
  isBusy: boolean;
  isAutomaticCheckEnabled: boolean;
  statusMessage: string;
  lastCheckedUtc?: string | null;
  availableUpdate?: AvailableUpdateInfo | null;
  downloadedInstallerPath?: string | null;
  isDownloadedAssetDigestVerified: boolean;
  lastError?: string | null;
}

export interface UpdateOperationResult {
  success: boolean;
  state: UpdateState;
  message?: string;
  filePath?: string;
  isDigestVerified?: boolean;
}

export interface UpdateStatusResult {
  success: boolean;
  state: UpdateState;
  message?: string;
}

export interface AppSettings {
  accountSortOption: SortOption;
  accountCustomOrderIds: string[];
  showNextCode: boolean;
  pinProtection: boolean;
  passwordProtection: boolean;
  windowsHello: boolean;
  remotePin: boolean;
  remotePassword: boolean;
  autoLock: string;
  autoStart: boolean;
  minimizeOnClose: boolean;
  minimizeToTray: boolean;
  showTotpInTray: boolean;
  webBridgeEnabled: boolean;
  webBridgeNoticeDismissed: boolean;
  automaticBackup: boolean;
  customBackupFolderPath: string;
  updateOnStartup: boolean;
  updateChannel: "Stable" | "Pre-release";
  theme: "dark" | "light";
}

export interface AutoStartResult {
  success: boolean;
  enabled: boolean;
  message?: string;
}

export type AppSettingsResult =
  | {
      success: true;
      settings: AppSettings;
      persistable?: boolean;
      securityMigrationPending?: boolean;
      settingsRecoveryRequired?: boolean;
    }
  | { success: false; message?: string };

export type SettingsRecoveryAuthorization =
  | { kind: SecurityCredentialKind; secret: string }
  | { kind: "windowsHello" };

export interface SecurityCredentialStatus {
  pinSet: boolean;
  passwordSet: boolean;
  remotePinSet: boolean;
  remotePasswordSet: boolean;
}

export type SecurityStatusResult =
  | (SecurityCredentialStatus & { success: true })
  | { success: false; message?: string };

export interface SecurityOperationResult {
  success: boolean;
  verified?: boolean;
  credentialAvailable?: boolean;
  message?: string;
}

export interface SecurityVerification {
  verified: boolean;
  available: boolean;
  error?: string;
}

export type WindowsHelloAvailabilityStatus =
  | "available"
  | "unavailable"
  | "remote-session"
  | "error";

export type WindowsHelloVerificationStatus =
  | "verified"
  | "unavailable"
  | "remote-session"
  | "canceled"
  | "failed"
  | "error";

export type WindowsHelloAvailabilityResult =
  | { success: true; status: WindowsHelloAvailabilityStatus }
  | { success: false; message?: string };

export type WindowsHelloVerificationResult =
  | { success: true; status: WindowsHelloVerificationStatus }
  | { success: false; message?: string };

export const defaultSettings: AppSettings = {
  accountSortOption: "DateAddedDesc",
  accountCustomOrderIds: [],
  showNextCode: false,
  pinProtection: false,
  passwordProtection: false,
  windowsHello: false,
  remotePin: false,
  remotePassword: false,
  autoLock: "5",
  autoStart: false,
  minimizeOnClose: false,
  minimizeToTray: false,
  showTotpInTray: false,
  webBridgeEnabled: false,
  webBridgeNoticeDismissed: false,
  automaticBackup: false,
  customBackupFolderPath: "",
  updateOnStartup: true,
  updateChannel: "Stable",
  theme: "dark",
};
