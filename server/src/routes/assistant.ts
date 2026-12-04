import { Router, Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import { authenticateToken } from '../middleware/auth.js';
import { query, queryOne, execute } from '../db/helpers.js';

const router = Router();

const contactSchema = z.object({
  name: z.string().trim().min(1).max(120),
  relation: z.string().trim().max(80).optional(),
  phone: z.string().trim().min(3).max(40),
  email: z.string().trim().email().optional().or(z.literal('')),
  notes: z.string().trim().max(300).optional(),
});

const reminderCreateSchema = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(500).optional(),
  remindAt: z.string().trim().min(4),
  repeatRule: z.enum(['none', 'daily', 'weekly']).optional(),
});

const reminderUpdateSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  description: z.string().trim().max(500).optional(),
  remindAt: z.string().trim().min(4).optional(),
  status: z.enum(['pending', 'triggered', 'completed', 'cancelled']).optional(),
  repeatRule: z.enum(['none', 'daily', 'weekly']).optional(),
});

// ======================== CONTACTS ========================

router.get('/contacts', authenticateToken, (req: Request, res: Response): void => {
  try {
    const contacts = query(
      'SELECT * FROM contacts WHERE user_id = ? ORDER BY name ASC',
      [req.user!.userId]
    ).map(c => ({
      id: c.id,
      userId: c.user_id,
      name: c.name,
      relation: c.relation || '',
      phone: c.phone,
      email: c.email || '',
      notes: c.notes || '',
      createdAt: c.created_at,
    }));

    res.json({ success: true, data: contacts });
  } catch {
    res.status(500).json({ success: false, error: 'Failed to fetch contacts' });
  }
});

router.post('/contacts', authenticateToken, (req: Request, res: Response): void => {
  try {
    const parsed = contactSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, error: 'Valid contact name and phone number are required' });
      return;
    }

    const { name, relation, phone, email, notes } = parsed.data;
    const id = uuidv4();
    execute(
      `INSERT INTO contacts (id, user_id, name, relation, phone, email, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [id, req.user!.userId, name, relation || null, phone, email || null, notes || null]
    );

    res.status(201).json({
      success: true,
      data: { id, userId: req.user!.userId, name, relation: relation || '', phone, email: email || '', notes: notes || '' },
    });
  } catch {
    res.status(500).json({ success: false, error: 'Failed to save contact' });
  }
});

router.delete('/contacts/:id', authenticateToken, (req: Request, res: Response): void => {
  try {
    const existing = queryOne('SELECT id FROM contacts WHERE id = ? AND user_id = ?', [req.params.id, req.user!.userId]);
    if (!existing) {
      res.status(404).json({ success: false, error: 'Contact not found' });
      return;
    }
    execute('DELETE FROM contacts WHERE id = ? AND user_id = ?', [req.params.id, req.user!.userId]);
    res.json({ success: true, message: 'Contact deleted' });
  } catch {
    res.status(500).json({ success: false, error: 'Failed to delete contact' });
  }
});

// ======================== REMINDERS ========================

router.get('/reminders', authenticateToken, (req: Request, res: Response): void => {
  try {
    const reminders = query(
      "SELECT * FROM reminders WHERE user_id = ? AND status != 'cancelled' ORDER BY remind_at ASC",
      [req.user!.userId]
    ).map(r => ({
      id: r.id,
      userId: r.user_id,
      title: r.title,
      description: r.description || '',
      remindAt: r.remind_at,
      status: r.status,
      repeatRule: r.repeat_rule,
      createdAt: r.created_at,
    }));

    res.json({ success: true, data: reminders });
  } catch {
    res.status(500).json({ success: false, error: 'Failed to fetch reminders' });
  }
});

router.post('/reminders', authenticateToken, (req: Request, res: Response): void => {
  try {
    const parsed = reminderCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, error: 'Valid reminder title and date/time are required' });
      return;
    }

    const { title, description, remindAt, repeatRule } = parsed.data;
    const parsedDate = new Date(remindAt);
    if (isNaN(parsedDate.getTime())) {
      res.status(400).json({ success: false, error: 'Invalid reminder date/time format' });
      return;
    }

    const id = uuidv4();
    const isoTime = parsedDate.toISOString();

    execute(
      `INSERT INTO reminders (id, user_id, title, description, remind_at, status, repeat_rule)
       VALUES (?, ?, ?, ?, ?, 'pending', ?)`,
      [id, req.user!.userId, title, description || null, isoTime, repeatRule || 'none']
    );

    execute(
      `INSERT INTO notifications (id, user_id, type, title, message, related_id)
       VALUES (?, ?, 'general', 'Reminder Scheduled', ?, ?)`,
      [
        uuidv4(),
        req.user!.userId,
        `Reminder "${title}" scheduled for ${parsedDate.toLocaleString()}.`,
        id,
      ]
    );

    res.status(201).json({
      success: true,
      data: {
        id,
        userId: req.user!.userId,
        title,
        description: description || '',
        remindAt: isoTime,
        status: 'pending',
        repeatRule: repeatRule || 'none',
      },
    });
  } catch {
    res.status(500).json({ success: false, error: 'Failed to create reminder' });
  }
});

router.put('/reminders/:id', authenticateToken, (req: Request, res: Response): void => {
  try {
    const existing = queryOne('SELECT * FROM reminders WHERE id = ? AND user_id = ?', [req.params.id, req.user!.userId]);
    if (!existing) {
      res.status(404).json({ success: false, error: 'Reminder not found' });
      return;
    }

    const parsed = reminderUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, error: 'Invalid reminder update fields' });
      return;
    }

    const nextTitle = parsed.data.title ?? existing.title;
    const nextDesc = parsed.data.description ?? existing.description;
    const nextStatus = parsed.data.status ?? existing.status;
    const nextRepeat = parsed.data.repeatRule ?? existing.repeat_rule;
    let nextRemindAt = existing.remind_at;
    if (parsed.data.remindAt) {
      const d = new Date(parsed.data.remindAt);
      if (isNaN(d.getTime())) {
        res.status(400).json({ success: false, error: 'Invalid date/time format' });
        return;
      }
      nextRemindAt = d.toISOString();
    }

    execute(
      `UPDATE reminders
       SET title = ?, description = ?, remind_at = ?, status = ?, repeat_rule = ?, updated_at = datetime('now')
       WHERE id = ? AND user_id = ?`,
      [nextTitle, nextDesc, nextRemindAt, nextStatus, nextRepeat, req.params.id, req.user!.userId]
    );

    res.json({
      success: true,
      data: {
        id: existing.id,
        title: nextTitle,
        description: nextDesc || '',
        remindAt: nextRemindAt,
        status: nextStatus,
        repeatRule: nextRepeat,
      },
    });
  } catch {
    res.status(500).json({ success: false, error: 'Failed to update reminder' });
  }
});

router.delete('/reminders/:id', authenticateToken, (req: Request, res: Response): void => {
  try {
    const existing = queryOne('SELECT id FROM reminders WHERE id = ? AND user_id = ?', [req.params.id, req.user!.userId]);
    if (!existing) {
      res.status(404).json({ success: false, error: 'Reminder not found' });
      return;
    }
    execute('DELETE FROM reminders WHERE id = ? AND user_id = ?', [req.params.id, req.user!.userId]);
    res.json({ success: true, message: 'Reminder deleted' });
  } catch {
    res.status(500).json({ success: false, error: 'Failed to delete reminder' });
  }
});

export default router;
