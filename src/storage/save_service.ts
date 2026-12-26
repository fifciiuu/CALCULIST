import { DB_NAME } from '../config/brand.ts';
import type { RelicId } from '../core/combat/combat_types.ts';
import {
  RUN_OUTCOMES,
  computeWaveBaseGoldPayout,
  resolveMilestoneRelicDrop,
  type RunOutcome,
} from '../core/progression/economy.ts';
import {
  ACTIVE_RUN_STORE,
  BASE_HERO_IDS,
  CURRENT_RECORD_KEY,
  PROFILE_STORE,
  RESUME_ANCHORS,
  SCHEMA_VERSION,
  createDefaultProfile,
  createEmptyRealmStats,
  hydrateProfileRecord,
  isValidActiveRunRecord,
  isValidCareerMilestones,
  isValidProfileRecord,
  pushRecentHero,
  resolveActiveRunAnchorDefaults,
  resolveQuitFallbackAnchor,
  resolveSurrenderPolicy,
  type ActiveRunRecord,
  type CareerMilestones,
  type DifficultyId,
  type HeroId,
  type LifetimeStats,
  type LoadoutSnapshot,
  type PendingDraftSnapshot,
  type PendingStairsNextRound,
  type ProfileRecord,
  type QuitFallbackContext,
  type QuitFallbackOutcome,
  type RealmId,
  type RealmLedgerStats,
  type ResolvedActiveRunAnchors,
  type ResumeAnchor,
  type RunCheckpointKind,
  type SerializedCombatantSnapshot,
  type SerializedStatusEntry,
  type StoreName,
  type SurrenderPolicy,
  type UserSettings,
  type WaveClearAnchor,
} from './save_schema.ts';
import {
  canonicalizeBattleStateForBoundarySave,
  deserializeOwnedSigils,
  deserializeStatusEntry,
  hydrateCombatantSnapshot,
  resumeBattleStateFromActiveRun,
  serializeBattleStateToActiveRun,
  serializeCombatantSnapshot,
  serializeOwnedSigils,
  serializeStatusEntry,
  type CanonicalBoundarySaveResult,
  type SerializeActiveRunInput,
} from './save_serializer.ts';

export {
  ACTIVE_RUN_STORE,
  BASE_HERO_IDS,
  CURRENT_RECORD_KEY,
  DB_NAME,
  PROFILE_STORE,
  RESUME_ANCHORS,
  RUN_OUTCOMES,
  SCHEMA_VERSION,
  canonicalizeBattleStateForBoundarySave,
  createDefaultProfile,
  createEmptyRealmStats,
  deserializeOwnedSigils,
  deserializeStatusEntry,
  hydrateCombatantSnapshot,
  hydrateProfileRecord,
  isValidActiveRunRecord,
  isValidCareerMilestones,
  isValidProfileRecord,
  pushRecentHero,
  resolveActiveRunAnchorDefaults,
  resolveQuitFallbackAnchor,
  resolveSurrenderPolicy,
  resumeBattleStateFromActiveRun,
  serializeBattleStateToActiveRun,
  serializeCombatantSnapshot,
  serializeOwnedSigils,
  serializeStatusEntry,
  type ActiveRunRecord,
  type CanonicalBoundarySaveResult,
  type CareerMilestones,
  type DifficultyId,
  type HeroId,
  type LifetimeStats,
  type LoadoutSnapshot,
  type PendingDraftSnapshot,
  type PendingStairsNextRound,
  type ProfileRecord,
  type QuitFallbackContext,
  type QuitFallbackOutcome,
  type RealmId,
  type RealmLedgerStats,
  type ResolvedActiveRunAnchors,
  type ResumeAnchor,
  type RunCheckpointKind,
  type RunOutcome,
  type SerializeActiveRunInput,
  type SerializedCombatantSnapshot,
  type SerializedStatusEntry,
  type StoreName,
  type SurrenderPolicy,
  type UserSettings,
  type WaveClearAnchor,
};

export interface WaveClearCommitResult {
  readonly profile: ProfileRecord;
  readonly activeRun: ActiveRunRecord;
  readonly goldBanked: number;
}

export interface RunTerminationCommitResult {
  readonly outcome: RunOutcome;
  readonly profile: ProfileRecord;
}

export interface CorruptionBackupEnvelope {
  backedUpAtMs: number;
  storeName: StoreName;
  reason: string;
  raw: unknown;
}

export interface StorageStatus {
  mode: 'indexeddb' | 'memory';
  fallbackReason: string | null;
  lastBackupKeys: string[];
}

export interface SaveServiceOptions {
  idbFactory?: IDBFactory | null;
  now?: () => number;
}

function cloneRecord<T>(value: T): T {
  return structuredClone(value);
}

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error('IndexedDB request failed'));
  });
}

function transactionDone(tx: IDBTransaction): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
  });
}

export class SaveService {
  private readonly idbFactory: IDBFactory | null;
  private readonly now: () => number;
  private db: IDBDatabase | null = null;
  private initPromise: Promise<void> | null = null;
  private mode: 'indexeddb' | 'memory' = 'indexeddb';
  private fallbackReason: string | null = null;
  private readonly lastBackupKeys: string[] = [];
  private backupCounter = 0;

  private readonly memoryStores: Record<StoreName, Map<string, unknown>> = {
    [PROFILE_STORE]: new Map<string, unknown>(),
    [ACTIVE_RUN_STORE]: new Map<string, unknown>(),
  };

  constructor(options?: SaveServiceOptions) {
    if (options && 'idbFactory' in options) {
      this.idbFactory = options.idbFactory ?? null;
    } else {
      this.idbFactory =
        typeof globalThis !== 'undefined' && 'indexedDB' in globalThis
          ? (globalThis.indexedDB ?? null)
          : null;
    }
    this.now = options?.now ?? (() => Date.now());
  }

  getStatus(): StorageStatus {
    return {
      mode: this.mode,
      fallbackReason: this.fallbackReason,
      lastBackupKeys: [...this.lastBackupKeys],
    };
  }

  async init(): Promise<StorageStatus> {
    if (!this.initPromise) {
      this.initPromise = this.openDatabase();
    }
    await this.initPromise;
    return this.getStatus();
  }

  close(): void {
    if (this.db) {
      this.db.close();
      this.db = null;
    }
    this.initPromise = null;
  }

  async loadProfile(): Promise<ProfileRecord> {
    await this.init();
    const raw = await this.getRaw(PROFILE_STORE, CURRENT_RECORD_KEY);
    if (raw === undefined) {
      const defaults = createDefaultProfile();
      await this.putRaw(PROFILE_STORE, CURRENT_RECORD_KEY, defaults);
      return cloneRecord(defaults);
    }
    if (!isValidProfileRecord(raw)) {
      await this.backupCorruptRecord(
        PROFILE_STORE,
        raw,
        'Stored profile record failed schema validation',
      );
      const defaults = createDefaultProfile();
      await this.putRaw(PROFILE_STORE, CURRENT_RECORD_KEY, defaults);
      return cloneRecord(defaults);
    }
    return hydrateProfileRecord(cloneRecord(raw));
  }

  async saveProfile(profile: ProfileRecord): Promise<void> {
    if (!isValidProfileRecord(profile)) {
      throw new Error('Cannot save invalid ProfileRecord');
    }
    await this.init();
    await this.putRaw(PROFILE_STORE, CURRENT_RECORD_KEY, cloneRecord(profile));
  }

  async loadActiveRun(): Promise<ActiveRunRecord | null> {
    await this.init();
    const raw = await this.getRaw(ACTIVE_RUN_STORE, CURRENT_RECORD_KEY);
    if (raw === undefined) {
      return null;
    }
    if (!isValidActiveRunRecord(raw)) {
      await this.backupCorruptRecord(
        ACTIVE_RUN_STORE,
        raw,
        'Stored activeRun record failed schema validation',
      );
      await this.deleteRaw(ACTIVE_RUN_STORE, CURRENT_RECORD_KEY);
      return null;
    }
    return cloneRecord(raw);
  }

  async saveActiveRun(run: ActiveRunRecord): Promise<void> {
    if (!isValidActiveRunRecord(run)) {
      throw new Error('Cannot save invalid ActiveRunRecord');
    }
    await this.init();
    await this.putRaw(ACTIVE_RUN_STORE, CURRENT_RECORD_KEY, cloneRecord(run));
  }

  async clearActiveRun(): Promise<void> {
    await this.init();
    await this.deleteRaw(ACTIVE_RUN_STORE, CURRENT_RECORD_KEY);
  }

  async commitWaveClearAnchor(
    round: number,
    nextAnchor: WaveClearAnchor,
    activeRunUpdate: ActiveRunRecord,
    options?: { readonly bonusRelicRg?: number | undefined },
  ): Promise<WaveClearCommitResult> {
    if (
      nextAnchor !== 'WAVE_CLEARED_DRAFT' &&
      nextAnchor !== 'R30_OUTRO_PENDING'
    ) {
      throw new Error(`Invalid wave clear anchor: ${String(nextAnchor)}`);
    }
    if (!Number.isInteger(round) || round < 1) {
      throw new Error(`Invalid wave clear round: ${String(round)}`);
    }
    if (!isValidActiveRunRecord(activeRunUpdate)) {
      throw new Error('Cannot commit invalid ActiveRunRecord at wave clear');
    }

    await this.init();
    const profile = await this.loadProfile();
    const existingRun = await this.loadActiveRun();
    const prevLastPaid = Math.max(
      existingRun?.lastPaidRound ?? 0,
      activeRunUpdate.lastPaidRound ?? 0,
    );
    const derivedBonusRelicRg =
      options?.bonusRelicRg !== undefined
        ? options.bonusRelicRg
        : resolveMilestoneRelicDrop({
            realm: activeRunUpdate.realm,
            wave: round,
            ownedRelicIds: activeRunUpdate.relicIds as RelicId[],
            keepRunningEndless: activeRunUpdate.isEndless || round > 30,
          }).duplicateGoldBonus;
    const goldBanked = computeWaveBaseGoldPayout(
      round,
      prevLastPaid,
      activeRunUpdate.difficulty,
      derivedBonusRelicRg,
    );
    const nextLastPaid = Math.max(prevLastPaid, round);

    const nextProfile: ProfileRecord = {
      ...profile,
      runicGold: profile.runicGold + goldBanked,
    };
    const nextActiveRun: ActiveRunRecord = {
      ...cloneRecord(activeRunUpdate),
      resumeAnchor: nextAnchor,
      lastPaidRound: nextLastPaid,
    };

    if (!isValidProfileRecord(nextProfile) || !isValidActiveRunRecord(nextActiveRun)) {
      throw new Error('Atomic wave clear commit produced invalid records');
    }

    await this.putProfileAndActiveRunAtomic(nextProfile, nextActiveRun);
    return {
      profile: cloneRecord(nextProfile),
      activeRun: cloneRecord(nextActiveRun),
      goldBanked,
    };
  }

  async commitRunTermination(
    outcome: RunOutcome,
  ): Promise<RunTerminationCommitResult> {
    if (!RUN_OUTCOMES.includes(outcome)) {
      throw new Error(`Invalid RunOutcome: ${String(outcome)}`);
    }
    await this.init();
    const profile = await this.loadProfile();
    await this.deleteRaw(ACTIVE_RUN_STORE, CURRENT_RECORD_KEY);
    return {
      outcome,
      profile: cloneRecord(profile),
    };
  }

  async listBackupKeys(storeName: StoreName): Promise<string[]> {
    await this.init();
    const prefix = `corrupt_backup_${storeName}_`;
    if (this.mode === 'memory' || !this.db) {
      return [...this.memoryStores[storeName].keys()].filter((k) =>
        k.startsWith(prefix),
      );
    }
    const tx = this.db.transaction(storeName, 'readonly');
    const store = tx.objectStore(storeName);
    const keys = await requestToPromise(store.getAllKeys());
    await transactionDone(tx);
    return keys
      .map((k) => String(k))
      .filter((k) => k.startsWith(prefix));
  }

  async getBackupRecord(
    storeName: StoreName,
    key: string,
  ): Promise<CorruptionBackupEnvelope | undefined> {
    await this.init();
    const raw = await this.getRaw(storeName, key);
    return raw as CorruptionBackupEnvelope | undefined;
  }

  private activateMemoryFallback(reason: string): void {
    this.mode = 'memory';
    this.fallbackReason = reason;
    this.db = null;
  }

  private async openDatabase(): Promise<void> {
    if (!this.idbFactory) {
      this.activateMemoryFallback('IndexedDB unavailable in this environment');
      return;
    }
    try {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        let req: IDBOpenDBRequest;
        try {
          req = this.idbFactory!.open(DB_NAME, SCHEMA_VERSION);
        } catch (err) {
          reject(err);
          return;
        }
        req.onupgradeneeded = () => {
          const upgradeDb = req.result;
          if (!upgradeDb.objectStoreNames.contains(PROFILE_STORE)) {
            upgradeDb.createObjectStore(PROFILE_STORE);
          }
          if (!upgradeDb.objectStoreNames.contains(ACTIVE_RUN_STORE)) {
            upgradeDb.createObjectStore(ACTIVE_RUN_STORE);
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () =>
          reject(req.error ?? new Error('Failed to open IndexedDB'));
        req.onblocked = () => reject(new Error('IndexedDB open request blocked'));
      });
      this.db = db;
      this.mode = 'indexeddb';
      this.fallbackReason = null;
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'IndexedDB access denied';
      this.activateMemoryFallback(message);
    }
  }

  private async backupCorruptRecord(
    storeName: StoreName,
    raw: unknown,
    reason: string,
  ): Promise<string> {
    this.backupCounter += 1;
    const timestamp = this.now();
    const key = `corrupt_backup_${storeName}_${timestamp}_${this.backupCounter}`;
    const envelope: CorruptionBackupEnvelope = {
      backedUpAtMs: timestamp,
      storeName,
      reason,
      raw,
    };
    await this.putRaw(storeName, key, envelope);
    this.lastBackupKeys.push(key);
    return key;
  }

  private async getRaw(storeName: StoreName, key: string): Promise<unknown> {
    if (this.mode === 'memory' || !this.db) {
      return this.memoryStores[storeName].get(key);
    }
    try {
      const tx = this.db.transaction(storeName, 'readonly');
      const store = tx.objectStore(storeName);
      const value = await requestToPromise(store.get(key));
      await transactionDone(tx);
      return value;
    } catch (err) {
      const message = err instanceof Error ? err.message : 'IndexedDB read failed';
      this.activateMemoryFallback(message);
      return this.memoryStores[storeName].get(key);
    }
  }

  private async putRaw(
    storeName: StoreName,
    key: string,
    value: unknown,
  ): Promise<void> {
    if (this.mode === 'memory' || !this.db) {
      this.memoryStores[storeName].set(key, cloneRecord(value));
      return;
    }
    try {
      const tx = this.db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      await requestToPromise(store.put(value, key));
      await transactionDone(tx);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'IndexedDB write failed';
      this.activateMemoryFallback(message);
      this.memoryStores[storeName].set(key, cloneRecord(value));
    }
  }

  private async putProfileAndActiveRunAtomic(
    profile: ProfileRecord,
    activeRun: ActiveRunRecord,
  ): Promise<void> {
    const clonedProfile = cloneRecord(profile);
    const clonedRun = cloneRecord(activeRun);
    if (this.mode === 'memory' || !this.db) {
      this.memoryStores[PROFILE_STORE].set(CURRENT_RECORD_KEY, clonedProfile);
      this.memoryStores[ACTIVE_RUN_STORE].set(CURRENT_RECORD_KEY, clonedRun);
      return;
    }
    try {
      const tx = this.db.transaction(
        [PROFILE_STORE, ACTIVE_RUN_STORE],
        'readwrite',
      );
      const profileReq = tx
        .objectStore(PROFILE_STORE)
        .put(clonedProfile, CURRENT_RECORD_KEY);
      const runReq = tx
        .objectStore(ACTIVE_RUN_STORE)
        .put(clonedRun, CURRENT_RECORD_KEY);
      await Promise.all([
        requestToPromise(profileReq),
        requestToPromise(runReq),
        transactionDone(tx),
      ]);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'IndexedDB atomic write failed';
      this.activateMemoryFallback(message);
      this.memoryStores[PROFILE_STORE].set(CURRENT_RECORD_KEY, clonedProfile);
      this.memoryStores[ACTIVE_RUN_STORE].set(CURRENT_RECORD_KEY, clonedRun);
    }
  }

  private async deleteRaw(storeName: StoreName, key: string): Promise<void> {
    if (this.mode === 'memory' || !this.db) {
      this.memoryStores[storeName].delete(key);
      return;
    }
    try {
      const tx = this.db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      await requestToPromise(store.delete(key));
      await transactionDone(tx);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'IndexedDB delete failed';
      this.activateMemoryFallback(message);
      this.memoryStores[storeName].delete(key);
    }
  }
}
