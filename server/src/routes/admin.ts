
import { Router } from 'express';
import { requireAdmin } from '../auth/session.js';
import { db } from '../db/database.js';
import { parseId } from './helpers.js';

const router = Router();

// Protect every administrative endpoint.
router.use(requireAdmin);

// GET /api/admin/status
router.get('/status', (req, res) => {
  res.status(200).json({
    message: 'Administrator access granted',
    user: req.user,
  });
});

// GET /api/admin/users
// Return registered users without sensitive credentials.
router.get('/users', async (req, res, next) => {
  try {
    const users = await db
      .selectFrom('users')
      .select([
        'user_id',
        'username',
        'email',
        'is_admin',
        'created_at',
        'uncc_verified_at',
      ])
      .orderBy('user_id', 'asc')
      .execute();

    res.json(users);
  } catch (error) {
    next(error);
  }
});

// PATCH /api/admin/users/:id/promote
// Promote a regular user to administrator.
router.patch('/users/:id/promote', async (req, res, next) => {
  const userId = parseId(req.params.id);

  if (!userId) {
    res.status(400).json({ error: 'Invalid user ID' });
    return;
  }

  try {
    const user = await db
      .updateTable('users')
      .set({ is_admin: true })
      .where('user_id', '=', userId)
      .returning(['user_id', 'username', 'is_admin'])
      .executeTakeFirst();

    if (!user) {
      res.status(404).json({ error: 'User not found' });
      return;
    }

    res.json({
      message: 'User promoted to administrator',
      user,
    });
  } catch (error) {
    next(error);
  }
});

// DELETE /api/admin/users/:id
// Permanently delete a regular user account.
router.delete('/users/:id', async (req, res, next) => {
  const userId = parseId(req.params.id);

  if (!userId) {
    res.status(400).json({ error: 'Invalid user ID' });
    return;
  }

  if (userId === req.user?.user_id) {
    res.status(403).json({
      error: 'You cannot delete your own account',
    });
    return;
  }

  try {
    const deleted = await db
      .deleteFrom('users')
      .where('user_id', '=', userId)
      .where('is_admin', '=', false)
      .returning(['user_id', 'username'])
      .executeTakeFirst();

    if (!deleted) {
      const user = await db
        .selectFrom('users')
        .select('is_admin')
        .where('user_id', '=', userId)
        .executeTakeFirst();

      if (user?.is_admin) {
        res.status(403).json({
          error: 'Administrator accounts cannot be deleted',
        });
        return;
      }

      res.status(404).json({ error: 'User not found' });
      return;
    }

    res.json({
      message: 'User account deleted successfully',
      user: deleted,
    });
  } catch (error) {
    next(error);
  }
});

export default router;