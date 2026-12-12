import type { WorkspaceId } from './db.js';
import { store } from './store.js';

export type NotificationType =
  | 'provider_down'
  | 'provider_reconnected'
  | 'pwa_update'
  | 'task_completed'
  | 'file_processed'
  | 'agent_completed'
  | 'usage_threshold';

export async function createNotification(params: {
  userId: string;
  workspaceId?: WorkspaceId | null;
  type: NotificationType;
  title: string;
  message: string;
  linkPath?: string | null;
}): Promise<void> {
  try {
    const settings = await store.getUserSettings(params.userId);
    if (settings && settings.notifications_enabled === 0) {
      return;
    }

    await store.insertNotification({
      userId: params.userId,
      workspaceId: params.workspaceId ?? null,
      type: params.type,
      title: params.title.slice(0, 160),
      message: params.message.slice(0, 500),
      linkPath: params.linkPath ?? null,
    });
  } catch {
    // Non-blocking notification persistence
  }
}
