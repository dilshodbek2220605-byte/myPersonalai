import { db, uid, type WorkspaceId } from './db.js';

export type NotificationType =
  | 'provider_down'
  | 'provider_reconnected'
  | 'pwa_update'
  | 'task_completed'
  | 'file_processed'
  | 'agent_completed'
  | 'usage_threshold';

export function createNotification(params: {
  userId: string;
  workspaceId?: WorkspaceId | null;
  type: NotificationType;
  title: string;
  message: string;
  linkPath?: string | null;
}): void {
  try {
    const settings = db
      .prepare('SELECT notifications_enabled FROM user_settings WHERE user_id = ?')
      .get(params.userId) as { notifications_enabled: number } | undefined;

    if (settings && settings.notifications_enabled === 0) {
      return;
    }

    db.prepare(
      `INSERT INTO notifications (id, user_id, workspace_id, type, title, message, link_path, is_read)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0)`,
    ).run(
      uid(),
      params.userId,
      params.workspaceId ?? null,
      params.type,
      params.title.slice(0, 160),
      params.message.slice(0, 500),
      params.linkPath ?? null,
    );
  } catch {
    // Non-blocking notification persistence
  }
}
