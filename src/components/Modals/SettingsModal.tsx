import React, { useId, useState, useEffect } from 'react';
import { useFocusTrap } from '../../hooks/useFocusTrap';
import {
  Settings,
  RefreshCw,
  Lock,
  Globe,
  Download,
  Upload,
  Info,
  X,
  Check,
  Database,
  Loader2,
  AlertTriangle,
  Server,
  Cloud,
  FolderSync,
  FolderArchive,
  FileCode,
  ShieldCheck,

  Key,
  ExternalLink,
  Unlink,
  CheckCircle2,
  Copy,
  Smartphone,
  HelpCircle,
  Share2,
  HardDrive,
  Sparkles,
  ChevronDown,
  ChevronUp,
  Scale,
  BookOpen,
  Coffee,
  Send,
  Github,
  Keyboard,
  Zap,
  FileSpreadsheet,
  Eye,
  EyeOff,
  History,
  MessageSquarePlus,
} from 'lucide-react';
import type { AppSettings, DateFormatOption, TimeFormatOption, AppLanguage, SyncConfig, PublishProviderType, E2EEConfig, Note } from '../../types';
import { PUBLISH_PROVIDERS } from '../../services/publishBackends';
import {
  testWebDAVConnection,
  testDropboxConnection,
  testCloudflareSyncConnection,
  testCustomSyncConnection,
  buildDropboxAuthorizeUrl,
  generateDropboxCodeVerifier,
  generateDropboxCodeChallenge,
  exchangeDropboxCodeForToken,
  generateSyncPairingCode,
  parseSyncPairingCode,
  PairingError,
  setSyncBlockedByKdfUpgrade,
} from '../../services/sync';
import {
  setupMasterPassword,
  unlockVault,
  lockVault,
  upgradeVaultKdf,
  NEW_KDF_ITERATIONS,
  LEGACY_KDF_ITERATIONS,
  type KdfUpgradeProgress,
} from '../../services/crypto';
import { getT, formatDate, formatTime, formatDateTime } from '../../utils/i18n';
import { QalamIcon } from '../icons/QalamIcon';
import { updatePresetNotesLanguage, restoreAllPresetNotes, db, getDefaultDeviceName } from '../../db';
import { migrateNoteInlineAttachments, batchOptimizeImagesToWebP } from '../../utils/attachments';
import { PWAInstallButton } from '../PWAInstallButton';
import { SyncBackupModal } from './SyncBackupModal';
import {
  APP_VERSION,
  APP_BUILD_DATE,
  APP_LICENSE_NAME,
  APP_LICENSE_SHORT,
  APP_LICENSE_URL,
  FSF_URL,
  APP_CHANGELOG,
  DONATION_URL,
  TELEGRAM_URL,
  GITHUB_REPO_URL,
} from '../../constants/version';

interface SettingsModalProps {
  initialTab?: string;
  settings: AppSettings;
  isVaultUnlocked: boolean;
  onSaveSettings: (settings: Partial<AppSettings>) => void;
  onExportData: () => void;
  onImportData: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onOpenGASHelp: () => void;
  onClose: () => void;
  onSync?: (customSyncConfig?: SyncConfig) => Promise<void>;
  isSyncing?: boolean;
  syncMessage?: string;
  onRefreshData?: () => Promise<void>;
  onExportObsidianVault?: () => Promise<void> | void;
  onKdfUpgradeComplete?: (newE2EE: E2EEConfig, decryptedNotes: Note[]) => void;
  onSyncBackupRestored?: (noteTitle: string) => Promise<void> | void;
  onOpenFeedback?: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  initialTab = 'general',
  settings,
  isVaultUnlocked,
  onSaveSettings,
  onExportData,
  onImportData,
  onOpenGASHelp,
  onClose,
  onSync,
  isSyncing = false,
  syncMessage = '',
  onRefreshData,
  onExportObsidianVault,
  onKdfUpgradeComplete,
  onSyncBackupRestored,
  onOpenFeedback,
}) => {
  const [activeTab, setActiveTab] = useState(initialTab);
  const [formSettings, setFormSettings] = useState<AppSettings>(JSON.parse(JSON.stringify(settings)));
  const t = getT(formSettings.language);
  const headingId = useId();
  const langSelectId = useId();
  const dateFmtId = useId();
  const timeFmtId = useId();
  const themeSelectId = useId();
  const editorModeId = useId();
  const fontSizeId = useId();
  const syncTargetId = useId();
  const deviceNameId = useId();
  const webdavUrlId = useId();
  const webdavUserId = useId();
  const webdavPwdId = useId();
  const dropboxPathId = useId();
  const dropboxAppKeyId = useId();
  const dropboxCodeId = useId();
  const dropboxTokenId = useId();
  const cfUrlId = useId();
  const cfTokenId = useId();
  const customUrlId = useId();
  const customTokenId = useId();
  const pairingOutId = useId();
  const pairingInCodeId = useId();
  const pairingInPinId = useId();
  const e2eeUnlockPwdId = useId();
  const e2eeUpgradePwdId = useId();
  const autoLockId = useId();
  const e2eeNewPwdId = useId();
  const e2eeConfirmPwdId = useId();
  const gasEndpointId = useId();
  const gasPubTokenId = useId();
  const gasAuthorId = useId();

  const isLight = formSettings.theme === 'qalam-light';
  const language = formSettings.language;

  // Sync test states
  const [testingWebdav, setTestingWebdav] = useState(false);
  const [webdavTestResult, setWebdavTestResult] = useState<{ success: boolean; message: string } | null>(null);

  const [testingDropbox, setTestingDropbox] = useState(false);
  const [dropboxTestResult, setDropboxTestResult] = useState<{ success: boolean; message: string } | null>(null);

  const [testingCloudflare, setTestingCloudflare] = useState(false);
  const [cloudflareTestResult, setCloudflareTestResult] = useState<{ success: boolean; message: string } | null>(null);

  const [testingCustom, setTestingCustom] = useState(false);
  const [customTestResult, setCustomTestResult] = useState<{ success: boolean; message: string } | null>(null);

  const [isRestoringPrenotes, setIsRestoringPrenotes] = useState(false);
  const [restorePrenoteMsg, setRestorePrenoteMsg] = useState<string | null>(null);

  // Dropbox OAuth states
  const [dropboxAuthCode, setDropboxAuthCode] = useState('');
  const [isExchangingDropboxCode, setIsExchangingDropboxCode] = useState(false);
  const [dropboxAuthError, setDropboxAuthError] = useState<string | null>(null);
  const [dropboxAuthMode, setDropboxAuthMode] = useState<'oauth' | 'manual'>('oauth');
  const [customAppKey, setCustomAppKey] = useState(formSettings.sync.dropbox.app_key || '');
  const [showManualGuide, setShowManualGuide] = useState(false);

  // Sync Pairing Code states (QLMSYNC2_ PIN-encrypted)
  const [pairingCodeOutput, setPairingCodeOutput] = useState('');
  const [pairingPinOutput, setPairingPinOutput] = useState('');
  const [generatingPairing, setGeneratingPairing] = useState(false);
  const [pairingCodeCopied, setPairingCodeCopied] = useState(false);
  const [pairingInputCode, setPairingInputCode] = useState('');
  const [pairingInputPin, setPairingInputPin] = useState('');
  const [applyingPairing, setApplyingPairing] = useState(false);
  const [pairingMessage, setPairingMessage] = useState<{ text: string; isError?: boolean } | null>(null);
  const [showPublishToken, setShowPublishToken] = useState(false);
  const [isSyncBackupModalOpen, setIsSyncBackupModalOpen] = useState(false);
  const modalRef = useFocusTrap<HTMLDivElement>(true, onClose, {
    closeOnEscape: !isSyncBackupModalOpen,
  });

  // E2EE inputs
  const [masterPasswordInput, setMasterPasswordInput] = useState('');
  const [confirmPasswordInput, setConfirmPasswordInput] = useState('');
  const [e2eeMessage, setE2eeMessage] = useState<{ text: string; isError?: boolean } | null>(null);

  // KDF Key Security Upgrade state
  const [showKdfUpgradePrompt, setShowKdfUpgradePrompt] = useState(false);
  const [kdfUpgradePassword, setKdfUpgradePassword] = useState('');
  const [isUpgradingKdf, setIsUpgradingKdf] = useState(false);
  const [kdfUpgradeProgress, setKdfUpgradeProgress] = useState<KdfUpgradeProgress | null>(null);

  // Storage & About state
  const [sysInfoCopied, setSysInfoCopied] = useState(false);
  const [storageEstimate, setStorageEstimate] = useState<{ used: string; quota: string; percent: number } | null>(null);
  const [dbCounts, setDbCounts] = useState<{
    notes: number;
    folders: number;
    tags: number;
    attachments: number;
    revisions: number;
  }>({ notes: 0, folders: 0, tags: 0, attachments: 0, revisions: 0 });
  const [showFullChangelog, setShowFullChangelog] = useState(false);

  const loadStorageInfo = () => {
    if (typeof navigator !== 'undefined' && navigator.storage && navigator.storage.estimate) {
      navigator.storage.estimate().then((est) => {
        const usedBytes = est.usage || 0;
        const quotaBytes = est.quota || 1;
        const formatBytes = (bytes: number) => {
          if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
          if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
          return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
        };
        const pct = Math.max(0, Math.min(100, Math.round((usedBytes / quotaBytes) * 100)));
        setStorageEstimate({
          used: formatBytes(usedBytes),
          quota: formatBytes(quotaBytes),
          percent: pct,
        });
      }).catch(() => {});
    }

    Promise.all([
      db.notes.count(),
      db.folders.count(),
      db.tags.count(),
      db.attachments.count(),
      db.revisions.count(),
    ]).then(([notesC, foldersC, tagsC, attachmentsC, revisionsC]) => {
      setDbCounts({
        notes: notesC,
        folders: foldersC,
        tags: tagsC,
        attachments: attachmentsC,
        revisions: revisionsC,
      });
    }).catch(() => {});
  };

  useEffect(() => {
    if (activeTab === 'about' || activeTab === 'backup') {
      loadStorageInfo();
    }
  }, [activeTab]);


  const handleCopySysInfo = () => {
    const isPwa = window.matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone === true;
    const info = [
      `Application: Qalam Note`,
      `Version: ${APP_VERSION}`,
      `Build Date: ${APP_BUILD_DATE}`,
      `License: ${APP_LICENSE_NAME} (${APP_LICENSE_SHORT})`,
      `License URL: ${APP_LICENSE_URL}`,
      `Storage Engine: Dexie.js (IndexedDB Local-First)`,
      `Local Storage: ${storageEstimate ? `${storageEstimate.used} / ${storageEstimate.quota} (${storageEstimate.percent}%)` : 'Calculating...'}`,
      `PWA Standalone Mode: ${isPwa ? 'Yes (Installed)' : 'No (Browser Tab)'}`,
      `Encryption: ${formSettings.e2ee.enabled ? 'AES-GCM 256-bit (Configured)' : 'Disabled'}`,
      `Sync Target: ${formSettings.sync.target}`,
      `Theme: ${formSettings.theme}`,
      `Language: ${formSettings.language}`,
      `User Agent: ${navigator.userAgent}`,
      `Screen Resolution: ${window.innerWidth}x${window.innerHeight}`,
      `Timestamp: ${new Date().toISOString()}`,
    ].join('\n');
    navigator.clipboard.writeText(info);
    setSysInfoCopied(true);
    setTimeout(() => setSysInfoCopied(false), 2500);
  };

  const handleSave = () => {
    onSaveSettings(formSettings);
    onClose();
  };

  const handleTestWebdav = async () => {
    setTestingWebdav(true);
    setWebdavTestResult(null);
    const result = await testWebDAVConnection(formSettings.sync.webdav);
    setWebdavTestResult(result);
    setTestingWebdav(false);
  };

  const handleTestDropbox = async () => {
    setTestingDropbox(true);
    setDropboxTestResult(null);
    const result = await testDropboxConnection(formSettings.sync.dropbox.access_token);
    setDropboxTestResult(result);
    setTestingDropbox(false);
  };

  const handleTestCloudflare = async () => {
    setTestingCloudflare(true);
    setCloudflareTestResult(null);
    const result = await testCloudflareSyncConnection(
      formSettings.sync.cloudflare?.url || '',
      formSettings.sync.cloudflare?.token || ''
    );
    setCloudflareTestResult(result);
    setTestingCloudflare(false);
  };

  const handleTestCustom = async () => {
    setTestingCustom(true);
    setCustomTestResult(null);
    const result = await testCustomSyncConnection(
      formSettings.sync.custom?.url || '',
      formSettings.sync.custom?.token || ''
    );
    setCustomTestResult(result);
    setTestingCustom(false);
  };

  const handleRestorePrenotes = async () => {
    setIsRestoringPrenotes(true);
    setRestorePrenoteMsg(null);
    try {
      const count = await restoreAllPresetNotes(formSettings.language);
      if (onRefreshData) {
        await onRefreshData();
      }
      setRestorePrenoteMsg(
        formSettings.language === 'id'
          ? `Berhasil memperbarui & memulihkan ${count} catatan panduan resmi ke folder Selamat Datang!`
          : `Successfully restored and updated ${count} official guide notes into the Welcome notebook!`
      );
      setTimeout(() => setRestorePrenoteMsg(null), 5000);
    } catch (err: any) {
      setRestorePrenoteMsg(err.message || 'Gagal memulihkan catatan panduan.');
    } finally {
      setIsRestoringPrenotes(false);
    }
  };

  const handleOpenDropboxAuth = async () => {
    try {
      setDropboxAuthError(null);
      const appKeyToUse = customAppKey.trim();
      if (!appKeyToUse) {
        setDropboxAuthError(
          formSettings.language === 'id'
            ? 'Masukkan App Key Dropbox terlebih dahulu. Anda dapat membuatnya gratis di Dropbox App Console.'
            : 'Please enter a Dropbox App Key first. You can create one for free in the Dropbox App Console.'
        );
        return;
      }
      const verifier = generateDropboxCodeVerifier();
      const challenge = await generateDropboxCodeChallenge(verifier);
      sessionStorage.setItem('qalam_dropbox_verifier', verifier);
      sessionStorage.setItem('qalam_dropbox_app_key', appKeyToUse);
      const authUrl = buildDropboxAuthorizeUrl(appKeyToUse, challenge);
      window.open(authUrl, '_blank', 'noopener,noreferrer');
    } catch (err: any) {
      setDropboxAuthError(err.message || 'Gagal menyiapkan tautan otorisasi Dropbox.');
    }
  };

  const handleExchangeDropboxCode = async () => {
    const cleanCode = dropboxAuthCode.trim();
    if (!cleanCode) {
      setDropboxAuthError(
        formSettings.language === 'id'
          ? 'Masukkan kode otorisasi dari Dropbox terlebih dahulu.'
          : 'Please enter the authorization code from Dropbox.'
      );
      return;
    }
    const verifier = sessionStorage.getItem('qalam_dropbox_verifier');
    const appKeyToUse = customAppKey.trim() || sessionStorage.getItem('qalam_dropbox_app_key') || '';
    if (!verifier) {
      setDropboxAuthError(
        formSettings.language === 'id'
          ? 'Sesi verifikasi kedaluwarsa. Silakan klik "Buka Halaman Otorisasi Dropbox" sekali lagi.'
          : 'Session expired. Please click "Open Dropbox Authorization Page" again.'
      );
      return;
    }

    setIsExchangingDropboxCode(true);
    setDropboxAuthError(null);

    const result = await exchangeDropboxCodeForToken(appKeyToUse, cleanCode, verifier);
    if (result.success && result.access_token) {
      const userRes = await testDropboxConnection(result.access_token);
      setFormSettings((prev) => ({
        ...prev,
        sync: {
          ...prev.sync,
          dropbox: {
            ...prev.sync.dropbox,
            app_key: appKeyToUse,
            access_token: result.access_token!,
            refresh_token: result.refresh_token || '',
            account_name: userRes.user || '',
            account_email: userRes.email || '',
          },
        },
      }));
      setDropboxTestResult({
        success: true,
        message: userRes.message,
      });
      setDropboxAuthCode('');
      sessionStorage.removeItem('qalam_dropbox_verifier');
    } else {
      setDropboxAuthError(result.message);
    }
    setIsExchangingDropboxCode(false);
  };

  const handleDisconnectDropbox = () => {
    setFormSettings((prev) => ({
      ...prev,
      sync: {
        ...prev.sync,
        dropbox: {
          app_key: '',
          access_token: '',
          refresh_token: '',
          account_name: '',
          account_email: '',
          path: '/QalamNote',
        },
      },
    }));
    setDropboxTestResult(null);
    setDropboxAuthCode('');
    setDropboxAuthError(null);
  };

  const handleGeneratePairing = async () => {
    try {
      setPairingMessage(null);
      if (formSettings.sync.target === 'disabled') {
        setPairingMessage({
          text:
            formSettings.language === 'id'
              ? 'Pilih dan atur target sinkronisasi terlebih dahulu sebelum membuat kode pairing.'
              : 'Select and configure a sync target above first before generating a pairing code.',
          isError: true,
        });
        return;
      }
      if (formSettings.sync.target === 'webdav' && !formSettings.sync.webdav.url) {
        setPairingMessage({
          text:
            formSettings.language === 'id'
              ? 'Masukkan URL WebDAV terlebih dahulu.'
              : 'Please enter WebDAV URL first.',
          isError: true,
        });
        return;
      }
      if (formSettings.sync.target === 'dropbox' && !formSettings.sync.dropbox.access_token) {
        setPairingMessage({
          text:
            formSettings.language === 'id'
              ? 'Hubungkan akun Dropbox terlebih dahulu sebelum membuat kode pairing.'
              : 'Connect Dropbox account first before generating a pairing code.',
          isError: true,
        });
        return;
      }
      if (formSettings.sync.target === 'cloudflare' && !formSettings.sync.cloudflare?.url) {
        setPairingMessage({
          text:
            formSettings.language === 'id'
              ? 'Masukkan URL Cloudflare Worker terlebih dahulu.'
              : 'Please enter Cloudflare Worker URL first.',
          isError: true,
        });
        return;
      }
      if (formSettings.sync.target === 'custom' && !formSettings.sync.custom?.url) {
        setPairingMessage({
          text:
            formSettings.language === 'id'
              ? 'Masukkan URL Server Mandiri terlebih dahulu.'
              : 'Please enter Custom Server URL first.',
          isError: true,
        });
        return;
      }

      setGeneratingPairing(true);
      const { code, pin } = await generateSyncPairingCode(formSettings.sync, formSettings.gas, formSettings.e2ee);
      setPairingCodeOutput(code);
      setPairingPinOutput(pin);
      try {
        await navigator.clipboard.writeText(code);
        setPairingCodeCopied(true);
        setTimeout(() => setPairingCodeCopied(false), 2500);
      } catch {
        // Ignore clipboard errors in restricted contexts
      }
      setPairingMessage({
        text:
          formSettings.language === 'id'
            ? 'Kode pairing terenkripsi (QLMSYNC2_) berhasil dibuat dan disalin ke clipboard! Masukkan PIN 6 digit di perangkat tujuan dalam 10 menit.'
            : 'Encrypted pairing code (QLMSYNC2_) generated and copied to clipboard! Enter the 6-digit PIN on your second device within 10 minutes.',
      });
    } catch (e: any) {
      setPairingMessage({ text: e.message || 'Gagal membuat kode pairing.', isError: true });
    } finally {
      setGeneratingPairing(false);
    }
  };

  const handleApplyPairing = async () => {
    if (!pairingInputCode.trim()) {
      setPairingMessage({
        text:
          formSettings.language === 'id'
            ? 'Tempelkan kode pairing terlebih dahulu.'
            : 'Please paste the pairing code first.',
        isError: true,
      });
      return;
    }
    if (!/^\d{6}$/.test(pairingInputPin.trim())) {
      setPairingMessage({
        text:
          formSettings.language === 'id'
            ? 'Masukkan PIN 6 digit angka yang tampil di perangkat pertama.'
            : 'Enter the 6-digit PIN shown on the first device.',
        isError: true,
      });
      return;
    }

    setApplyingPairing(true);
    setPairingMessage(null);
    let parsedConfig;
    try {
      parsedConfig = await parseSyncPairingCode(pairingInputCode.trim(), pairingInputPin.trim());
    } catch (err: any) {
      setApplyingPairing(false);
      if (err instanceof PairingError && err.code === 'EXPIRED') {
        setPairingMessage({
          text:
            formSettings.language === 'id'
              ? 'Kode pairing sudah kedaluwarsa (lebih dari 10 menit). Buat kode baru di perangkat pertama.'
              : 'Pairing code expired (older than 10 minutes). Generate a new code on the first device.',
          isError: true,
        });
      } else {
        setPairingMessage({
          text: err?.message || (formSettings.language === 'id' ? 'PIN salah atau kode pairing tidak valid.' : 'Invalid PIN or pairing code.'),
          isError: true,
        });
      }
      return;
    }
    setApplyingPairing(false);

    const updatedSettings: Partial<AppSettings> = {
      sync: parsedConfig,
    };
    if (parsedConfig.gas && parsedConfig.gas.web_app_url) {
      updatedSettings.gas = parsedConfig.gas;
    }
    if (parsedConfig.e2ee && parsedConfig.e2ee.enabled) {
      updatedSettings.e2ee = parsedConfig.e2ee;
    }

    setFormSettings((prev) => ({
      ...prev,
      sync: parsedConfig,
      ...(parsedConfig.gas?.web_app_url ? { gas: { ...prev.gas, ...parsedConfig.gas } } : {}),
      ...(parsedConfig.e2ee?.enabled ? { e2ee: { ...prev.e2ee, ...parsedConfig.e2ee } } : {}),
    }));
    onSaveSettings(updatedSettings);
    setPairingInputCode('');
    setPairingInputPin('');

    // Test connection automatically for the newly imported sync target
    if (parsedConfig.target === 'webdav') {
      setTestingWebdav(true);
      const res = await testWebDAVConnection(parsedConfig.webdav);
      setWebdavTestResult(res);
      setTestingWebdav(false);
      setPairingMessage({
        text:
          formSettings.language === 'id'
            ? `Berhasil dipasangkan! Terhubung ke server WebDAV (${parsedConfig.webdav.url}). Memulai sinkronisasi data...`
            : `Successfully paired! Connected to WebDAV server (${parsedConfig.webdav.url}). Syncing data...`,
      });
      if (onSync) {
        setTimeout(() => {
          onSync(parsedConfig);
        }, 300);
      }
    } else if (parsedConfig.target === 'dropbox') {
      setTestingDropbox(true);
      const res = await testDropboxConnection(parsedConfig.dropbox.access_token);
      setDropboxTestResult(res);
      let finalDropboxConfig = parsedConfig;
      if (res.success && (res.user || res.email)) {
        const enrichedDropbox = {
          ...parsedConfig.dropbox,
          account_name: res.user || parsedConfig.dropbox.account_name,
          account_email: res.email || parsedConfig.dropbox.account_email,
        };
        finalDropboxConfig = {
          ...parsedConfig,
          dropbox: enrichedDropbox,
        };
        setFormSettings((prev) => ({
          ...prev,
          sync: {
            ...prev.sync,
            dropbox: enrichedDropbox,
          },
        }));
        onSaveSettings({
          sync: finalDropboxConfig,
        });
      }
      setTestingDropbox(false);
      setPairingMessage({
        text:
          formSettings.language === 'id'
            ? `Berhasil dipasangkan! Terhubung ke Dropbox (${res.user || res.email || 'Aktif'}). Mengambil data catatan...`
            : `Successfully paired! Connected to Dropbox (${res.user || res.email || 'Active'}). Syncing notes data...`,
      });
      if (onSync) {
        setTimeout(() => {
          onSync(finalDropboxConfig);
        }, 300);
      }
    } else if (parsedConfig.target === 'cloudflare') {
      setTestingCloudflare(true);
      const res = await testCloudflareSyncConnection(
        parsedConfig.cloudflare?.url || '',
        parsedConfig.cloudflare?.token || ''
      );
      setCloudflareTestResult(res);
      setTestingCloudflare(false);
      setPairingMessage({
        text:
          formSettings.language === 'id'
            ? `Berhasil dipasangkan! Terhubung ke Cloudflare Worker KV Sync (${parsedConfig.cloudflare?.url}). Memulai sinkronisasi...`
            : `Successfully paired! Connected to Cloudflare Worker KV Sync (${parsedConfig.cloudflare?.url}). Syncing data...`,
      });
      if (onSync) {
        setTimeout(() => {
          onSync(parsedConfig);
        }, 300);
      }
    } else if (parsedConfig.target === 'custom') {
      setTestingCustom(true);
      const res = await testCustomSyncConnection(
        parsedConfig.custom?.url || '',
        parsedConfig.custom?.token || ''
      );
      setCustomTestResult(res);
      setTestingCustom(false);
      setPairingMessage({
        text:
          formSettings.language === 'id'
            ? `Berhasil dipasangkan! Terhubung ke Server Mandiri Sync (${parsedConfig.custom?.url}). Memulai sinkronisasi...`
            : `Successfully paired! Connected to Custom Server Sync (${parsedConfig.custom?.url}). Syncing data...`,
      });
      if (onSync) {
        setTimeout(() => {
          onSync(parsedConfig);
        }, 300);
      }
    }
  };

  const handleEnableE2EE = async () => {
    if (!masterPasswordInput || masterPasswordInput.length < 6) {
      setE2eeMessage({ text: t.pwd_min_len_err, isError: true });
      return;
    }
    if (masterPasswordInput !== confirmPasswordInput) {
      setE2eeMessage({ text: t.pwd_mismatch_err, isError: true });
      return;
    }

    try {
      const { salt, check, kdf } = await setupMasterPassword(masterPasswordInput);
      const updatedE2EE: E2EEConfig = {
        enabled: true,
        is_unlocked: true,
        salt,
        check,
        kdf,
        auto_lock_minutes: formSettings.e2ee.auto_lock_minutes ?? 15,
      };
      setFormSettings((prev) => ({
        ...prev,
        e2ee: updatedE2EE,
      }));
      onSaveSettings({ e2ee: updatedE2EE });
      setE2eeMessage({ text: t.e2ee_enabled_success });
      setMasterPasswordInput('');
      setConfirmPasswordInput('');
    } catch (e: any) {
      setE2eeMessage({ text: e.message || 'Error setting master password', isError: true });
    }
  };

  const handleUnlockVault = async () => {
    if (!masterPasswordInput) return;
    try {
      const res = await unlockVault(masterPasswordInput, formSettings.e2ee);
      if (res.ok) {
        const nextE2EE = res.migratedConfig
          ? res.migratedConfig
          : { ...formSettings.e2ee, is_unlocked: true };
        setFormSettings((prev) => ({ ...prev, e2ee: nextE2EE }));
        setE2eeMessage({ text: t.vault_unlocked_success });
        setMasterPasswordInput('');
        onSaveSettings({ e2ee: nextE2EE });
      } else {
        setE2eeMessage({ text: t.incorrect_password_err, isError: true });
      }
    } catch (e: any) {
      setE2eeMessage({ text: e.message || 'Unlock error', isError: true });
    }
  };

  const handleLockVault = () => {
    lockVault();
    setFormSettings((prev) => ({ ...prev, e2ee: { ...prev.e2ee, is_unlocked: false } }));
    onSaveSettings({ e2ee: { ...formSettings.e2ee, is_unlocked: false } });
    setE2eeMessage({ text: t.vault_locked_msg });
  };

  const handleUpgradeKdfSecurity = async () => {
    if (!kdfUpgradePassword || isUpgradingKdf) return;
    setIsUpgradingKdf(true);
    setE2eeMessage(null);
    setSyncBlockedByKdfUpgrade(true);
    try {
      const result = await upgradeVaultKdf(kdfUpgradePassword, formSettings.e2ee, (prog) => {
        setKdfUpgradeProgress(prog);
      });
      setFormSettings((prev) => ({
        ...prev,
        e2ee: result.newE2EEConfig,
      }));
      setShowKdfUpgradePrompt(false);
      setKdfUpgradePassword('');
      if (onKdfUpgradeComplete) {
        onKdfUpgradeComplete(result.newE2EEConfig, result.decryptedNotesForState);
      } else {
        onSaveSettings({ e2ee: result.newE2EEConfig });
      }
      setE2eeMessage({
        text:
          language === 'id'
            ? `Keamanan kunci berhasil ditingkatkan ke PBKDF2 600.000 iterasi & AAD v2 (${result.reencryptedCount} catatan dienkripsi ulang).`
            : `Key security upgraded to PBKDF2 600,000 iterations & AAD v2 (${result.reencryptedCount} notes re-encrypted).`,
      });
    } catch (e: any) {
      setE2eeMessage({
        text: e?.message || (language === 'id' ? 'Gagal meningkatkan keamanan kunci.' : 'Failed to upgrade key security.'),
        isError: true,
      });
    } finally {
      setIsUpgradingKdf(false);
      setKdfUpgradeProgress(null);
      setSyncBlockedByKdfUpgrade(false);
    }
  };

  const [isOptimizing, setIsOptimizing] = useState(false);
  const [optimizeResult, setOptimizeResult] = useState<string | null>(null);

  const handleOptimizeStorage = async () => {
    try {
      setIsOptimizing(true);
      setOptimizeResult(null);

      // 1. Migrate inline Base64 data URLs to dedicated Blobs (skip encrypted notes to preserve ciphertext envelopes)
      const allNotes = await db.notes.toArray();
      let totalMigratedNotes = 0;
      let totalSavedBytes = 0;

      for (const note of allNotes) {
        if (!note.is_encrypted && note.body && note.body.includes('data:')) {
          const res = await migrateNoteInlineAttachments(note);
          if (res.updated) {
            totalMigratedNotes++;
            totalSavedBytes += res.savedBytes;
          }
        }
      }

      // 2. Scan and recompress uncompressed/large attachments to high-efficiency WebP
      const webpRes = await batchOptimizeImagesToWebP();
      totalSavedBytes += webpRes.totalSavedBytes;

      if (totalMigratedNotes > 0 || webpRes.optimizedCount > 0) {
        const savedKb = Math.round(totalSavedBytes / 1024);
        setOptimizeResult(
          language === 'id'
            ? `Berhasil mengoptimalkan! ${totalMigratedNotes} catatan dimigrasi, ${webpRes.optimizedCount} gambar dikompresi ke WebP. Menghemat ~${savedKb} KB memori.`
            : `Successfully optimized! ${totalMigratedNotes} notes migrated, ${webpRes.optimizedCount} images compressed to WebP. Saved ~${savedKb} KB of storage.`
        );
      } else {
        setOptimizeResult(
          language === 'id'
            ? 'Semua catatan dan lampiran sudah dalam kondisi optimal (WebP / Blob terpisah).'
            : 'All notes and attachments are already stored efficiently as native WebP / Blobs.'
        );
      }
      loadStorageInfo();
      if (onRefreshData) {
        await onRefreshData();
      }
    } catch (err: any) {
      setOptimizeResult('Error: ' + (err?.message || 'Failed'));
    } finally {
      setIsOptimizing(false);
    }
  };


  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-0 sm:p-4 select-none">
      <div
        ref={modalRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={headingId}
        className={`w-full h-full sm:h-[88vh] sm:max-w-3xl sm:rounded-2xl border-0 sm:border shadow-2xl overflow-hidden flex flex-col transition-colors ${
          isLight ? 'bg-white border-slate-300 text-slate-800' : 'bg-[#202b3e] border-slate-700 text-slate-100'
        }`}
      >
        {/* Header */}
        <div className={`flex items-center justify-between px-4 sm:px-5 py-3 border-b shrink-0 ${
          isLight ? 'bg-slate-50 border-slate-200 text-slate-900' : 'bg-[#1a2333] border-slate-700/80 text-white'
        }`}>
          <div className="flex items-center gap-2">
            <Settings className="w-5 h-5 text-blue-500" aria-hidden="true" />
            <h3 id={headingId} className="text-sm font-semibold">{t.settings_title}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.close}
            className={`p-2 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg active:scale-95 transition ${
              isLight ? 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/70' : 'text-slate-300 hover:text-white hover:bg-slate-700'
            }`}
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Body Layout: Responsive Navigation Tabs (Horizontal on mobile, Vertical on desktop) + Full-width Content */}
        <div className="flex flex-col md:flex-row flex-1 overflow-hidden min-h-0">
          {/* Navigation Tabs */}
          <div
            role="tablist"
            aria-label={t.settings_title}
            className={`flex flex-row md:flex-col overflow-x-auto md:overflow-y-auto md:w-56 shrink-0 border-b md:border-b-0 md:border-r p-1.5 md:p-2.5 gap-1 custom-scrollbar ${
              isLight ? 'bg-slate-50/80 border-slate-200' : 'bg-[#17202e] border-slate-800/90'
            }`}
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'general'}
              onClick={() => setActiveTab('general')}
              className={`flex items-center gap-2 px-3 py-2 min-h-[40px] rounded-lg text-left transition whitespace-nowrap shrink-0 text-xs active:scale-95 cursor-pointer ${
                activeTab === 'general'
                  ? 'bg-blue-600 text-white font-semibold shadow-xs'
                  : isLight
                  ? 'text-slate-700 hover:bg-slate-200/70 hover:text-slate-900 font-medium'
                  : 'text-slate-300 hover:bg-slate-800/80 hover:text-white font-medium'
              }`}
            >
              <Settings className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{t.tab_general}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'sync'}
              onClick={() => setActiveTab('sync')}
              className={`flex items-center gap-2 px-3 py-2 min-h-[40px] rounded-lg text-left transition whitespace-nowrap shrink-0 text-xs active:scale-95 cursor-pointer ${
                activeTab === 'sync'
                  ? 'bg-blue-600 text-white font-semibold shadow-xs'
                  : isLight
                  ? 'text-slate-700 hover:bg-slate-200/70 hover:text-slate-900 font-medium'
                  : 'text-slate-300 hover:bg-slate-800/80 hover:text-white font-medium'
              }`}
            >
              <RefreshCw className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{t.tab_sync}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'encryption'}
              onClick={() => setActiveTab('encryption')}
              className={`flex items-center gap-2 px-3 py-2 min-h-[40px] rounded-lg text-left transition whitespace-nowrap shrink-0 text-xs active:scale-95 cursor-pointer ${
                activeTab === 'encryption'
                  ? 'bg-blue-600 text-white font-semibold shadow-xs'
                  : isLight
                  ? 'text-slate-700 hover:bg-slate-200/70 hover:text-slate-900 font-medium'
                  : 'text-slate-300 hover:bg-slate-800/80 hover:text-white font-medium'
              }`}
            >
              <Lock className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{t.tab_encryption}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'gas'}
              onClick={() => setActiveTab('gas')}
              className={`flex items-center gap-2 px-3 py-2 min-h-[40px] rounded-lg text-left transition whitespace-nowrap shrink-0 text-xs active:scale-95 cursor-pointer ${
                activeTab === 'gas'
                  ? 'bg-blue-600 text-white font-semibold shadow-xs'
                  : isLight
                  ? 'text-slate-700 hover:bg-slate-200/70 hover:text-slate-900 font-medium'
                  : 'text-slate-300 hover:bg-slate-800/80 hover:text-white font-medium'
              }`}
            >
              <Globe className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{t.tab_gas}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'backup'}
              onClick={() => setActiveTab('backup')}
              className={`flex items-center gap-2 px-3 py-2 min-h-[40px] rounded-lg text-left transition whitespace-nowrap shrink-0 text-xs active:scale-95 cursor-pointer ${
                activeTab === 'backup'
                  ? 'bg-blue-600 text-white font-semibold shadow-xs'
                  : isLight
                  ? 'text-slate-700 hover:bg-slate-200/70 hover:text-slate-900 font-medium'
                  : 'text-slate-300 hover:bg-slate-800/80 hover:text-white font-medium'
              }`}
            >
              <FolderSync className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{t.tab_backup}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'about'}
              onClick={() => setActiveTab('about')}
              className={`flex items-center gap-2 px-3 py-2 min-h-[40px] rounded-lg text-left transition whitespace-nowrap shrink-0 text-xs active:scale-95 cursor-pointer ${
                activeTab === 'about'
                  ? 'bg-blue-600 text-white font-semibold shadow-xs'
                  : isLight
                  ? 'text-slate-700 hover:bg-slate-200/70 hover:text-slate-900 font-medium'
                  : 'text-slate-300 hover:bg-slate-800/80 hover:text-white font-medium'
              }`}
            >
              <Info className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{t.tab_about}</span>
            </button>
          </div>

          {/* Right/Bottom Tab Content: Full Width on Mobile */}
          <div role="tabpanel" className="flex-1 p-4 sm:p-6 overflow-y-auto space-y-5 custom-scrollbar text-xs">
            {/* GENERAL TAB */}
            {activeTab === 'general' && (
              <div className="space-y-4">
                <h4 className="text-sm font-semibold text-white border-b border-slate-700/80 pb-2">
                  {t.general_preferences}
                </h4>

                {/* Bahasa (Language) */}
                <div>
                  <label htmlFor={langSelectId} className="block font-medium text-slate-300 mb-1">{t.language}</label>
                  <select
                    id={langSelectId}
                    value={formSettings.language}
                    onChange={(e) =>
                      setFormSettings((prev) => ({ ...prev, language: e.target.value as AppLanguage }))
                    }
                    className="w-full sm:max-w-sm bg-slate-900 text-xs text-slate-200 px-3 py-2 rounded-lg border border-slate-700 outline-none font-medium focus:border-blue-500"
                  >
                    <option value="id">{t.lang_id}</option>
                    <option value="en">{t.lang_en}</option>
                  </select>
                  <span className="text-[10px] text-slate-400 mt-1 block">
                    {formSettings.language === 'id'
                      ? 'Pilih bahasa tampilan untuk aplikasi Qalam Note.'
                      : 'Choose Qalam Note application display language.'}
                  </span>
                  <div className="mt-2.5 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        await updatePresetNotesLanguage(formSettings.language);
                        if (onRefreshData) {
                          await onRefreshData();
                        }
                        onSaveSettings(formSettings);
                      }}
                      className="text-[11px] px-3 py-1.5 min-h-[36px] bg-slate-800 hover:bg-slate-700 text-blue-400 hover:text-blue-300 rounded-lg border border-slate-700 transition flex items-center gap-1.5 active:scale-95"
                    >
                      <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>
                        {formSettings.language === 'id'
                          ? 'Perbarui Catatan Bawaan ke Bahasa Ini'
                          : 'Update Preset Notes to This Language'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={handleRestorePrenotes}
                      disabled={isRestoringPrenotes}
                      className="text-[11px] px-3 py-1.5 min-h-[36px] bg-blue-600/20 hover:bg-blue-600/30 text-blue-300 rounded-lg border border-blue-500/40 transition flex items-center gap-1.5 active:scale-95 disabled:opacity-50"
                      title={t.restore_prenotes_desc}
                    >
                      <BookOpen className={`w-3.5 h-3.5 ${isRestoringPrenotes ? 'animate-spin' : ''}`} aria-hidden="true" />
                      <span>{isRestoringPrenotes ? (formSettings.language === 'id' ? 'Memulihkan...' : 'Restoring...') : t.restore_prenotes_btn}</span>
                    </button>
                  </div>
                  {restorePrenoteMsg && (
                    <div role="status" className="mt-2 text-xs p-2.5 rounded-lg bg-emerald-950/40 border border-emerald-800 text-emerald-300 flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
                      <span>{restorePrenoteMsg}</span>
                    </div>
                  )}
                </div>

                {/* Format Tanggal (Date Format) */}
                <div>
                  <label htmlFor={dateFmtId} className="block font-medium text-slate-300 mb-1">{t.date_format}</label>
                  <select
                    id={dateFmtId}
                    value={formSettings.date_format}
                    onChange={(e) =>
                      setFormSettings((prev) => ({ ...prev, date_format: e.target.value as DateFormatOption }))
                    }
                    className="w-full sm:max-w-sm bg-slate-900 text-xs text-slate-200 px-3 py-2 rounded-lg border border-slate-700 outline-none focus:border-blue-500"
                  >
                    <option value="DD/MM/YYYY">DD/MM/YYYY ({formatDate(Date.now(), 'DD/MM/YYYY', formSettings.language)})</option>
                    <option value="YYYY-MM-DD">YYYY-MM-DD ({formatDate(Date.now(), 'YYYY-MM-DD', formSettings.language)})</option>
                    <option value="MM/DD/YYYY">MM/DD/YYYY ({formatDate(Date.now(), 'MM/DD/YYYY', formSettings.language)})</option>
                    <option value="D MMMM YYYY">D MMMM YYYY ({formatDate(Date.now(), 'D MMMM YYYY', formSettings.language)})</option>
                  </select>
                </div>

                {/* Format Waktu (Time Format) */}
                <div>
                  <label htmlFor={timeFmtId} className="block font-medium text-slate-300 mb-1">{t.time_format}</label>
                  <select
                    id={timeFmtId}
                    value={formSettings.time_format}
                    onChange={(e) =>
                      setFormSettings((prev) => ({ ...prev, time_format: e.target.value as TimeFormatOption }))
                    }
                    className="w-full sm:max-w-sm bg-slate-900 text-xs text-slate-200 px-3 py-2 rounded-lg border border-slate-700 outline-none focus:border-blue-500"
                  >
                    <option value="24h">{t.time_format_24h} &bull; {formatTime(Date.now(), '24h')}</option>
                    <option value="12h">{t.time_format_12h} &bull; {formatTime(Date.now(), '12h')}</option>
                  </select>
                </div>

                {/* Pratinjau Tanggal & Waktu */}
                <div className="p-3 rounded-lg bg-slate-900/80 border border-slate-800 text-[11px] text-slate-300 flex items-center justify-between w-full sm:max-w-md">
                  <span className="text-slate-300">
                    {t.date_time_preview}
                  </span>
                  <span className="font-mono text-blue-400 font-semibold">
                    {formatDate(Date.now(), formSettings.date_format, formSettings.language)} {formatTime(Date.now(), formSettings.time_format)}
                  </span>
                </div>

                {/* Tema (Theme) */}
                <div>
                  <label htmlFor={themeSelectId} className="block font-medium text-slate-300 mb-1">{t.theme}</label>
                  <select
                    id={themeSelectId}
                    value={formSettings.theme}
                    onChange={(e: any) =>
                      setFormSettings((prev) => ({ ...prev, theme: e.target.value }))
                    }
                    className="w-full sm:max-w-sm bg-slate-900 text-xs text-slate-200 px-3 py-2 rounded-lg border border-slate-700 outline-none focus:border-blue-500"
                  >
                    <option value="qalam-dark">{t.theme_dark}</option>
                    <option value="qalam-nord">{t.theme_nord}</option>
                    <option value="qalam-light">{t.theme_light}</option>
                  </select>
                </div>

                {/* Mode Editor Bawaan (Hanya 2 Opsi: WYSIWYG dan Markdown) */}
                <div>
                  <label htmlFor={editorModeId} className="block font-medium text-slate-300 mb-1">{t.default_editor_mode}</label>
                  <select
                    id={editorModeId}
                    value={formSettings.editor_mode}
                    onChange={(e: any) =>
                      setFormSettings((prev) => ({ ...prev, editor_mode: e.target.value }))
                    }
                    className="w-full sm:max-w-sm bg-slate-900 text-xs text-slate-200 px-3 py-2 rounded-lg border border-slate-700 outline-none focus:border-blue-500"
                  >
                    <option value="wysiwyg">{t.wysiwyg_editor}</option>
                    <option value="markdown">{t.markdown_view}</option>
                  </select>
                </div>

                {/* Ukuran Font */}
                <div>
                  <label htmlFor={fontSizeId} className="block font-medium text-slate-300 mb-1">{t.editor_font_size}</label>
                  <div className="flex items-center gap-3">
                    <input
                      id={fontSizeId}
                      type="number"
                      min="11"
                      max="22"
                      value={formSettings.font_size}
                      onChange={(e) =>
                        setFormSettings((prev) => ({ ...prev, font_size: Number(e.target.value) || 14 }))
                      }
                      className="w-24 bg-slate-900 text-xs text-slate-200 px-3 py-2 rounded-lg border border-slate-700 outline-none focus:border-blue-500 font-mono"
                    />
                    <span className="text-xs text-slate-300">px</span>
                  </div>
                </div>
              </div>
            )}

            {/* SYNCHRONISATION TAB */}
            {activeTab === 'sync' && (
              <div className="space-y-4">
                <h4 className="text-sm font-semibold text-white border-b border-slate-700/80 pb-2">
                  {t.sync_target_title}
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor={syncTargetId} className="block font-medium text-slate-300 mb-1">{t.sync_target}</label>
                    <select
                      id={syncTargetId}
                      value={formSettings.sync.target}
                      onChange={(e: any) =>
                        setFormSettings((prev) => ({
                          ...prev,
                          sync: { ...prev.sync, target: e.target.value },
                        }))
                      }
                      className="w-full bg-slate-900 text-xs text-slate-200 px-3 py-2 rounded border border-slate-700 outline-none font-medium"
                    >
                      <option value="disabled">{t.sync_disabled}</option>
                      <option value="webdav">{t.sync_webdav}</option>
                      <option value="dropbox">{t.sync_dropbox}</option>
                      <option value="cloudflare">{t.sync_cloudflare}</option>
                      <option value="custom">{t.sync_custom}</option>
                    </select>
                  </div>

                  <div>
                    <label htmlFor={deviceNameId} className="block font-medium text-slate-300 mb-1">{t.device_name_label}</label>
                    <input
                      id={deviceNameId}
                      type="text"
                      value={formSettings.device_name ?? getDefaultDeviceName()}
                      onChange={(e) =>
                        setFormSettings((prev) => ({
                          ...prev,
                          device_name: e.target.value,
                        }))
                      }
                      placeholder={t.device_name_placeholder}
                      className="w-full bg-slate-900 text-xs text-slate-200 px-3 py-2 rounded border border-slate-700 outline-none focus:border-blue-500"
                    />
                    <p className="text-[10px] text-slate-300 mt-1 leading-snug">{t.device_name_hint}</p>
                  </div>
                </div>

                {/* Instant Sync Action Bar */}
                {formSettings.sync.target !== 'disabled' && (
                  <div className={`p-3.5 rounded-xl border flex items-center justify-between gap-3 flex-wrap ${
                    isLight ? 'bg-blue-50/70 border-blue-200 text-slate-800' : 'bg-blue-950/30 border-blue-900/50 text-slate-200'
                  }`}>
                    <div className="space-y-0.5 min-w-0">
                      <div className="text-xs font-semibold flex items-center gap-1.5">
                        <RefreshCw className={`w-3.5 h-3.5 text-blue-500 ${isSyncing ? 'animate-spin' : ''}`} />
                        <span>{formSettings.language === 'id' ? 'Sinkronisasi Cloud' : 'Cloud Synchronization'}</span>
                      </div>
                      <div className={`text-[11px] truncate ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
                        {syncMessage || (
                          settings.sync.last_sync_time
                            ? `${formSettings.language === 'id' ? 'Terakhir sinkron:' : 'Last sync:'} ${formatDateTime(settings.sync.last_sync_time, formSettings.date_format, formSettings.time_format, formSettings.language)}`
                            : formSettings.language === 'id' ? 'Belum pernah disinkronkan.' : 'Never synced.'
                        )}
                      </div>
                    </div>
                    {onSync && (
                      <button
                        type="button"
                        onClick={() => onSync(formSettings.sync)}
                        disabled={isSyncing || isUpgradingKdf}
                        className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition active:scale-95 disabled:opacity-50 whitespace-nowrap shrink-0 select-none ${
                          isLight
                            ? 'bg-blue-600 hover:bg-blue-700 text-white shadow-2xs'
                            : 'bg-blue-600 hover:bg-blue-500 text-white'
                        }`}
                      >
                        <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${isSyncing ? 'animate-spin' : ''}`} />
                        <span className="whitespace-nowrap font-medium">
                          {isSyncing
                            ? formSettings.language === 'id' ? 'Sinkron...' : 'Syncing...'
                            : formSettings.language === 'id' ? 'Sinkronkan Sekarang' : 'Sync Now'}
                        </span>
                      </button>
                    )}
                  </div>
                )}

                {/* WebDAV Settings */}
                {formSettings.sync.target === 'webdav' && (
                  <div className={`rounded-xl border p-4 sm:p-5 space-y-3.5 transition-colors ${
                    isLight ? 'bg-slate-50 border-slate-200 text-slate-800' : 'bg-slate-900/60 border-slate-800 text-slate-200'
                  }`}>
                    <div className="flex items-center gap-2 text-blue-500 font-bold text-xs sm:text-sm border-b border-slate-700/30 pb-2">
                      <Server className="w-4 h-4" />
                      <span>{t.webdav_config}</span>
                    </div>

                    <div>
                      <label htmlFor={webdavUrlId} className={`block font-medium text-xs mb-1 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                        {t.webdav_url_label}
                      </label>
                      <input
                        id={webdavUrlId}
                        type="url"
                        value={formSettings.sync.webdav.url}
                        onChange={(e) =>
                          setFormSettings((prev) => ({
                            ...prev,
                            sync: {
                              ...prev.sync,
                              webdav: { ...prev.sync.webdav, url: e.target.value },
                            },
                          }))
                        }
                        placeholder="https://example.com/remote.php/webdav/qalam/"
                        className={`w-full text-xs font-mono px-3 py-2 rounded-lg border outline-none ${
                          isLight ? 'bg-white text-slate-800 border-slate-300 focus:border-blue-500' : 'bg-slate-900 text-slate-200 border-slate-700 focus:border-blue-500'
                        }`}
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label htmlFor={webdavUserId} className={`block font-medium text-xs mb-1 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                          {t.webdav_username_label}
                        </label>
                        <input
                          id={webdavUserId}
                          type="text"
                          value={formSettings.sync.webdav.username}
                          onChange={(e) =>
                            setFormSettings((prev) => ({
                              ...prev,
                              sync: {
                                ...prev.sync,
                                webdav: { ...prev.sync.webdav, username: e.target.value },
                              },
                            }))
                          }
                          className={`w-full text-xs px-3 py-2 rounded-lg border outline-none ${
                            isLight ? 'bg-white text-slate-800 border-slate-300 focus:border-blue-500' : 'bg-slate-900 text-slate-200 border-slate-700 focus:border-blue-500'
                          }`}
                        />
                      </div>
                      <div>
                        <label htmlFor={webdavPwdId} className={`block font-medium text-xs mb-1 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                          {t.webdav_password_label}
                        </label>
                        <input
                          id={webdavPwdId}
                          type="password"
                          value={formSettings.sync.webdav.password}
                          onChange={(e) =>
                            setFormSettings((prev) => ({
                              ...prev,
                              sync: {
                                ...prev.sync,
                                webdav: { ...prev.sync.webdav, password: e.target.value },
                              },
                            }))
                          }
                          className={`w-full text-xs font-mono px-3 py-2 rounded-lg border outline-none ${
                            isLight ? 'bg-white text-slate-800 border-slate-300 focus:border-blue-500' : 'bg-slate-900 text-slate-200 border-slate-700 focus:border-blue-500'
                          }`}
                        />
                      </div>
                    </div>

                    <div className="pt-1 flex items-center justify-between">
                      <button
                        type="button"
                        onClick={handleTestWebdav}
                        disabled={testingWebdav}
                        className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition active:scale-95 disabled:opacity-50 ${
                          isLight ? 'bg-slate-200 hover:bg-slate-300 text-slate-800 border border-slate-300' : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700'
                        }`}
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${testingWebdav ? 'animate-spin' : ''}`} aria-hidden="true" />
                        <span>{testingWebdav ? t.testing : t.check_sync_config}</span>
                      </button>
                    </div>

                    {webdavTestResult && (
                      <div
                        role={webdavTestResult.success ? 'status' : 'alert'}
                        className={`p-3 rounded-lg text-xs border flex items-center gap-2 ${
                          webdavTestResult.success
                            ? isLight
                              ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                              : 'bg-emerald-950/40 border-emerald-800 text-emerald-300'
                            : isLight
                            ? 'bg-amber-50 border-amber-300 text-amber-900'
                            : 'bg-amber-950/40 border-amber-800 text-amber-300'
                        }`}
                      >
                        {webdavTestResult.success ? (
                          <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-500" aria-hidden="true" />
                        ) : (
                          <AlertTriangle className="w-4 h-4 shrink-0 text-amber-500" aria-hidden="true" />
                        )}
                        <span>{webdavTestResult.message}</span>
                      </div>
                    )}
                  </div>
                )}

                {/* Dropbox Settings */}
                {formSettings.sync.target === 'dropbox' && (
                  <div className={`rounded-xl border p-4 sm:p-5 space-y-4 transition-colors ${
                    isLight ? 'bg-slate-50 border-slate-200 text-slate-800' : 'bg-slate-900/60 border-slate-800 text-slate-200'
                  }`}>
                    <div className="flex items-center justify-between border-b border-slate-700/40 pb-2">
                      <div className="flex items-center gap-2 font-bold text-xs sm:text-sm text-blue-500">
                        <Cloud className="w-4 h-4 shrink-0" />
                        <span>{t.dropbox_config}</span>
                      </div>
                      {formSettings.sync.dropbox.access_token && (
                        <span className="flex items-center gap-1 text-[11px] font-semibold text-emerald-500 bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-500/20">
                          <CheckCircle2 className="w-3 h-3" />
                          <span>{formSettings.language === 'id' ? 'Terhubung' : 'Connected'}</span>
                        </span>
                      )}
                    </div>

                    {/* If Already Connected */}
                    {formSettings.sync.dropbox.access_token ? (
                      <div className="space-y-3">
                        <div className={`p-3.5 rounded-xl border flex items-center justify-between flex-wrap gap-2 ${
                          isLight ? 'bg-emerald-50/80 border-emerald-200 text-emerald-950' : 'bg-emerald-950/30 border-emerald-800/60 text-emerald-300'
                        }`}>
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="p-2 rounded-lg bg-emerald-500/15 text-emerald-500 shrink-0">
                              <Cloud className="w-4 h-4" />
                            </div>
                            <div className="min-w-0">
                              <div className="font-bold text-xs sm:text-sm truncate">
                                {formSettings.sync.dropbox.account_name || 'Dropbox User'}
                              </div>
                              {formSettings.sync.dropbox.account_email && (
                                <div className={`text-[11px] truncate ${isLight ? 'text-emerald-700' : 'text-emerald-400'}`}>
                                  {formSettings.sync.dropbox.account_email}
                                </div>
                              )}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={handleDisconnectDropbox}
                            className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition active:scale-95 ${
                              isLight ? 'bg-white hover:bg-red-50 text-red-600 border border-red-200 shadow-2xs' : 'bg-red-950/40 hover:bg-red-900/40 text-red-300 border border-red-800/50'
                            }`}
                          >
                            <Unlink className="w-3.5 h-3.5" />
                            <span>{t.dropbox_disconnect}</span>
                          </button>
                        </div>

                        <div>
                          <label className={`block font-medium text-xs mb-1 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                            {formSettings.language === 'id' ? 'Folder Penyimpanan di Dropbox:' : 'Sync Folder Path in Dropbox:'}
                          </label>
                          <input
                            type="text"
                            value={formSettings.sync.dropbox.path || '/QalamNote'}
                            onChange={(e) =>
                              setFormSettings((prev) => ({
                                ...prev,
                                sync: {
                                  ...prev.sync,
                                  dropbox: { ...prev.sync.dropbox, path: e.target.value },
                                },
                              }))
                            }
                            placeholder="/QalamNote"
                            className={`w-full text-xs font-mono px-3 py-1.5 rounded-lg border outline-none ${
                              isLight ? 'bg-white text-slate-800 border-slate-300 focus:border-blue-500' : 'bg-slate-900 text-slate-200 border-slate-700 focus:border-blue-500'
                            }`}
                          />
                          <p className={`text-[10px] mt-1 ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                            {formSettings.language === 'id'
                              ? 'Catatan akan disinkronkan ke folder ini di Dropbox Anda.'
                              : 'Notes will be synced to this folder in your Dropbox.'}
                          </p>
                        </div>

                        <div className="pt-1 flex items-center gap-2">
                          <button
                            type="button"
                            onClick={handleTestDropbox}
                            disabled={testingDropbox}
                            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition active:scale-95 disabled:opacity-50 ${
                              isLight ? 'bg-slate-200 hover:bg-slate-300 text-slate-800 border border-slate-300' : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700'
                            }`}
                          >
                            <RefreshCw className={`w-3.5 h-3.5 ${testingDropbox ? 'animate-spin' : ''}`} />
                            <span>{testingDropbox ? t.testing : t.check_connection}</span>
                          </button>
                        </div>
                      </div>
                    ) : (
                      /* Not Connected: OAuth or Manual */
                      <div className="space-y-4">
                        {/* Method Tabs */}
                        <div className={`flex items-center p-1 rounded-lg border text-xs ${
                          isLight ? 'bg-slate-200/70 border-slate-300' : 'bg-slate-950 border-slate-800'
                        }`}>
                          <button
                            type="button"
                            onClick={() => setDropboxAuthMode('oauth')}
                            className={`flex-1 py-1.5 px-3 rounded-md font-semibold transition text-center ${
                              dropboxAuthMode === 'oauth'
                                ? 'bg-blue-600 text-white shadow-xs'
                                : isLight ? 'text-slate-600 hover:text-slate-900' : 'text-slate-400 hover:text-white'
                            }`}
                          >
                            {t.dropbox_auth_oauth}
                          </button>
                          <button
                            type="button"
                            onClick={() => setDropboxAuthMode('manual')}
                            className={`flex-1 py-1.5 px-3 rounded-md font-semibold transition text-center ${
                              dropboxAuthMode === 'manual'
                                ? 'bg-blue-600 text-white shadow-xs'
                                : isLight ? 'text-slate-600 hover:text-slate-900' : 'text-slate-400 hover:text-white'
                            }`}
                          >
                            {t.dropbox_auth_manual}
                          </button>
                        </div>

                        {dropboxAuthMode === 'oauth' ? (
                          /* Dropbox 1-Click OAuth PKCE Flow */
                          <div className="space-y-3.5">
                            <div className={`p-3 rounded-xl border text-[11px] leading-relaxed ${
                              isLight ? 'bg-blue-50/80 border-blue-200 text-blue-900' : 'bg-blue-950/30 border-blue-900/50 text-blue-300'
                            }`}>
                              {formSettings.language === 'id'
                                ? 'Otorisasi resmi Dropbox yang aman dengan pembaruan token otomatis. Masukkan App Key dari aplikasi Dropbox Anda (klik tautan Dropbox App Console di bawah jika belum punya), lalu klik tombol "Buka Halaman Otorisasi Dropbox" dan masukkan kode yang didapatkan.'
                                : 'Secure official Dropbox authorization with automatic token renewal. Enter your Dropbox App Key (or create one via the link below), click "Open Dropbox Authorization Page", grant access ("Allow"), and paste the authorization code below.'}
                            </div>

                            {/* App Key (Client ID) Input */}
                            <div>
                              <div className="flex items-center justify-between mb-1">
                                <label className={`font-semibold text-xs ${isLight ? 'text-slate-800' : 'text-slate-200'}`}>
                                  {t.dropbox_app_key_label}
                                </label>
                                <a
                                  href="https://www.dropbox.com/developers/apps"
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-[11px] text-blue-500 hover:underline inline-flex items-center gap-0.5 font-medium"
                                >
                                  Dropbox App Console <ExternalLink className="w-2.5 h-2.5" />
                                </a>
                              </div>
                              <input
                                type="text"
                                value={customAppKey}
                                onChange={(e) => setCustomAppKey(e.target.value)}
                                placeholder="Contoh: k9a4b8cd1ef2..."
                                className={`w-full text-xs font-mono px-3 py-2 rounded-lg border outline-none ${
                                  isLight ? 'bg-white text-slate-800 border-slate-300 focus:border-blue-500' : 'bg-slate-900 text-slate-200 border-slate-700 focus:border-blue-500'
                                }`}
                              />
                              <p className={`text-[10px] mt-1 ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                                {formSettings.language === 'id'
                                  ? 'App Key dari aplikasi Dropbox Anda (Scoped Access > App folder). Jika belum punya, klik tautan di kanan atas untuk membuat gratis dalam 30 detik.'
                                  : 'App Key from your Dropbox Developer App (Scoped Access > App folder). Create free in 30s via the link above.'}
                              </p>
                            </div>

                            {/* Step 1: Open Auth Page */}
                            <div className="pt-1">
                              <button
                                type="button"
                                onClick={handleOpenDropboxAuth}
                                className="w-full sm:w-auto px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 active:bg-blue-800 text-white font-semibold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-xs transition active:scale-95"
                              >
                                <ExternalLink className="w-4 h-4 shrink-0" />
                                <span>{t.dropbox_btn_authorize}</span>
                              </button>
                            </div>

                            {/* Step 2: Paste Code & Exchange */}
                            <div className="pt-2 border-t border-slate-700/30 space-y-2">
                              <label className={`block font-semibold text-xs ${isLight ? 'text-slate-800' : 'text-slate-200'}`}>
                                {t.dropbox_step2_title}:
                              </label>
                              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                                <input
                                  type="text"
                                  value={dropboxAuthCode}
                                  onChange={(e) => setDropboxAuthCode(e.target.value)}
                                  placeholder={t.dropbox_step2_placeholder}
                                  className={`flex-1 text-xs font-mono px-3 py-2 rounded-lg border outline-none ${
                                    isLight ? 'bg-white text-slate-800 border-slate-300 focus:border-blue-500' : 'bg-slate-900 text-slate-200 border-slate-700 focus:border-blue-500'
                                  }`}
                                />
                                <button
                                  type="button"
                                  onClick={handleExchangeDropboxCode}
                                  disabled={isExchangingDropboxCode}
                                  className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white font-semibold text-xs flex items-center justify-center gap-1.5 shadow-xs transition active:scale-95 disabled:opacity-50 whitespace-nowrap min-h-[38px]"
                                >
                                  {isExchangingDropboxCode ? (
                                    <>
                                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                                      <span>{formSettings.language === 'id' ? 'Menghubungkan...' : 'Connecting...'}</span>
                                    </>
                                  ) : (
                                    <>
                                      <Check className="w-3.5 h-3.5" />
                                      <span>{t.dropbox_btn_exchange}</span>
                                    </>
                                  )}
                                </button>
                              </div>
                            </div>

                            {/* Error notification */}
                            {dropboxAuthError && (
                              <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-600 text-xs flex items-center gap-2">
                                <AlertTriangle className="w-4 h-4 shrink-0 text-rose-500" />
                                <span>{dropboxAuthError}</span>
                              </div>
                            )}
                          </div>
                        ) : (
                          /* Manual Mode (Direct Access Token) */
                          <div className="space-y-3.5">
                            {/* Panduan Lengkap Mengambil Token Dropbox */}
                            <div className={`rounded-xl border p-3.5 sm:p-4 text-xs space-y-3 transition-colors ${
                              isLight ? 'bg-amber-50/80 border-amber-200 text-amber-950' : 'bg-amber-950/20 border-amber-800/40 text-amber-200'
                            }`}>
                              <div className="flex items-center justify-between font-bold text-amber-700 dark:text-amber-400">
                                <div className="flex items-center gap-1.5">
                                  <HelpCircle className="w-4 h-4 shrink-0" />
                                  <span>
                                    {formSettings.language === 'id'
                                      ? 'Panduan Mengambil Token Akses Manual Dropbox'
                                      : 'Guide: How to Generate Dropbox Access Token'}
                                  </span>
                                </div>
                                <a
                                  href="https://www.dropbox.com/developers/apps"
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-[11px] underline flex items-center gap-1 font-semibold hover:opacity-80"
                                >
                                  <span>Dropbox Developers Console</span>
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                              </div>

                              <div className="space-y-2 text-[11px] leading-relaxed">
                                {formSettings.language === 'id' ? (
                                  <>
                                    <div className="flex items-start gap-2">
                                      <span className="w-5 h-5 rounded-full bg-amber-500/20 text-amber-700 dark:text-amber-300 flex items-center justify-center font-bold shrink-0 text-[10px]">1</span>
                                      <div>
                                        <strong>Buka Portal Developer Dropbox:</strong> Buka <a href="https://www.dropbox.com/developers/apps" target="_blank" rel="noopener noreferrer" className="underline font-semibold text-blue-600 dark:text-blue-400">dropbox.com/developers/apps</a> dan masuk dengan akun Dropbox Anda.
                                      </div>
                                    </div>
                                    <div className="flex items-start gap-2">
                                      <span className="w-5 h-5 rounded-full bg-amber-500/20 text-amber-700 dark:text-amber-300 flex items-center justify-center font-bold shrink-0 text-[10px]">2</span>
                                      <div>
                                        <strong>Buat Aplikasi:</strong> Klik tombol biru <strong>"Create app"</strong> di sebelah kanan atas.
                                      </div>
                                    </div>
                                    <div className="flex items-start gap-2">
                                      <span className="w-5 h-5 rounded-full bg-amber-500/20 text-amber-700 dark:text-amber-300 flex items-center justify-center font-bold shrink-0 text-[10px]">3</span>
                                      <div>
                                        <strong>Pilih Jenis Akses:</strong>
                                        <ul className="list-disc pl-4 mt-0.5 space-y-0.5">
                                          <li>Pilih <strong>"Scoped access"</strong></li>
                                          <li>Pilih <strong>"App folder"</strong> (folder terisolasi di <code>/Apps/QalamNote</code> yang aman)</li>
                                          <li>Beri nama aplikasi (misal: <code>Qalam Notes - Nama Anda</code>), lalu klik tombol <strong>"Create app"</strong></li>
                                        </ul>
                                      </div>
                                    </div>
                                    <div className="flex items-start gap-2">
                                      <span className="w-5 h-5 rounded-full bg-amber-500/20 text-amber-700 dark:text-amber-300 flex items-center justify-center font-bold shrink-0 text-[10px]">4</span>
                                      <div>
                                        <strong className="text-amber-800 dark:text-amber-300">PENTING - Atur Izin (Permissions):</strong> Buka tab <strong>"Permissions"</strong>, centang izin:
                                        <div className="font-mono text-[10px] my-1 bg-black/5 dark:bg-black/30 p-2 rounded border border-amber-500/20 space-y-0.5">
                                          <div>&bull; <code>files.content.write</code> (Menyimpan & mengunggah berkas catatan)</div>
                                          <div>&bull; <code>files.content.read</code> (Membaca berkas catatan tersinkron)</div>
                                          <div>&bull; <code>account_info.read</code> (Melihat info profil pengguna)</div>
                                        </div>
                                        Lalu klik tombol <strong>"Submit"</strong> di bagian bawah halaman untuk menyimpan permissions!
                                      </div>
                                    </div>
                                    <div className="flex items-start gap-2">
                                      <span className="w-5 h-5 rounded-full bg-amber-500/20 text-amber-700 dark:text-amber-300 flex items-center justify-center font-bold shrink-0 text-[10px]">5</span>
                                      <div>
                                        <strong>Hasilkan Token:</strong> Buka tab <strong>"Settings"</strong>, gulir ke bagian <strong>"Generated access token"</strong>, lalu klik tombol <strong>"Generate"</strong>. Salin token panjang yang berawalan <code>sl...</code> dan tempelkan ke kolom input di bawah ini.
                                      </div>
                                    </div>
                                  </>
                                ) : (
                                  <>
                                    <div className="flex items-start gap-2">
                                      <span className="w-5 h-5 rounded-full bg-amber-500/20 text-amber-700 dark:text-amber-300 flex items-center justify-center font-bold shrink-0 text-[10px]">1</span>
                                      <div>
                                        <strong>Open Dropbox Developers:</strong> Go to <a href="https://www.dropbox.com/developers/apps" target="_blank" rel="noopener noreferrer" className="underline font-semibold text-blue-600 dark:text-blue-400">dropbox.com/developers/apps</a> and sign in.
                                      </div>
                                    </div>
                                    <div className="flex items-start gap-2">
                                      <span className="w-5 h-5 rounded-full bg-amber-500/20 text-amber-700 dark:text-amber-300 flex items-center justify-center font-bold shrink-0 text-[10px]">2</span>
                                      <div>
                                        <strong>Create App:</strong> Click the blue <strong>"Create app"</strong> button in the top right.
                                      </div>
                                    </div>
                                    <div className="flex items-start gap-2">
                                      <span className="w-5 h-5 rounded-full bg-amber-500/20 text-amber-700 dark:text-amber-300 flex items-center justify-center font-bold shrink-0 text-[10px]">3</span>
                                      <div>
                                        <strong>Choose Settings:</strong>
                                        <ul className="list-disc pl-4 mt-0.5 space-y-0.5">
                                          <li>Select <strong>"Scoped access"</strong></li>
                                          <li>Select <strong>"App folder"</strong> (creates safe <code>/Apps/QalamNote</code>)</li>
                                          <li>Name your app (e.g. <code>Qalam Notes - My App</code>) and click <strong>"Create app"</strong></li>
                                        </ul>
                                      </div>
                                    </div>
                                    <div className="flex items-start gap-2">
                                      <span className="w-5 h-5 rounded-full bg-amber-500/20 text-amber-700 dark:text-amber-300 flex items-center justify-center font-bold shrink-0 text-[10px]">4</span>
                                      <div>
                                        <strong className="text-amber-800 dark:text-amber-300">CRITICAL - Set Permissions:</strong> Go to the <strong>"Permissions"</strong> tab, check:
                                        <div className="font-mono text-[10px] my-1 bg-black/5 dark:bg-black/30 p-2 rounded border border-amber-500/20 space-y-0.5">
                                          <div>&bull; <code>files.content.write</code> (to save and upload notes)</div>
                                          <div>&bull; <code>files.content.read</code> (to download synced notes)</div>
                                          <div>&bull; <code>account_info.read</code> (to verify account display)</div>
                                        </div>
                                        Then click <strong>"Submit"</strong> at the bottom of the permissions tab!
                                      </div>
                                    </div>
                                    <div className="flex items-start gap-2">
                                      <span className="w-5 h-5 rounded-full bg-amber-500/20 text-amber-700 dark:text-amber-300 flex items-center justify-center font-bold shrink-0 text-[10px]">5</span>
                                      <div>
                                        <strong>Generate Access Token:</strong> Return to the <strong>"Settings"</strong> tab, scroll to <strong>"Generated access token"</strong>, click <strong>"Generate"</strong>, and copy the long token starting with <code>sl...</code> into the input field below.
                                      </div>
                                    </div>
                                  </>
                                )}
                              </div>
                            </div>

                            <div>
                              <label className={`block font-semibold text-xs mb-1 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                                {t.dropbox_token_label}
                              </label>
                              <input
                                type="password"
                                value={formSettings.sync.dropbox.access_token}
                                onChange={(e) =>
                                  setFormSettings((prev) => ({
                                    ...prev,
                                    sync: {
                                      ...prev.sync,
                                      dropbox: { ...prev.sync.dropbox, access_token: e.target.value },
                                    },
                                  }))
                                }
                                placeholder="sl.u.AF3j..."
                                className={`w-full text-xs px-3 py-2 rounded-lg border font-mono outline-none ${
                                  isLight ? 'bg-white text-slate-800 border-slate-300 focus:border-blue-500' : 'bg-slate-900 text-slate-200 border-slate-700 focus:border-blue-500'
                                }`}
                              />
                              <p className={`text-[10px] mt-1 ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                                {t.dropbox_token_desc}
                              </p>
                            </div>

                            <div className="pt-1 flex items-center justify-between">
                              <button
                                type="button"
                                onClick={handleTestDropbox}
                                disabled={testingDropbox}
                                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition active:scale-95 disabled:opacity-50 ${
                                  isLight ? 'bg-slate-200 hover:bg-slate-300 text-slate-800 border border-slate-300' : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700'
                                }`}
                              >
                                <RefreshCw className={`w-3.5 h-3.5 ${testingDropbox ? 'animate-spin' : ''}`} />
                                <span>{testingDropbox ? t.testing : t.check_connection}</span>
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    {dropboxTestResult && (
                      <div
                        className={`p-3 rounded-lg text-xs border flex items-center gap-2 ${
                          dropboxTestResult.success
                            ? isLight
                              ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                              : 'bg-emerald-950/40 border-emerald-800 text-emerald-300'
                            : isLight
                            ? 'bg-amber-50 border-amber-300 text-amber-900'
                            : 'bg-amber-950/40 border-amber-800 text-amber-300'
                        }`}
                      >
                        {dropboxTestResult.success ? (
                          <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-500" />
                        ) : (
                          <AlertTriangle className="w-4 h-4 shrink-0 text-amber-500" />
                        )}
                        <span>{dropboxTestResult.message}</span>
                      </div>
                    )}
                  </div>
                )}

                {/* Cloudflare Worker Sync Settings */}
                {formSettings.sync.target === 'cloudflare' && (
                  <div className={`rounded-xl border p-4 sm:p-5 space-y-3.5 transition-colors ${
                    isLight ? 'bg-slate-50 border-slate-200 text-slate-800' : 'bg-slate-900/60 border-slate-800 text-slate-200'
                  }`}>
                    <div className="flex items-center gap-2 text-amber-500 font-bold text-xs sm:text-sm border-b border-slate-700/30 pb-2">
                      <Zap className="w-4 h-4" />
                      <span>{t.cloudflare_sync_config}</span>
                    </div>

                    <p className={`text-xs ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
                      {t.cloudflare_sync_hint}
                    </p>

                    <div>
                      <label className={`block font-medium text-xs mb-1 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                        {t.cloudflare_sync_url_label}
                      </label>
                      <input
                        type="url"
                        value={formSettings.sync.cloudflare?.url || ''}
                        onChange={(e) =>
                          setFormSettings((prev) => ({
                            ...prev,
                            sync: {
                              ...prev.sync,
                              cloudflare: {
                                ...(prev.sync.cloudflare || { url: '', token: '' }),
                                url: e.target.value,
                              },
                            },
                          }))
                        }
                        placeholder="https://qalam-sync.username.workers.dev"
                        className={`w-full text-xs font-mono px-3 py-2 rounded-lg border outline-none ${
                          isLight ? 'bg-white text-slate-800 border-slate-300 focus:border-blue-500' : 'bg-slate-900 text-slate-200 border-slate-700 focus:border-blue-500'
                        }`}
                      />
                    </div>

                    <div>
                      <label className={`block font-medium text-xs mb-1 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                        {t.cloudflare_sync_token_label}
                      </label>
                      <input
                        type="password"
                        value={formSettings.sync.cloudflare?.token || ''}
                        onChange={(e) =>
                          setFormSettings((prev) => ({
                            ...prev,
                            sync: {
                              ...prev.sync,
                              cloudflare: {
                                ...(prev.sync.cloudflare || { url: '', token: '' }),
                                token: e.target.value,
                              },
                            },
                          }))
                        }
                        placeholder={formSettings.language === 'id' ? 'Wajib: Token rahasia SYNC_TOKEN (min 32 karakter)' : 'Required: Secret SYNC_TOKEN (min 32 chars)'}
                        className={`w-full text-xs font-mono px-3 py-2 rounded-lg border outline-none ${
                          isLight ? 'bg-white text-slate-800 border-slate-300 focus:border-blue-500' : 'bg-slate-900 text-slate-200 border-slate-700 focus:border-blue-500'
                        }`}
                      />
                    </div>

                    <div className="pt-1 flex items-center justify-between">
                      <button
                        type="button"
                        onClick={handleTestCloudflare}
                        disabled={testingCloudflare}
                        className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition active:scale-95 disabled:opacity-50 ${
                          isLight ? 'bg-slate-200 hover:bg-slate-300 text-slate-800 border border-slate-300' : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700'
                        }`}
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${testingCloudflare ? 'animate-spin' : ''}`} />
                        <span>{testingCloudflare ? t.testing : t.test_cloudflare_sync}</span>
                      </button>
                    </div>

                    {cloudflareTestResult && (
                      <div
                        className={`p-3 rounded-lg text-xs border flex items-center gap-2 ${
                          cloudflareTestResult.success
                            ? isLight
                              ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                              : 'bg-emerald-950/40 border-emerald-800 text-emerald-300'
                            : isLight
                            ? 'bg-amber-50 border-amber-300 text-amber-900'
                            : 'bg-amber-950/40 border-amber-800 text-amber-300'
                        }`}
                      >
                        {cloudflareTestResult.success ? (
                          <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-500" />
                        ) : (
                          <AlertTriangle className="w-4 h-4 shrink-0 text-amber-500" />
                        )}
                        <span>{cloudflareTestResult.message}</span>
                      </div>
                    )}
                  </div>
                )}

                {/* Custom Self-Hosted Sync Settings */}
                {formSettings.sync.target === 'custom' && (
                  <div className={`rounded-xl border p-4 sm:p-5 space-y-3.5 transition-colors ${
                    isLight ? 'bg-slate-50 border-slate-200 text-slate-800' : 'bg-slate-900/60 border-slate-800 text-slate-200'
                  }`}>
                    <div className="flex items-center gap-2 text-purple-500 font-bold text-xs sm:text-sm border-b border-slate-700/30 pb-2">
                      <Server className="w-4 h-4" />
                      <span>{t.custom_sync_config}</span>
                    </div>

                    <p className={`text-xs ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
                      {t.custom_sync_hint}
                    </p>

                    <div>
                      <label className={`block font-medium text-xs mb-1 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                        {t.custom_sync_url_label}
                      </label>
                      <input
                        type="url"
                        value={formSettings.sync.custom?.url || ''}
                        onChange={(e) =>
                          setFormSettings((prev) => ({
                            ...prev,
                            sync: {
                              ...prev.sync,
                              custom: {
                                ...(prev.sync.custom || { url: '', token: '' }),
                                url: e.target.value,
                              },
                            },
                          }))
                        }
                        placeholder="https://api.domain-anda.com"
                        className={`w-full text-xs font-mono px-3 py-2 rounded-lg border outline-none ${
                          isLight ? 'bg-white text-slate-800 border-slate-300 focus:border-blue-500' : 'bg-slate-900 text-slate-200 border-slate-700 focus:border-blue-500'
                        }`}
                      />
                    </div>

                    <div>
                      <label className={`block font-medium text-xs mb-1 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                        {t.custom_sync_token_label}
                      </label>
                      <input
                        type="password"
                        value={formSettings.sync.custom?.token || ''}
                        onChange={(e) =>
                          setFormSettings((prev) => ({
                            ...prev,
                            sync: {
                              ...prev.sync,
                              custom: {
                                ...(prev.sync.custom || { url: '', token: '' }),
                                token: e.target.value,
                              },
                            },
                          }))
                        }
                        placeholder={formSettings.language === 'id' ? 'Wajib: Token rahasia SYNC_TOKEN (min 32 karakter)' : 'Required: Secret SYNC_TOKEN (min 32 chars)'}
                        className={`w-full text-xs font-mono px-3 py-2 rounded-lg border outline-none ${
                          isLight ? 'bg-white text-slate-800 border-slate-300 focus:border-blue-500' : 'bg-slate-900 text-slate-200 border-slate-700 focus:border-blue-500'
                        }`}
                      />
                    </div>

                    <div className="pt-1 flex items-center justify-between">
                      <button
                        type="button"
                        onClick={handleTestCustom}
                        disabled={testingCustom}
                        className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition active:scale-95 disabled:opacity-50 ${
                          isLight ? 'bg-slate-200 hover:bg-slate-300 text-slate-800 border border-slate-300' : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700'
                        }`}
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${testingCustom ? 'animate-spin' : ''}`} />
                        <span>{testingCustom ? t.testing : t.test_custom_sync}</span>
                      </button>
                    </div>

                    {customTestResult && (
                      <div
                        className={`p-3 rounded-lg text-xs border flex items-center gap-2 ${
                          customTestResult.success
                            ? isLight
                              ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                              : 'bg-emerald-950/40 border-emerald-800 text-emerald-300'
                            : isLight
                            ? 'bg-amber-50 border-amber-300 text-amber-900'
                            : 'bg-amber-950/40 border-amber-800 text-amber-300'
                        }`}
                      >
                        {customTestResult.success ? (
                          <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-500" />
                        ) : (
                          <AlertTriangle className="w-4 h-4 shrink-0 text-amber-500" />
                        )}
                        <span>{customTestResult.message}</span>
                      </div>
                    )}
                  </div>
                )}

                {/* CROSS-DEVICE PAIRING CODE (KODE PAIRING ANTAR-PERANGKAT) */}
                <div className={`rounded-xl border p-4 sm:p-5 space-y-4 transition-colors ${
                  isLight ? 'bg-slate-50 border-slate-200 text-slate-800' : 'bg-slate-900/60 border-slate-800 text-slate-200'
                }`}>
                  <div className="flex items-center justify-between border-b border-slate-700/30 pb-2">
                    <div className="flex items-center gap-2 font-bold text-xs sm:text-sm text-purple-600 dark:text-purple-400">
                      <Smartphone className="w-4 h-4 shrink-0" />
                      <span>{t.pairing_title}</span>
                    </div>
                    <span className={`text-xs font-medium ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                      WebDAV · Dropbox · Cloudflare · Self-Host
                    </span>
                  </div>

                  <p className={`text-xs leading-relaxed ${isLight ? 'text-slate-600' : 'text-slate-300'}`}>
                    {t.pairing_desc}
                  </p>

                  {/* Pairing Actions: 2 Columns */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
                    {/* 1. Bagikan / Salin dari Perangkat Ini */}
                    <div className={`p-3.5 rounded-xl border flex flex-col justify-between space-y-3 ${
                      isLight ? 'bg-white border-slate-200 shadow-2xs' : 'bg-slate-950/60 border-slate-800'
                    }`}>
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <span className="font-semibold text-xs flex items-center gap-1.5">
                            <Share2 className="w-3.5 h-3.5 text-blue-500" />
                            <span>{t.pairing_export_label}</span>
                          </span>
                          {formSettings.sync.target !== 'disabled' && (
                            <span className={`text-[10px] uppercase font-bold px-1.5 py-0.5 rounded ${
                              isLight ? 'bg-blue-100 text-blue-700' : 'bg-blue-500/10 text-blue-400'
                            }`}>
                              {formSettings.sync.target}
                            </span>
                          )}
                        </div>
                        <p className={`text-[11px] leading-normal ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                          {formSettings.language === 'id'
                            ? 'Buat kode pairing untuk menyalin konfigurasi sinkronisasi perangkat ini ke ponsel atau komputer lain.'
                            : 'Generate a pairing code to copy this device’s sync settings to your phone or another computer.'}
                        </p>
                      </div>

                      {pairingCodeOutput ? (
                        <div className="space-y-2.5 min-w-0">
                          <div className="flex items-center gap-1 flex-nowrap w-full min-w-0">
                            <input
                              id={pairingOutId}
                              type="text"
                              readOnly
                              value={pairingCodeOutput}
                              aria-label={t.pairing_export_label}
                              className={`flex-1 min-w-0 text-[11px] font-mono px-2 py-1.5 rounded-lg border outline-none select-all truncate ${
                                isLight ? 'bg-slate-100 text-slate-800 border-slate-300' : 'bg-slate-900 text-slate-200 border-slate-700'
                              }`}
                            />
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard.writeText(pairingCodeOutput);
                                setPairingCodeCopied(true);
                                setTimeout(() => setPairingCodeCopied(false), 2000);
                              }}
                              title={formSettings.language === 'id' ? 'Salin Kode Pairing' : 'Copy Pairing Code'}
                              className={`shrink-0 py-1.5 px-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1 whitespace-nowrap transition active:scale-95 ${
                                pairingCodeCopied
                                  ? 'bg-emerald-600 text-white shadow-2xs'
                                  : 'bg-blue-600 hover:bg-blue-700 text-white shadow-2xs'
                              }`}
                            >
                              {pairingCodeCopied ? (
                                <>
                                  <Check className="w-3.5 h-3.5 text-emerald-200 shrink-0" aria-hidden="true" />
                                  <span className="whitespace-nowrap">{formSettings.language === 'id' ? 'Tersalin' : 'Copied'}</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                  <span className="whitespace-nowrap">{formSettings.language === 'id' ? 'Salin' : 'Copy'}</span>
                                </>
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={handleGeneratePairing}
                              disabled={generatingPairing}
                              aria-label={formSettings.language === 'id' ? 'Buat Ulang Kode & PIN' : 'Regenerate Code & PIN'}
                              title={formSettings.language === 'id' ? 'Buat Ulang Kode & PIN' : 'Regenerate Code & PIN'}
                              className={`p-1.5 rounded-lg text-xs font-medium border shrink-0 transition ${
                                isLight
                                  ? 'border-slate-300 hover:bg-slate-100 text-slate-600 hover:text-slate-900'
                                  : 'border-slate-700 hover:bg-slate-800 text-slate-300 hover:text-white'
                              }`}
                            >
                              <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${generatingPairing ? 'animate-spin' : ''}`} aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setPairingCodeOutput('');
                                setPairingPinOutput('');
                              }}
                              aria-label={formSettings.language === 'id' ? 'Tutup / Reset Kode Pairing' : 'Close / Reset Pairing Code'}
                              title={formSettings.language === 'id' ? 'Tutup / Reset' : 'Close / Reset'}
                              className={`p-1.5 rounded-lg text-xs font-medium border shrink-0 transition ${
                                isLight
                                  ? 'border-slate-300 hover:bg-slate-100 text-slate-600 hover:text-slate-900'
                                  : 'border-slate-700 hover:bg-slate-800 text-slate-300 hover:text-white'
                              }`}
                            >
                              <X className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            </button>
                          </div>

                          {pairingPinOutput && (
                            <div className={`p-2.5 rounded-lg border flex items-center justify-between gap-2 ${
                              isLight ? 'bg-amber-50 border-amber-300 text-amber-950' : 'bg-amber-950/40 border-amber-700/60 text-amber-200'
                            }`}>
                              <div className="space-y-0.5">
                                <span className="block text-[10px] font-semibold uppercase tracking-wide opacity-80">
                                  {formSettings.language === 'id' ? 'PIN 6 Digit (Berlaku 10 Menit)' : '6-Digit PIN (Valid 10 Min)'}
                                </span>
                                <span className="font-mono text-base font-bold tracking-[0.25em] select-all">
                                  {pairingPinOutput}
                                </span>
                              </div>
                              <ShieldCheck className="w-4 h-4 shrink-0 text-amber-500" aria-hidden="true" />
                            </div>
                          )}

                          <p className="text-[10px] text-emerald-600 dark:text-emerald-400 font-medium leading-tight">
                            {formSettings.language === 'id'
                              ? '✓ Payload terenkripsi AES-GCM (PBKDF2 600.000 iterasi). Bagikan PIN 6 digit secara terpisah.'
                              : '✓ AES-GCM encrypted payload (PBKDF2 600,000 iterations). Share the 6-digit PIN separately.'}
                          </p>
                        </div>
                      ) : (
                        <div className="flex items-center gap-1.5 flex-nowrap w-full min-w-0">
                          <input
                            type="text"
                            readOnly
                            disabled
                            aria-label={t.pairing_export_label}
                            placeholder={formSettings.language === 'id' ? 'Klik tombol untuk membuat...' : 'Click button to generate...'}
                            className={`flex-1 min-w-0 text-[11px] font-mono px-2 py-1.5 rounded-lg border outline-none cursor-not-allowed truncate ${
                              isLight ? 'bg-slate-100 text-slate-700 placeholder:text-slate-500 border-slate-300' : 'bg-slate-900 text-slate-300 border-slate-800'
                            }`}
                          />
                          <button
                            type="button"
                            onClick={handleGeneratePairing}
                            disabled={formSettings.sync.target === 'disabled' || generatingPairing}
                            className={`shrink-0 py-1.5 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap transition active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed ${
                              isLight
                                ? 'bg-blue-600 hover:bg-blue-700 text-white shadow-2xs'
                                : 'bg-blue-600 hover:bg-blue-500 text-white'
                            }`}
                          >
                            {generatingPairing ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
                            ) : (
                              <Share2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            )}
                            <span className="whitespace-nowrap">{t.pairing_generate_btn}</span>
                          </button>
                        </div>
                      )}
                    </div>

                    {/* 2. Sambungkan dari Kode Pairing Perangkat Lain */}
                    <div className={`p-3.5 rounded-xl border flex flex-col justify-between space-y-3 ${
                      isLight ? 'bg-white border-slate-200 shadow-2xs' : 'bg-slate-950/60 border-slate-800'
                    }`}>
                      <div>
                        <span className="font-semibold text-xs flex items-center gap-1.5 mb-1">
                          <Smartphone className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400" aria-hidden="true" />
                          <span>{t.pairing_import_title}</span>
                        </span>
                        <p className={`text-[11px] leading-normal ${isLight ? 'text-slate-600' : 'text-slate-300'}`}>
                          {formSettings.language === 'id'
                            ? 'Tempel kode pairing QLMSYNC2_ beserta PIN 6 digit dari perangkat pertama (berlaku 10 menit).'
                            : 'Paste the QLMSYNC2_ pairing code and 6-digit PIN from your first device (valid 10 min).'}
                        </p>
                      </div>

                      <div className="space-y-2 w-full min-w-0">
                        <input
                          id={pairingInCodeId}
                          type="text"
                          value={pairingInputCode}
                          onChange={(e) => setPairingInputCode(e.target.value)}
                          aria-label={t.pairing_import_title}
                          placeholder={t.pairing_import_placeholder}
                          className={`w-full text-[11px] font-mono px-2.5 py-1.5 rounded-lg border outline-none select-all truncate ${
                            isLight ? 'bg-white text-slate-800 border-slate-300 focus:border-purple-500' : 'bg-slate-900 text-slate-200 border-slate-700 focus:border-purple-500'
                          }`}
                        />
                        <div className="flex items-center gap-1.5 flex-nowrap w-full min-w-0">
                          <input
                            id={pairingInPinId}
                            type="text"
                            inputMode="numeric"
                            maxLength={6}
                            value={pairingInputPin}
                            onChange={(e) => setPairingInputPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                            aria-label={formSettings.language === 'id' ? 'PIN 6 digit' : '6-digit PIN'}
                            placeholder={formSettings.language === 'id' ? 'PIN 6 digit' : '6-digit PIN'}
                            className={`flex-1 min-w-0 text-xs font-mono tracking-widest px-2.5 py-1.5 rounded-lg border outline-none ${
                              isLight ? 'bg-white text-slate-800 border-slate-300 focus:border-purple-500' : 'bg-slate-900 text-slate-200 border-slate-700 focus:border-purple-500'
                            }`}
                          />
                          <button
                            type="button"
                            onClick={handleApplyPairing}
                            disabled={!pairingInputCode.trim() || pairingInputPin.trim().length !== 6 || applyingPairing}
                            className={`shrink-0 py-1.5 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap transition active:scale-95 disabled:cursor-not-allowed ${
                              !pairingInputCode.trim() || pairingInputPin.trim().length !== 6 || applyingPairing
                                ? isLight
                                  ? 'bg-slate-200 text-slate-500 border border-slate-200'
                                  : 'bg-slate-800 text-slate-400 border border-slate-700'
                                : isLight
                                ? 'bg-purple-600 hover:bg-purple-700 text-white shadow-2xs'
                                : 'bg-purple-600 hover:bg-purple-500 text-white'
                            }`}
                          >
                            {applyingPairing ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
                            ) : (
                              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            )}
                            <span className="whitespace-nowrap">{formSettings.language === 'id' ? 'Terapkan' : 'Apply'}</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Pairing message notification */}
                  {pairingMessage && (
                    <div
                      role={pairingMessage.isError ? 'alert' : 'status'}
                      className={`p-3 rounded-lg text-xs border flex items-center gap-2 animate-in fade-in duration-200 ${
                        pairingMessage.isError
                          ? isLight
                            ? 'bg-amber-50 border-amber-300 text-amber-900'
                            : 'bg-amber-950/40 border-amber-800 text-amber-300'
                          : isLight
                          ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                          : 'bg-emerald-950/40 border-emerald-800 text-emerald-300'
                      }`}
                    >
                      {pairingMessage.isError ? (
                        <AlertTriangle className="w-4 h-4 shrink-0 text-amber-500" aria-hidden="true" />
                      ) : (
                        <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-500" aria-hidden="true" />
                      )}
                      <span>{pairingMessage.text}</span>
                    </div>
                  )}
                </div>

                {/* Sync Safety Backup Recovery */}
                <div
                  className={`rounded-xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                    isLight ? 'bg-slate-50 border-slate-200 text-slate-800' : 'bg-slate-900/60 border-slate-800 text-slate-200'
                  }`}
                >
                  <div className="space-y-0.5 min-w-0">
                    <div className="text-xs font-semibold flex items-center gap-1.5">
                      <History className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      <span>{t.sync_backup_modal_title}</span>
                    </div>
                    <p className={`text-[11px] leading-snug ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                      {t.restore_sync_backup_desc}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsSyncBackupModalOpen(true)}
                    className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition active:scale-95 ${
                      isLight
                        ? 'bg-amber-600 hover:bg-amber-700 text-white'
                        : 'bg-amber-600/90 hover:bg-amber-500 text-white'
                    }`}
                  >
                    <History className="w-3.5 h-3.5 shrink-0" />
                    <span>{t.restore_sync_backup_btn}</span>
                  </button>
                </div>
              </div>
            )}

            {/* ENCRYPTION TAB (E2EE) */}
            {activeTab === 'encryption' && (
              <div className="space-y-4">
                <h4 className="text-sm font-semibold text-white border-b border-slate-700/80 pb-2">
                  {t.e2ee_title}
                </h4>

                <div className="rounded-lg bg-blue-950/30 border border-blue-800/40 p-3.5 text-slate-300 space-y-1">
                  <div className="flex items-center gap-2 font-semibold text-blue-300">
                    <ShieldCheck className="w-4 h-4 text-blue-400" />
                    <span>{t.e2ee_desc_title}</span>
                  </div>
                  <p className="text-[11px] text-slate-300 leading-relaxed">
                    {t.e2ee_desc_body}
                  </p>
                </div>

                {formSettings.e2ee.enabled ? (
                  <div className="space-y-3 rounded-lg bg-slate-900/60 border border-slate-800 p-4">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-white">{t.e2ee_status_label}</span>
                      <span
                        className={`px-2 py-0.5 rounded text-xs font-medium ${
                          isVaultUnlocked
                            ? 'bg-emerald-950 text-emerald-400 border border-emerald-800'
                            : 'bg-amber-950 text-amber-400 border border-amber-800'
                        }`}
                      >
                        {isVaultUnlocked ? t.e2ee_vault_unlocked : t.e2ee_vault_locked}
                      </span>
                    </div>

                    {isVaultUnlocked ? (
                      <div className="space-y-3">
                        <p className="text-slate-400 text-xs">
                          {t.vault_unlocked_desc}
                        </p>
                        <button
                          type="button"
                          onClick={handleLockVault}
                          className="px-3.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 active:scale-95 text-white font-medium text-xs flex items-center gap-1.5 transition shadow-sm"
                        >
                          <Lock className="w-3.5 h-3.5" />
                          <span>{t.lock_vault}</span>
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        <label htmlFor={e2eeUnlockPwdId} className="block text-slate-300 text-xs">{t.enter_master_password_to_unlock}</label>
                        <div className="flex items-center gap-2">
                          <input
                            id={e2eeUnlockPwdId}
                            type="password"
                            value={masterPasswordInput}
                            onChange={(e) => setMasterPasswordInput(e.target.value)}
                            placeholder={t.master_password_placeholder}
                            className="flex-1 bg-slate-900 text-xs text-slate-200 px-3 py-1.5 rounded-lg border border-slate-700 outline-none focus:border-blue-500"
                          />
                          <button
                            type="button"
                            onClick={handleUnlockVault}
                            className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 active:scale-95 text-white font-medium text-xs flex items-center gap-1.5 transition shadow-sm"
                          >
                            <Key className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>{t.unlock}</span>
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Key Derivation Security Parameters & Upgrade Section */}
                    {(() => {
                      const currentIterations = formSettings.e2ee.kdf?.iterations ?? LEGACY_KDF_ITERATIONS;
                      const isLegacyKdf = currentIterations < NEW_KDF_ITERATIONS || Boolean(formSettings.e2ee.verifier_hash);
                      return (
                        <div className="pt-3 border-t border-slate-800 space-y-2.5">
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <div>
                              <span className="block text-xs font-semibold text-slate-200">
                                {language === 'id' ? 'Kekuatan Derivasi Kunci (KDF)' : 'Key Derivation Strength (KDF)'}
                              </span>
                              <span className="text-[11px] text-slate-300 font-mono">
                                {formSettings.e2ee.kdf?.alg || 'PBKDF2-SHA256'} · {currentIterations.toLocaleString()} {language === 'id' ? 'iterasi' : 'iterations'}
                              </span>
                            </div>
                            {isLegacyKdf ? (
                              <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-amber-950/60 text-amber-300 border border-amber-700/60">
                                {language === 'id' ? 'Standar Lama (100k)' : 'Legacy (100k)'}
                              </span>
                            ) : (
                              <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-emerald-950/60 text-emerald-300 border border-emerald-700/60">
                                {language === 'id' ? 'Standar Baru (600k + AAD v2)' : 'Hardened (600k + AAD v2)'}
                              </span>
                            )}
                          </div>

                          {!showKdfUpgradePrompt ? (
                            <button
                              type="button"
                              onClick={() => setShowKdfUpgradePrompt(true)}
                              className="px-3.5 py-1.5 rounded-lg bg-blue-600/20 hover:bg-blue-600/30 text-blue-300 border border-blue-500/40 font-medium text-xs flex items-center gap-1.5 transition"
                            >
                              <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>
                                {language === 'id' ? 'Tingkatkan keamanan kunci' : 'Upgrade key security'}
                              </span>
                            </button>
                          ) : (
                            <div className="p-3 rounded-lg bg-slate-950/70 border border-slate-700 space-y-2.5">
                              <p className="text-[11px] text-slate-300 leading-relaxed">
                                {language === 'id'
                                  ? 'Masukkan kata sandi utama Anda untuk mendekripsi semua catatan terenkripsi, menurunkan kunci baru (PBKDF2 600.000 iterasi), dan mengenkripsi ulang dengan pengikatan AAD v2. Sinkronisasi dijeda selama proses ini.'
                                  : 'Enter your master password to decrypt all encrypted notes, derive a new key (PBKDF2 600,000 iterations), and re-encrypt with v2 AAD binding. Sync is paused during this upgrade.'}
                              </p>
                              <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
                                <input
                                  id={e2eeUpgradePwdId}
                                  type="password"
                                  value={kdfUpgradePassword}
                                  disabled={isUpgradingKdf}
                                  onChange={(e) => setKdfUpgradePassword(e.target.value)}
                                  aria-label={t.master_password}
                                  placeholder={t.master_password_placeholder}
                                  className="flex-1 min-w-[160px] bg-slate-900 text-xs text-slate-200 px-3 py-1.5 rounded-lg border border-slate-700 outline-none focus:border-blue-500 disabled:opacity-50"
                                />
                                <button
                                  type="button"
                                  disabled={isUpgradingKdf || !kdfUpgradePassword}
                                  onClick={handleUpgradeKdfSecurity}
                                  className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-semibold text-xs flex items-center gap-1.5 transition disabled:opacity-50"
                                >
                                  {isUpgradingKdf && <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />}
                                  <span>
                                    {isUpgradingKdf
                                      ? (language === 'id' ? 'Memproses...' : 'Upgrading...')
                                      : (language === 'id' ? 'Jalankan Peningkatan' : 'Run Upgrade')}
                                  </span>
                                </button>
                                {!isUpgradingKdf && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setShowKdfUpgradePrompt(false);
                                      setKdfUpgradePassword('');
                                    }}
                                    className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs transition"
                                  >
                                    {t.cancel}
                                  </button>
                                )}
                              </div>

                              {isUpgradingKdf && kdfUpgradeProgress && (
                                <div role="status" className="space-y-1 pt-1">
                                  <div className="flex items-center justify-between text-[11px] text-blue-300">
                                    <span>
                                      {kdfUpgradeProgress.stage === 'verifying'
                                        ? (language === 'id' ? 'Memverifikasi kata sandi...' : 'Verifying passphrase...')
                                        : kdfUpgradeProgress.stage === 'decrypting'
                                        ? (language === 'id' ? `Mendekripsi catatan (${kdfUpgradeProgress.current}/${kdfUpgradeProgress.total})...` : `Decrypting notes (${kdfUpgradeProgress.current}/${kdfUpgradeProgress.total})...`)
                                        : kdfUpgradeProgress.stage === 'deriving'
                                        ? (language === 'id' ? 'Menurunkan kunci 600.000 iterasi...' : 'Deriving 600,000-iteration key...')
                                        : kdfUpgradeProgress.stage === 'reencrypting'
                                        ? (language === 'id' ? `Mengenkripsi ulang AAD v2 (${kdfUpgradeProgress.current}/${kdfUpgradeProgress.total})...` : `Re-encrypting v2 AAD (${kdfUpgradeProgress.current}/${kdfUpgradeProgress.total})...`)
                                        : (language === 'id' ? 'Menyimpan konfigurasi secara atomik...' : 'Atomically saving config & notes...')}
                                    </span>
                                    {kdfUpgradeProgress.total > 0 && (
                                      <span className="font-mono">
                                        {Math.round((kdfUpgradeProgress.current / kdfUpgradeProgress.total) * 100)}%
                                      </span>
                                    )}
                                  </div>
                                  <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
                                    <div
                                      className="h-full bg-blue-500 transition-all duration-150"
                                      style={{
                                        width: `${kdfUpgradeProgress.total > 0 ? Math.max(8, Math.round((kdfUpgradeProgress.current / kdfUpgradeProgress.total) * 100)) : 50}%`,
                                      }}
                                    />
                                  </div>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })()}

                    {/* Inactivity Auto-Lock Timer (Always visible and configurable) */}
                    <div className="pt-3 border-t border-slate-800 space-y-2">
                      <div>
                        <label htmlFor={autoLockId} className="block text-xs font-semibold text-slate-200">
                          {language === 'id' ? 'Kunci Otomatis saat Tidak Aktif (Inactivity Auto-Lock)' : 'Inactivity Auto-Lock Timer'}
                        </label>
                        <p className="text-[11px] text-slate-300 mt-0.5 leading-relaxed">
                          {language === 'id'
                            ? 'Otomatis mengunci brankas jika tidak ada interaksi mouse/keyboard atau tab browser tidak aktif untuk mengamankan data Anda.'
                            : 'Automatically lock encrypted vault after user inactivity or tab switching to secure your sensitive data.'}
                        </p>
                      </div>
                      <select
                        id={autoLockId}
                        value={formSettings.e2ee.auto_lock_minutes ?? 15}
                        onChange={(e) => {
                          const val = parseInt(e.target.value, 10);
                          const updatedE2EE = {
                            ...formSettings.e2ee,
                            auto_lock_minutes: val,
                          };
                          setFormSettings((prev) => ({
                            ...prev,
                            e2ee: updatedE2EE,
                          }));
                          onSaveSettings({ e2ee: updatedE2EE });
                        }}
                        className="bg-slate-900 text-xs text-slate-200 px-3 py-2 rounded-lg border border-slate-700 outline-none focus:border-blue-500 w-full sm:max-w-xs"
                      >
                        <option value={0}>{language === 'id' ? 'Nonaktif (Hanya Kunci Manual)' : 'Disabled (Manual Lock Only)'}</option>
                        <option value={1}>{language === 'id' ? '1 Menit (Maksimal)' : '1 Minute (Strict)'}</option>
                        <option value={5}>5 {language === 'id' ? 'Menit (Cepat)' : 'Minutes (Fast)'}</option>
                        <option value={15}>15 {language === 'id' ? 'Menit (Disarankan)' : 'Minutes (Recommended)'}</option>
                        <option value={30}>30 {language === 'id' ? 'Menit' : 'Minutes'}</option>
                        <option value={60}>60 {language === 'id' ? 'Menit (1 Jam)' : 'Minutes (1 Hour)'}</option>
                      </select>
                    </div>
                  </div>
                ) : (
                  /* Set Up Master Password */
                  <div className="space-y-3 rounded-lg bg-slate-900/60 border border-slate-800 p-4">
                    <h5 className="font-semibold text-white">{t.set_master_password_title}</h5>
                    <div>
                      <label htmlFor={e2eeNewPwdId} className="block text-slate-300 mb-1">{t.master_password_min_chars}</label>
                      <input
                        id={e2eeNewPwdId}
                        type="password"
                        value={masterPasswordInput}
                        onChange={(e) => setMasterPasswordInput(e.target.value)}
                        placeholder="••••••••••••"
                        className="w-full max-w-sm bg-slate-900 text-xs text-slate-200 px-3 py-1.5 rounded border border-slate-700 outline-none"
                      />
                    </div>
                    <div>
                      <label htmlFor={e2eeConfirmPwdId} className="block text-slate-300 mb-1">{t.confirm_master_password_label}</label>
                      <input
                        id={e2eeConfirmPwdId}
                        type="password"
                        value={confirmPasswordInput}
                        onChange={(e) => setConfirmPasswordInput(e.target.value)}
                        placeholder="••••••••••••"
                        className="w-full max-w-sm bg-slate-900 text-xs text-slate-200 px-3 py-1.5 rounded border border-slate-700 outline-none"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={handleEnableE2EE}
                      className="px-4 py-1.5 rounded bg-blue-600 hover:bg-blue-500 text-white font-medium flex items-center gap-1.5 transition"
                    >
                      <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{t.enable_e2ee_button}</span>
                    </button>
                  </div>
                )}

                {e2eeMessage && (
                  <div
                    role={e2eeMessage.isError ? 'alert' : 'status'}
                    className={`p-2.5 rounded text-xs border ${
                      e2eeMessage.isError
                        ? 'bg-red-950/40 border-red-800 text-red-300'
                        : 'bg-emerald-950/40 border-emerald-800 text-emerald-300'
                    }`}
                  >
                    {e2eeMessage.text}
                  </div>
                )}
              </div>
            )}

            {/* WEB PUBLISHING BACKENDS TAB */}
            {activeTab === 'gas' && (() => {
              const currentProvider: PublishProviderType =
                formSettings.gas.provider ||
                (formSettings.gas.web_app_url.includes('workers.dev')
                  ? 'cloudflare'
                  : formSettings.gas.web_app_url.startsWith('ghp_')
                  ? 'github_gist'
                  : !formSettings.gas.web_app_url.includes('google') && formSettings.gas.web_app_url.trim()
                  ? 'custom'
                  : 'gas');

              const handleSelectProvider = (provId: PublishProviderType) => {
                setFormSettings((prev) => {
                  const currentGas = prev.gas;
                  // Store previous URL & token in its specific slot
                  const updatedGas = { ...currentGas };
                  if (currentProvider === 'gas') {
                    updatedGas.gas_url = currentGas.web_app_url;
                    updatedGas.gas_token = currentGas.publish_token || '';
                  }
                  if (currentProvider === 'cloudflare') {
                    updatedGas.cloudflare_url = currentGas.web_app_url;
                    updatedGas.cloudflare_token = currentGas.publish_token || '';
                  }
                  if (currentProvider === 'custom') {
                    updatedGas.custom_url = currentGas.web_app_url;
                    updatedGas.custom_token = currentGas.publish_token || '';
                  }
                  if (currentProvider === 'github_gist') updatedGas.github_token = currentGas.web_app_url;

                  // Restore target URL & token or fallback
                  let targetUrl = '';
                  let targetToken = '';
                  if (provId === 'gas') {
                    targetUrl = updatedGas.gas_url || '';
                    targetToken = updatedGas.gas_token || '';
                  } else if (provId === 'cloudflare') {
                    targetUrl = updatedGas.cloudflare_url || '';
                    targetToken = updatedGas.cloudflare_token || prev.sync.cloudflare?.token || '';
                  } else if (provId === 'custom') {
                    targetUrl = updatedGas.custom_url || '';
                    targetToken = updatedGas.custom_token || prev.sync.custom?.token || '';
                  } else if (provId === 'github_gist') {
                    targetUrl = updatedGas.github_token || '';
                  }

                  return {
                    ...prev,
                    gas: {
                      ...updatedGas,
                      provider: provId,
                      web_app_url: targetUrl,
                      publish_token: targetToken,
                    },
                  };
                });
              };

              const activeMeta = PUBLISH_PROVIDERS.find((p) => p.id === currentProvider) || PUBLISH_PROVIDERS[0];

              return (
                <div className="space-y-4">
                  <div className={`flex items-center justify-between border-b pb-2 flex-wrap gap-2 ${
                    isLight ? 'border-slate-200' : 'border-slate-700/80'
                  }`}>
                    <h4 className={`text-sm font-semibold ${isLight ? '!text-slate-900' : '!text-white'}`}>
                      {t.gas_section_title}
                    </h4>
                    <button
                      type="button"
                      onClick={onOpenGASHelp}
                      className={`text-xs flex items-center gap-1.5 px-2.5 py-1 rounded transition cursor-pointer active:scale-95 ${
                        isLight
                          ? 'bg-blue-50 text-blue-700 hover:bg-blue-100 border border-blue-200 font-medium'
                          : 'bg-blue-500/10 text-blue-400 hover:bg-blue-500/20 border border-blue-500/20 font-medium'
                      }`}
                    >
                      <FileCode className="w-3.5 h-3.5" />
                      <span>{t.gas_view_guide}</span>
                    </button>
                  </div>

                  <p className={`text-xs leading-relaxed ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
                    {t.gas_overview_desc}
                  </p>

                  {/* Provider Selector Grid */}
                  <div>
                    <label className={`block font-medium mb-2 ${isLight ? 'text-slate-800' : 'text-slate-200'}`}>
                      {t.publish_provider_label}
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {PUBLISH_PROVIDERS.map((prov) => {
                        const isSelected = currentProvider === prov.id;
                        return (
                          <button
                            key={prov.id}
                            type="button"
                            onClick={() => handleSelectProvider(prov.id)}
                            className={`p-3 rounded-xl border text-left transition flex flex-col justify-between gap-2.5 cursor-pointer active:scale-98 ${
                              isSelected
                                ? isLight
                                  ? 'bg-blue-50/90 border-blue-600 ring-2 ring-blue-500/30 text-blue-950 shadow-xs'
                                  : 'bg-blue-600/20 border-blue-500 ring-1 ring-blue-400 text-white shadow-xs'
                                : isLight
                                ? 'bg-white border-slate-200 text-slate-800 hover:border-slate-300 hover:bg-slate-50/80 shadow-2xs'
                                : 'bg-slate-900/60 border-slate-800 text-slate-300 hover:border-slate-700 hover:bg-slate-800/60'
                            }`}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              {prov.id === 'gas' && (
                                <FileSpreadsheet className={`w-4 h-4 shrink-0 ${isLight ? 'text-emerald-600' : 'text-emerald-400'}`} />
                              )}
                              {prov.id === 'cloudflare' && (
                                <Zap className={`w-4 h-4 shrink-0 ${isLight ? 'text-amber-600' : 'text-amber-400'}`} />
                              )}
                              {prov.id === 'custom' && (
                                <Server className={`w-4 h-4 shrink-0 ${isLight ? 'text-purple-600' : 'text-purple-400'}`} />
                              )}
                              {prov.id === 'github_gist' && (
                                <Github className={`w-4 h-4 shrink-0 ${isLight ? 'text-slate-700' : 'text-slate-400'}`} />
                              )}
                              <span className={`text-xs truncate ${
                                isSelected
                                  ? isLight
                                    ? '!text-blue-950 font-bold'
                                    : '!text-white font-bold'
                                  : isLight
                                  ? '!text-slate-900 font-semibold'
                                  : '!text-slate-200 font-medium'
                              }`}>
                                {language === 'id' ? prov.name : (prov.name_en || prov.name)}
                              </span>
                            </div>
                            <p className={`text-[11px] leading-normal line-clamp-2 ${
                              isSelected
                                ? isLight
                                  ? '!text-slate-700 font-normal'
                                  : '!text-slate-200 font-normal'
                                : isLight
                                ? '!text-slate-600 font-normal'
                                : '!text-slate-400 font-normal'
                            }`}>
                              {language === 'id' ? prov.description_id : prov.description_en}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Active Endpoint / Token Input */}
                  <div className={`p-3.5 rounded-xl border space-y-3 transition-colors ${
                    isLight ? 'bg-slate-50 border-slate-200' : 'bg-slate-900/80 border-slate-800'
                  }`}>
                    <div>
                      <div className="flex items-center justify-between mb-1.5 flex-wrap gap-1">
                        <label htmlFor={gasEndpointId} className={`font-medium text-xs flex items-center gap-1.5 ${
                          isLight ? 'text-slate-800' : 'text-slate-200'
                        }`}>
                          <span>
                            {currentProvider === 'gas'
                              ? (language === 'id' ? 'URL Web App Google Apps Script:' : 'Google Apps Script Web App URL:')
                              : currentProvider === 'cloudflare'
                              ? (language === 'id' ? 'URL Cloudflare Worker Endpoint:' : 'Cloudflare Worker Endpoint URL:')
                              : currentProvider === 'github_gist'
                              ? (language === 'id' ? 'GitHub Personal Access Token (PAT):' : 'GitHub Personal Access Token (PAT):')
                              : (language === 'id' ? 'URL Endpoint Server Mandiri:' : 'Self-Hosted Server Endpoint URL:')}
                          </span>
                        </label>
                        <span className={`text-[10px] font-mono font-semibold ${
                          isLight ? 'text-emerald-700' : 'text-emerald-400'
                        }`}>
                          {language === 'id' ? activeMeta.cost : (activeMeta.cost_en || activeMeta.cost)}
                        </span>
                      </div>
                      <input
                        id={gasEndpointId}
                        type={currentProvider === 'github_gist' ? 'password' : 'url'}
                        value={formSettings.gas.web_app_url}
                        onChange={(e) =>
                          setFormSettings((prev) => ({
                            ...prev,
                            gas: { ...prev.gas, web_app_url: e.target.value },
                          }))
                        }
                        placeholder={activeMeta.default_placeholder}
                        className={`w-full text-xs font-mono px-3 py-2 rounded-lg border outline-none transition ${
                          isLight
                            ? 'bg-white text-slate-900 border-slate-300 focus:border-blue-500 focus:ring-1 focus:ring-blue-500'
                            : 'bg-slate-950 text-slate-100 border-slate-700 focus:border-blue-500 focus:ring-1 focus:ring-blue-500'
                        }`}
                      />
                      <span className={`text-[10px] mt-1 block ${isLight ? 'text-slate-600' : 'text-slate-300'}`}>
                        {currentProvider === 'github_gist'
                          ? (language === 'id'
                              ? 'Token membutuhkan izin lingkup "gist" untuk membuat Secret Gist otomatis.'
                              : 'Token requires "gist" scope permission to create Secret Gists automatically.')
                          : t.gas_webapp_url_hint}
                      </span>
                    </div>

                    {currentProvider !== 'github_gist' && (
                      <div>
                        <div className="flex items-center justify-between mb-1.5 flex-wrap gap-1">
                          <label htmlFor={gasPubTokenId} className={`font-medium text-xs flex items-center gap-1.5 ${
                            isLight ? 'text-slate-800' : 'text-slate-200'
                          }`}>
                            <Key className="w-3.5 h-3.5 text-amber-500 shrink-0" aria-hidden="true" />
                            <span>{t.publish_token_label}</span>
                          </label>
                          <span className={`text-[10px] font-mono font-semibold ${
                            (formSettings.gas.publish_token || '').trim()
                              ? isLight ? 'text-emerald-700' : 'text-emerald-400'
                              : isLight ? 'text-amber-700' : 'text-amber-400'
                          }`}>
                            {currentProvider === 'gas' ? 'PUBLISH_TOKEN' : 'SYNC_TOKEN'}
                          </span>
                        </div>
                        <div className="relative">
                          <input
                            id={gasPubTokenId}
                            type={showPublishToken ? 'text' : 'password'}
                            value={formSettings.gas.publish_token || ''}
                            onChange={(e) => {
                              const val = e.target.value;
                              setFormSettings((prev) => ({
                                ...prev,
                                gas: {
                                  ...prev.gas,
                                  publish_token: val,
                                  ...(currentProvider === 'gas' ? { gas_token: val } : {}),
                                  ...(currentProvider === 'cloudflare' ? { cloudflare_token: val } : {}),
                                  ...(currentProvider === 'custom' ? { custom_token: val } : {}),
                                },
                              }));
                            }}
                            placeholder={t.publish_token_placeholder}
                            className={`w-full text-xs font-mono pl-3 pr-9 py-2 rounded-lg border outline-none transition ${
                              isLight
                                ? 'bg-white text-slate-900 border-slate-300 focus:border-blue-500 focus:ring-1 focus:ring-blue-500'
                                : 'bg-slate-950 text-slate-100 border-slate-700 focus:border-blue-500 focus:ring-1 focus:ring-blue-500'
                            }`}
                          />
                          <button
                            type="button"
                            onClick={() => setShowPublishToken((v) => !v)}
                            aria-pressed={showPublishToken}
                            aria-label={showPublishToken ? (language === 'id' ? 'Sembunyikan token' : 'Hide token') : (language === 'id' ? 'Tampilkan token' : 'Show token')}
                            className={`absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded ${
                              isLight ? 'text-slate-600 hover:text-slate-900' : 'text-slate-300 hover:text-white'
                            }`}
                          >
                            {showPublishToken ? <EyeOff className="w-3.5 h-3.5" aria-hidden="true" /> : <Eye className="w-3.5 h-3.5" aria-hidden="true" />}
                          </button>
                        </div>
                        <span className={`text-[10px] mt-1 block leading-relaxed ${isLight ? 'text-slate-600' : 'text-slate-300'}`}>
                          {t.publish_token_hint}
                        </span>
                        {formSettings.gas.web_app_url.trim() !== '' && !(formSettings.gas.publish_token || '').trim() && (
                          <div className={`mt-2 p-2.5 rounded-lg border text-[11px] flex items-center gap-2 ${
                            isLight
                              ? 'bg-amber-50 border-amber-300 text-amber-900'
                              : 'bg-amber-950/40 border-amber-700/60 text-amber-300'
                          }`}>
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-amber-500" aria-hidden="true" />
                            <span>
                              {language === 'id'
                                ? 'URL endpoint sudah diisi tetapi Token Publikasi masih kosong. Penerbitan dan pencabutan akan ditolak (401 Unauthorized) sampai token diatur.'
                                : 'Endpoint URL is set, but the Publishing Token is empty. Publishing and unpublishing will be rejected (401 Unauthorized) until a token is provided.'}
                            </span>
                          </div>
                        )}
                      </div>
                    )}

                    <div>
                      <label htmlFor={gasAuthorId} className={`block font-medium mb-1 text-xs ${isLight ? 'text-slate-800' : 'text-slate-300'}`}>
                        {t.gas_author_label}
                      </label>
                      <input
                        id={gasAuthorId}
                        type="text"
                        value={formSettings.gas.author_name}
                        onChange={(e) =>
                          setFormSettings((prev) => ({
                            ...prev,
                            gas: { ...prev.gas, author_name: e.target.value },
                          }))
                        }
                        placeholder={t.gas_author_placeholder}
                        className={`w-full max-w-sm text-xs px-3 py-1.5 rounded-lg border outline-none transition ${
                          isLight
                            ? 'bg-white text-slate-900 border-slate-300 focus:border-blue-500 focus:ring-1 focus:ring-blue-500'
                            : 'bg-slate-950 text-slate-100 border-slate-700 focus:border-blue-500 focus:ring-1 focus:ring-blue-500'
                        }`}
                      />
                      <span className={`text-[10px] mt-1 block ${isLight ? 'text-slate-600' : 'text-slate-300'}`}>
                        {language === 'id'
                          ? 'Nama ini menjadi nilai bawaan saat mempublikasikan catatan dan wiki baru. Setiap catatan dan wiki tetap dapat memiliki nama penulis berbeda.'
                          : 'This name acts as the default author for new notes and wikis. Individual notes and wikis can maintain distinct authors.'}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })()}

            {/* IMPORT & EXPORT TAB */}
            {activeTab === 'backup' && (
              <div className="space-y-4">
                <h4 className="text-sm font-semibold text-white border-b border-slate-700/80 pb-2 flex items-center justify-between">
                  <span>{t.backup_section_title}</span>
                  <span className="text-[11px] font-mono font-normal text-slate-400">
                    Dexie.js IndexedDB Local Storage
                  </span>
                </h4>

                {/* Live Storage Quota & Database Breakdown */}
                <div className="rounded-xl bg-slate-900/60 border border-slate-800 p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <HardDrive className="w-4 h-4 text-blue-400" />
                      <h5 className="font-semibold text-white text-xs">
                        {language === 'id' ? 'Kapasitas Penyimpanan Browser' : 'Browser Storage Quota'}
                      </h5>
                    </div>
                    {storageEstimate && (
                      <span className="text-[11px] font-mono text-blue-300 font-semibold px-2 py-0.5 rounded bg-blue-950/60 border border-blue-800/60">
                        {storageEstimate.used} / {storageEstimate.quota} ({storageEstimate.percent}%)
                      </span>
                    )}
                  </div>

                  {storageEstimate && (
                    <div className="w-full bg-slate-800 h-2 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${
                          storageEstimate.percent > 85 ? 'bg-rose-500' : storageEstimate.percent > 65 ? 'bg-amber-500' : 'bg-blue-500'
                        }`}
                        style={{ width: `${Math.max(2, storageEstimate.percent)}%` }}
                      />
                    </div>
                  )}

                  {/* Database metric badges */}
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 pt-1">
                    <div className="p-2 rounded-lg bg-slate-800/50 border border-slate-700/60 text-center">
                      <div className="text-[10px] text-slate-400 font-medium">{language === 'id' ? 'Catatan' : 'Notes'}</div>
                      <div className="text-sm font-bold text-white font-mono">{dbCounts.notes}</div>
                    </div>
                    <div className="p-2 rounded-lg bg-slate-800/50 border border-slate-700/60 text-center">
                      <div className="text-[10px] text-slate-400 font-medium">{language === 'id' ? 'Folder' : 'Folders'}</div>
                      <div className="text-sm font-bold text-white font-mono">{dbCounts.folders}</div>
                    </div>
                    <div className="p-2 rounded-lg bg-slate-800/50 border border-slate-700/60 text-center">
                      <div className="text-[10px] text-slate-400 font-medium">Tag</div>
                      <div className="text-sm font-bold text-white font-mono">{dbCounts.tags}</div>
                    </div>
                    <div className="p-2 rounded-lg bg-slate-800/50 border border-slate-700/60 text-center">
                      <div className="text-[10px] text-slate-400 font-medium">{language === 'id' ? 'Lampiran' : 'Attachments'}</div>
                      <div className="text-sm font-bold text-emerald-400 font-mono">{dbCounts.attachments}</div>
                    </div>
                    <div className="p-2 rounded-lg bg-slate-800/50 border border-slate-700/60 text-center">
                      <div className="text-[10px] text-slate-400 font-medium">{language === 'id' ? 'Riwayat' : 'Revisions'}</div>
                      <div className="text-sm font-bold text-indigo-400 font-mono">{dbCounts.revisions}</div>
                    </div>
                  </div>
                </div>

                {/* Export Cards: JSON Backup & Obsidian Vault */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {/* Standard JSON Export */}
                  <div className="rounded-xl bg-slate-900/60 border border-slate-800 p-4 space-y-3 flex flex-col justify-between">
                    <div className="space-y-1">
                      <div className="flex items-center gap-1.5 font-semibold text-white text-xs">
                        <Download className="w-4 h-4 text-blue-400" />
                        <span>{t.export_archive_title} (.json)</span>
                      </div>
                      <p className="text-slate-400 text-[11px] leading-relaxed">
                        {t.export_archive_desc}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={onExportData}
                      className="w-full px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-medium text-xs flex items-center justify-center gap-1.5 transition active:scale-95 shadow-sm"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>{t.export_archive_button}</span>
                    </button>
                  </div>

                  {/* Obsidian & Joplin Vault (.zip) Export */}
                  <div className="rounded-xl bg-slate-900/60 border border-slate-800 p-4 space-y-3 flex flex-col justify-between">
                    <div className="space-y-1">
                      <div className="flex items-center gap-1.5 font-semibold text-white text-xs">
                        <FolderArchive className="w-4 h-4 text-purple-400" />
                        <span>{language === 'id' ? 'Ekspor Obsidian Vault (.zip)' : 'Export Obsidian Vault (.zip)'}</span>
                      </div>
                      <p className="text-slate-400 text-[11px] leading-relaxed">
                        {language === 'id'
                          ? 'Ekspor seluruh catatan ke arsip .zip dengan hierarki folder, berkas .md, tag, dan YAML frontmatter kompatibel Obsidian.'
                          : 'Export all notes as an Obsidian-ready .zip archive with folder hierarchy and YAML frontmatter.'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={onExportObsidianVault}
                      className="w-full px-3 py-2 rounded-lg bg-purple-600 hover:bg-purple-500 text-white font-medium text-xs flex items-center justify-center gap-1.5 transition active:scale-95 shadow-sm"
                    >
                      <FolderArchive className="w-3.5 h-3.5" />
                      <span>{language === 'id' ? 'Unduh Obsidian Vault (.zip)' : 'Download Obsidian Vault (.zip)'}</span>
                    </button>
                  </div>
                </div>

                {/* Import Universal Archive */}
                <div className="rounded-xl bg-slate-900/60 border border-slate-800 p-4 space-y-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-1.5 font-semibold text-white text-xs">
                      <Upload className="w-4 h-4 text-emerald-400" />
                      <span>{t.import_archive_title} (.json atau .zip)</span>
                    </div>
                    <p className="text-slate-400 text-xs leading-relaxed">
                      {language === 'id'
                        ? 'Pilih berkas cadangan JSON Qalam Note atau berkas ZIP arsip Markdown dari Obsidian / Joplin untuk dipulihkan ke basis data.'
                        : 'Select a Qalam Note JSON backup or an Obsidian / Joplin Markdown ZIP archive to restore into database.'}
                    </p>
                  </div>
                  <label className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-medium text-xs cursor-pointer transition active:scale-95 shadow-sm">
                    <Upload className="w-3.5 h-3.5 text-emerald-400" />
                    <span>{t.import_archive_button}</span>
                    <input type="file" accept=".json,.zip" onChange={onImportData} className="hidden" />
                  </label>
                </div>

                {/* Storage & Attachment Scalability Optimization + WebP Compression */}
                <div className="rounded-xl bg-slate-900/60 border border-slate-800 p-4 space-y-3">
                  <div className="flex items-center gap-2">
                    <Database className="w-4 h-4 text-emerald-400" />
                    <h5 className="font-semibold text-white text-xs">
                      {language === 'id' ? 'Optimasi Penyimpanan & Kompresi WebP' : 'Storage Optimization & WebP Compression'}
                    </h5>
                  </div>
                  <p className="text-slate-400 text-xs leading-relaxed">
                    {language === 'id'
                      ? 'Pindai seluruh catatan dan lampiran. Mengonversi gambar JPEG/PNG ke format WebP berkualitas tinggi dan memindahkan data media lama ke Blob terpisah di IndexedDB untuk mempercepat aplikasi dan menghemat memori.'
                      : 'Scan notes and attachments. Re-compresses JPEG/PNG images to modern high-efficiency WebP and migrates legacy inline media into Blobs to speed up performance.'}
                  </p>
                  {optimizeResult && (
                    <div className="p-2.5 rounded-lg bg-emerald-950/40 border border-emerald-800 text-xs text-emerald-300">
                      {optimizeResult}
                    </div>
                  )}
                  <button
                    type="button"
                    disabled={isOptimizing}
                    onClick={handleOptimizeStorage}
                    className="px-3.5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-600 active:scale-95 text-white font-medium flex items-center gap-2 transition text-xs shadow-sm disabled:opacity-50"
                  >
                    {isOptimizing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5 text-emerald-200" />}
                    <span>
                      {isOptimizing
                        ? (language === 'id' ? 'Mengoptimalkan & Mengompresi...' : 'Optimizing & Compressing...')
                        : (language === 'id' ? 'Optimalkan & Kompresi WebP Sekarang' : 'Optimize & Compress WebP Now')}
                    </span>
                  </button>
                </div>
              </div>
            )}


            {/* ABOUT TAB */}
            {activeTab === 'about' && (
              <div className="space-y-4 text-xs">
                {/* Header: Brand, Version, Description & Quick Actions */}
                <div className={`p-4 sm:p-5 rounded-xl border transition-colors ${
                  isLight ? 'bg-slate-50/80 border-slate-200/80 text-slate-800' : 'bg-slate-900/50 border-slate-800/80 text-slate-200'
                }`}>
                  <div className="flex items-start justify-between gap-3 flex-wrap sm:flex-nowrap">
                    <div className="flex items-center gap-3 min-w-0">
                      <QalamIcon className="w-11 h-11 shadow-sm shrink-0 rounded-xl" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h4 className={`text-base sm:text-lg font-bold tracking-tight leading-tight ${isLight ? 'text-slate-900' : 'text-white'}`}>
                            Qalam Note
                          </h4>
                          <span className="text-[11px] font-mono text-slate-400">
                            v{APP_VERSION}
                          </span>
                        </div>
                        <p className={`text-xs mt-1 leading-relaxed ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
                          {t.about_app_subtitle}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0 pt-1 sm:pt-0">
                      <button
                        type="button"
                        onClick={handleCopySysInfo}
                        className={`px-3 py-1.5 rounded-lg text-xs font-medium flex items-center justify-center gap-1.5 transition active:scale-95 ${
                          isLight
                            ? 'bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 shadow-2xs'
                            : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700'
                        }`}
                        title={t.about_copy_sysinfo}
                      >
                        {sysInfoCopied ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-400" />
                            <span className="text-emerald-400">{t.about_sysinfo_copied}</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            <span>{t.about_copy_sysinfo}</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </div>

                {/* Community, Coffee & GitHub */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <a
                    href={DONATION_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`p-3 rounded-xl border flex items-center gap-2.5 transition group ${
                      isLight
                        ? 'bg-amber-50/60 hover:bg-amber-100/70 border-amber-200/80 text-amber-950'
                        : 'bg-amber-950/20 hover:bg-amber-950/40 border-amber-900/40 text-amber-200'
                    }`}
                  >
                    <div className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 bg-amber-500/15 text-amber-500 group-hover:scale-105 transition-transform">
                      <Coffee className="w-4 h-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1 font-semibold text-xs leading-tight">
                        <span>{t.about_coffee_label}</span>
                        <ExternalLink className="w-3 h-3 opacity-60 shrink-0" />
                      </div>
                      <p className={`text-[10.5px] truncate mt-0.5 ${isLight ? 'text-amber-700/80' : 'text-amber-300/70'}`}>
                        {t.about_coffee_sub}
                      </p>
                    </div>
                  </a>

                  <a
                    href={TELEGRAM_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`p-3 rounded-xl border flex items-center gap-2.5 transition group ${
                      isLight
                        ? 'bg-sky-50/60 hover:bg-sky-100/70 border-sky-200/80 text-sky-950'
                        : 'bg-sky-950/20 hover:bg-sky-950/40 border-sky-900/40 text-sky-200'
                    }`}
                  >
                    <div className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 bg-sky-500/15 text-sky-500 group-hover:scale-105 transition-transform">
                      <Send className="w-4 h-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1 font-semibold text-xs leading-tight">
                        <span>{t.about_telegram_label}</span>
                        <ExternalLink className="w-3 h-3 opacity-60 shrink-0" />
                      </div>
                      <p className={`text-[10.5px] truncate mt-0.5 ${isLight ? 'text-sky-700/80' : 'text-sky-300/70'}`}>
                        {t.about_telegram_sub}
                      </p>
                    </div>
                  </a>

                  <a
                    href={GITHUB_REPO_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`p-3 rounded-xl border flex items-center gap-2.5 transition group ${
                      isLight
                        ? 'bg-slate-100/80 hover:bg-slate-200/70 border-slate-200/90 text-slate-900'
                        : 'bg-slate-800/40 hover:bg-slate-800/70 border-slate-700/60 text-slate-200'
                    }`}
                  >
                    <div className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 bg-slate-500/15 text-slate-600 dark:text-slate-300 group-hover:scale-105 transition-transform">
                      <Github className="w-4 h-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1 font-semibold text-xs leading-tight">
                        <span>{t.about_github_label}</span>
                        <ExternalLink className="w-3 h-3 opacity-60 shrink-0" />
                      </div>
                      <p className="text-[10.5px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                        {t.about_github_sub}
                      </p>
                    </div>
                  </a>
                </div>

                {onOpenFeedback && (
                  <button
                    type="button"
                    onClick={onOpenFeedback}
                    className={`w-full p-3.5 rounded-xl border flex items-center justify-between gap-3 transition text-left group ${
                      isLight
                        ? 'bg-blue-50/70 hover:bg-blue-100/70 border-blue-200/90 text-blue-950'
                        : 'bg-blue-950/25 hover:bg-blue-950/45 border-blue-800/50 text-blue-100'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0 bg-blue-500/15 text-blue-500 group-hover:scale-105 transition-transform">
                        <MessageSquarePlus className="w-4 h-4" aria-hidden="true" />
                      </div>
                      <div className="min-w-0">
                        <div className="font-semibold text-xs leading-tight">
                          {t.about_feedback_label}
                        </div>
                        <p className={`text-[11px] truncate mt-0.5 ${isLight ? 'text-blue-800/80' : 'text-blue-200/75'}`}>
                          {t.about_feedback_sub}
                        </p>
                      </div>
                    </div>
                    <span className="px-2.5 py-1 rounded-lg bg-blue-600 text-white text-[11px] font-semibold shrink-0">
                      {t.feedback_modal_title}
                    </span>
                  </button>
                )}

                {/* Minimalist Metadata & Status Grid */}
                <div className={`p-4 rounded-xl border transition-colors ${
                  isLight ? 'bg-slate-50/50 border-slate-200/80' : 'bg-slate-900/40 border-slate-800/80'
                }`}>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                    {/* Storage Diagnostic */}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-slate-400 flex items-center gap-1.5 font-medium">
                          <HardDrive className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                          {t.about_storage_title}
                        </span>
                        {storageEstimate && (
                          <span className="font-mono text-[10.5px] text-slate-400">
                            {storageEstimate.used} / {storageEstimate.quota}
                          </span>
                        )}
                      </div>
                      {storageEstimate && (
                        <div className="w-full bg-slate-800/80 rounded-full h-1.5 overflow-hidden">
                          <div
                            className="bg-blue-500 h-1.5 rounded-full transition-all duration-500"
                            style={{ width: `${Math.max(2, storageEstimate.percent)}%` }}
                          />
                        </div>
                      )}
                      <p className="text-[11px] text-slate-400">
                        IndexedDB (Dexie.js) · Local-First
                      </p>
                    </div>

                    {/* Security & Privacy */}
                    <div className="space-y-1.5">
                      <span className="text-slate-400 flex items-center gap-1.5 font-medium text-[11px]">
                        <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        {t.about_privacy_title}
                      </span>
                      <p className={`text-[11px] font-medium ${isLight ? 'text-slate-700' : 'text-slate-200'}`}>
                        Web Crypto AES-GCM 256-bit
                      </p>
                      <p className="text-[11px] text-slate-400 leading-relaxed">
                        {t.about_privacy_desc}
                      </p>
                    </div>

                    {/* Multilingual & Bidi Typography */}
                    <div className="space-y-1.5">
                      <span className="text-slate-400 flex items-center gap-1.5 font-medium text-[11px]">
                        <Globe className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                        {formSettings.language === 'id' ? 'Tipografi & Arah Aksara' : 'Typography & Direction'}
                      </span>
                      <p className={`text-[11px] font-medium ${isLight ? 'text-slate-700' : 'text-slate-200'}`}>
                        Bidi Native (LTR & RTL Arab / Ibrani)
                      </p>
                      <p className="text-[11px] text-slate-400">
                        Markdown, LaTeX KaTeX & Mermaid
                      </p>
                    </div>

                    {/* Software License */}
                    <div className="space-y-1.5">
                      <span className="text-slate-400 flex items-center gap-1.5 font-medium text-[11px]">
                        <Scale className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                        {t.about_license_label}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <a
                          href={APP_LICENSE_URL}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[11px] text-blue-400 hover:text-blue-300 hover:underline inline-flex items-center gap-1 font-medium"
                        >
                          <span>{APP_LICENSE_NAME}</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                      <p className="text-[11px] text-slate-400">
                        {formSettings.language === 'id'
                          ? 'Perangkat Lunak Bebas & Sumber Terbuka'
                          : 'Free & Open Source Software'}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Key Keyboard Shortcuts Quick Reference */}
                <div className={`rounded-xl border p-3.5 space-y-2.5 transition-colors ${
                  isLight ? 'bg-slate-50/60 border-slate-200/80' : 'bg-slate-900/30 border-slate-800/80'
                }`}>
                  <div className="flex items-center gap-2 text-xs font-semibold">
                    <Keyboard className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                    <span>{t.about_shortcuts_title}</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                    <div className="flex items-center justify-between px-2.5 py-1.5 rounded bg-black/5 dark:bg-white/5 border border-black/5 dark:border-white/5">
                      <span className={isLight ? 'text-slate-700' : 'text-slate-300'}>
                        {formSettings.language === 'id' ? 'Sinkronisasi Cloud' : 'Cloud Synchronize'}
                      </span>
                      <kbd className="px-1.5 py-0.5 rounded font-mono font-semibold text-[10px] bg-blue-500/10 text-blue-500 border border-blue-500/20">
                        Ctrl+S
                      </kbd>
                    </div>
                    <div className="flex items-center justify-between px-2.5 py-1.5 rounded bg-black/5 dark:bg-white/5 border border-black/5 dark:border-white/5">
                      <span className={isLight ? 'text-slate-700' : 'text-slate-300'}>
                        {formSettings.language === 'id' ? 'Universal Command Palette' : 'Command Palette'}
                      </span>
                      <kbd className="px-1.5 py-0.5 rounded font-mono font-semibold text-[10px] bg-black/10 dark:bg-white/10 text-slate-400">
                        Ctrl+K
                      </kbd>
                    </div>
                    <div className="flex items-center justify-between px-2.5 py-1.5 rounded bg-black/5 dark:bg-white/5 border border-black/5 dark:border-white/5">
                      <span className={isLight ? 'text-slate-700' : 'text-slate-300'}>
                        {formSettings.language === 'id' ? 'Catatan Baru' : 'New Note'}
                      </span>
                      <kbd className="px-1.5 py-0.5 rounded font-mono font-semibold text-[10px] bg-black/10 dark:bg-white/10 text-slate-400">
                        Ctrl+N
                      </kbd>
                    </div>
                    <div className="flex items-center justify-between px-2.5 py-1.5 rounded bg-black/5 dark:bg-white/5 border border-black/5 dark:border-white/5">
                      <span className={isLight ? 'text-slate-700' : 'text-slate-300'}>
                        {formSettings.language === 'id' ? 'Tugas To-Do Baru' : 'New To-Do'}
                      </span>
                      <kbd className="px-1.5 py-0.5 rounded font-mono font-semibold text-[10px] bg-black/10 dark:bg-white/10 text-slate-400">
                        Ctrl+T
                      </kbd>
                    </div>
                    <div className="flex items-center justify-between px-2.5 py-1.5 rounded bg-black/5 dark:bg-white/5 border border-black/5 dark:border-white/5">
                      <span className={isLight ? 'text-slate-700' : 'text-slate-300'}>
                        {formSettings.language === 'id' ? 'Grafik Pengetahuan' : 'Knowledge Graph'}
                      </span>
                      <kbd className="px-1.5 py-0.5 rounded font-mono font-semibold text-[10px] bg-black/10 dark:bg-white/10 text-slate-400">
                        Ctrl+G
                      </kbd>
                    </div>
                    <div className="flex items-center justify-between px-2.5 py-1.5 rounded bg-black/5 dark:bg-white/5 border border-black/5 dark:border-white/5">
                      <span className={isLight ? 'text-slate-700' : 'text-slate-300'}>
                        {formSettings.language === 'id' ? 'Catatan Harian Hari Ini' : "Today's Daily Note"}
                      </span>
                      <kbd className="px-1.5 py-0.5 rounded font-mono font-semibold text-[10px] bg-black/10 dark:bg-white/10 text-slate-400">
                        Alt+D
                      </kbd>
                    </div>
                    <div className="flex items-center justify-between px-2.5 py-1.5 rounded bg-black/5 dark:bg-white/5 border border-black/5 dark:border-white/5">
                      <span className={isLight ? 'text-slate-700' : 'text-slate-300'}>
                        {formSettings.language === 'id' ? 'Riwayat Versi Catatan' : 'Revision History'}
                      </span>
                      <kbd className="px-1.5 py-0.5 rounded font-mono font-semibold text-[10px] bg-black/10 dark:bg-white/10 text-slate-400">
                        Ctrl+Shift+H
                      </kbd>
                    </div>
                    <div className="flex items-center justify-between px-2.5 py-1.5 rounded bg-black/5 dark:bg-white/5 border border-black/5 dark:border-white/5">
                      <span className={isLight ? 'text-slate-700' : 'text-slate-300'}>
                        {formSettings.language === 'id' ? 'Cetak & Ekspor Catatan' : 'Print & Export Note'}
                      </span>
                      <kbd className="px-1.5 py-0.5 rounded font-mono font-semibold text-[10px] bg-black/10 dark:bg-white/10 text-slate-400">
                        Ctrl+P
                      </kbd>
                    </div>
                  </div>
                </div>

                {/* Collapsible Release Notes (Changelog) */}
                <div className={`rounded-xl border transition-colors overflow-hidden ${
                  isLight ? 'bg-slate-50/60 border-slate-200/80' : 'bg-slate-900/30 border-slate-800/80'
                }`}>
                  <button
                    type="button"
                    aria-expanded={showFullChangelog}
                    onClick={() => setShowFullChangelog((prev) => !prev)}
                    className={`w-full p-3.5 flex items-center justify-between text-left text-xs font-medium transition ${
                      isLight ? 'hover:bg-slate-100/60 text-slate-800' : 'hover:bg-slate-800/40 text-slate-200'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <div className="w-7 h-7 rounded-lg bg-amber-500/10 text-amber-500 flex items-center justify-center shrink-0" aria-hidden="true">
                        <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline gap-2 flex-wrap">
                          <span className="font-semibold text-xs leading-tight">
                            {t.about_changelog_title}
                          </span>
                          <span className="text-[11px] font-mono text-slate-400">
                            v{APP_VERSION}
                          </span>
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 text-[11px] text-blue-500 dark:text-blue-400 font-medium shrink-0 ml-2">
                      <span className="hidden sm:inline">
                        {showFullChangelog ? t.about_changelog_hide : t.about_changelog_view_all}
                      </span>
                      <span className="sm:hidden font-semibold">
                        {showFullChangelog
                          ? (formSettings.language === 'id' ? 'Tutup' : 'Hide')
                          : (formSettings.language === 'id' ? 'Buka' : 'View')}
                      </span>
                      {showFullChangelog ? (
                        <ChevronUp className="w-4 h-4 shrink-0 transition-transform" aria-hidden="true" />
                      ) : (
                        <ChevronDown className="w-4 h-4 shrink-0 transition-transform" aria-hidden="true" />
                      )}
                    </div>
                  </button>

                  {showFullChangelog && (
                    <div className={`p-4 pt-1 border-t space-y-4 ${
                      isLight ? 'border-slate-200/80' : 'border-slate-800/80'
                    }`}>
                      {APP_CHANGELOG.map((log, idx) => (
                        <div
                          key={log.version}
                          className={`pt-4 first:pt-2 space-y-2 ${
                            idx > 0
                              ? isLight
                                ? 'border-t border-slate-200/80'
                                : 'border-t border-slate-800/80'
                              : ''
                          }`}
                        >
                          {/* Row 1: Version Badge & Date */}
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono font-bold text-xs px-2 py-0.5 rounded-md bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20 shrink-0">
                              v{log.version}
                            </span>
                            <span className="text-[11px] font-mono text-slate-400">
                              {log.date}
                            </span>
                          </div>

                          {/* Row 2: Title */}
                          <h5 className={`font-semibold text-xs leading-relaxed ${
                            isLight ? 'text-slate-900' : 'text-slate-100'
                          }`}>
                            {formSettings.language === 'id' ? log.title.id : log.title.en}
                          </h5>

                          {/* Row 3: Highlights List */}
                          <ul className="space-y-1.5 text-[11px]">
                            {(formSettings.language === 'id' ? log.highlights.id : log.highlights.en).map((hl, hlIdx) => (
                              <li
                                key={hlIdx}
                                className={`flex items-start gap-2 leading-relaxed ${
                                  isLight ? 'text-slate-600' : 'text-slate-300'
                                }`}
                              >
                                <span className="text-emerald-500 shrink-0 font-bold mt-0.5" aria-hidden="true">•</span>
                                <span className="flex-1">{hl}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Quiet Footer Note */}
                <div className="text-center pt-1 pb-0.5">
                  <p className={`text-[11px] ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
                    Qalam Note · {formSettings.language === 'id' ? 'Kedaulatan data & kebebasan menulis' : 'Data sovereignty & writing freedom'}
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className={`flex items-center justify-end gap-2.5 px-4 sm:px-5 py-3 border-t shrink-0 ${
          isLight ? 'bg-slate-50 border-slate-200' : 'bg-[#1a2333] border-slate-700/80'
        }`}>
          <button
            type="button"
            onClick={onClose}
            className={`px-4 py-2 min-h-[44px] rounded-lg text-xs font-medium transition active:scale-95 ${
              isLight
                ? 'bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300'
                : 'bg-slate-800 hover:bg-slate-700 text-slate-200'
            }`}
          >
            {t.cancel}
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="px-5 py-2 min-h-[44px] rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-semibold text-xs shadow-md transition active:scale-95"
          >
            {t.save_changes}
          </button>
        </div>
      </div>

      <SyncBackupModal
        isOpen={isSyncBackupModalOpen}
        language={formSettings.language}
        theme={formSettings.theme}
        dateFormat={formSettings.date_format}
        timeFormat={formSettings.time_format}
        onRestored={async (noteTitle) => {
          if (onSyncBackupRestored) await onSyncBackupRestored(noteTitle);
          else if (onRefreshData) await onRefreshData();
        }}
        onClose={() => setIsSyncBackupModalOpen(false)}
      />
    </div>
  );
};
