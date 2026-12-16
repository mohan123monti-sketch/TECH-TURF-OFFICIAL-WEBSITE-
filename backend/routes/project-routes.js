import express from 'express';
import { getProjects, getProjectById, createProject, updateProject, deleteProject } from '../controllers/project-controller.js';
import { protect, adminOnly } from '../middleware/auth-middleware.js';

const router = express.Router();

// Internal client projects (budgets, clients, notes): admin only.
// The public portfolio lives in frontend/src/js/data/projects-data.js.
router.get('/', protect, adminOnly, getProjects);
router.get('/:id', protect, adminOnly, getProjectById);
router.post('/', protect, adminOnly, createProject);
router.put('/:id', protect, adminOnly, updateProject);
router.delete('/:id', protect, adminOnly, deleteProject);

export default router;
