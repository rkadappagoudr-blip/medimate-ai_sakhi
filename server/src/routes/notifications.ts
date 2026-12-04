import { Router, Request, Response } from 'express';
import { authenticateToken } from '../middleware/auth.js';
import { query, queryOne, execute } from '../db/helpers.js';

const router = Router();

// Get notifications
router.get('/', authenticateToken, (req: Request, res: Response): void => {
  try {
    const notifications = query(
      'SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 50',
      [req.user!.userId]
    );

    res.json({
      success: true,
      data: notifications.map(n => ({
        id: n.id,
        userId: n.user_id,
        type: n.type,
        title: n.title,
        message: n.message,
        isRead: Boolean(n.is_read),
        relatedId: n.related_id,
        createdAt: n.created_at,
      }))
    });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to fetch notifications' });
  }
});

// Mark all as read (must stay before /:id/read)
router.put('/read-all', authenticateToken, (req: Request, res: Response): void => {
  try {
    execute('UPDATE notifications SET is_read = 1 WHERE user_id = ?', [req.user!.userId]);
    res.json({ success: true, message: 'All notifications marked read' });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to mark notifications' });
  }
});

// Unread count
router.get('/unread-count', authenticateToken, (req: Request, res: Response): void => {
  try {
    const resCount = queryOne('SELECT COUNT(*) as count FROM notifications WHERE user_id = ? AND is_read = 0', [req.user!.userId]);
    res.json({ success: true, data: { unreadCount: resCount ? resCount.count : 0 } });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to get unread count' });
  }
});

// Mark single as read
router.put('/:id/read', authenticateToken, (req: Request, res: Response): void => {
  try {
    execute('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?', [req.params.id, req.user!.userId]);
    res.json({ success: true, message: 'Notification marked read' });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to update notification' });
  }
});

export default router;

