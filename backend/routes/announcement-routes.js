import express from 'express';
import {
  getAllAnnouncements,
  createAnnouncement,
  updateAnnouncement,
  deleteAnnouncement
} from '../controllers/announcement-controller.js';
import { protect, adminOnly, requirePermission } from '../middleware/auth-middleware.js';

const router = express.Router();


// Get all announcements
router.get('/', protect, requirePermission('content'), getAllAnnouncements);

// Create new announcement
router.post('/', protect, requirePermission('content'), createAnnouncement);

// Update announcement
router.put('/:id', protect, requirePermission('content'), updateAnnouncement);

// Delete announcement
router.delete('/:id', protect, requirePermission('content'), deleteAnnouncement);

export default router;
