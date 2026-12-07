import { RecurrenceService } from '../db/RecurrenceService';
import type { SqlDatabase } from '../db/types';
import { getOptionalExpoModule } from './optionalNative';

export const RECURRENCE_BACKGROUND_TASK = 'moneybook-recurrence-sync';

export interface BackgroundRegistrationStatus {
  supported: boolean;
  registered: boolean;
  reason?: string;
}

interface TaskManagerNative {
  isTaskDefined?: (name: string) => boolean;
  defineTask?: (name: string, task: () => Promise<number>) => void;
}

interface BackgroundFetchNative {
  registerTaskAsync?: (
    name: string,
    opts: { minimumInterval: number; stopOnTerminate: boolean; startOnBoot: boolean },
  ) => Promise<void>;
}

/**
 * Register a background fetch task (`WorkManager` on Android / `BGTaskScheduler` on iOS)
 * when `ExpoTaskManager` & `ExpoBackgroundFetch` are linked in the native binary.
 * Also runs immediately on launch via `RecurrenceService.processDueRecurrences()`.
 */
export async function registerRecurrenceBackgroundTask(
  getDb: () => Promise<SqlDatabase>,
): Promise<BackgroundRegistrationStatus> {
  try {
    const taskManager = getOptionalExpoModule<TaskManagerNative>('ExpoTaskManager');
    const backgroundFetch = getOptionalExpoModule<BackgroundFetchNative>('ExpoBackgroundFetch');

    if (!taskManager?.defineTask || !backgroundFetch?.registerTaskAsync) {
      return {
        supported: false,
        registered: false,
        reason: 'Background fetch native modules not linked in this build',
      };
    }

    if (!taskManager.isTaskDefined?.(RECURRENCE_BACKGROUND_TASK)) {
      taskManager.defineTask(RECURRENCE_BACKGROUND_TASK, async () => {
        try {
          const db = await getDb();
          const service = new RecurrenceService(db);
          const { postedTransactions } = await service.processDueRecurrences();
          return postedTransactions.length > 0 ? 2 : 1;
        } catch {
          return 3;
        }
      });
    }

    await backgroundFetch.registerTaskAsync(RECURRENCE_BACKGROUND_TASK, {
      minimumInterval: 60 * 60 * 6,
      stopOnTerminate: false,
      startOnBoot: true,
    });

    return { supported: true, registered: true };
  } catch (err) {
    return {
      supported: false,
      registered: false,
      reason: err instanceof Error ? err.message : 'Background registration failed',
    };
  }
}
