const express = require('express');
const mongoose = require('mongoose');
const multer = require('multer');
const Image = require('../models/Image');
const requireAuth = require('../middleware/auth');
const { requireStaff } = requireAuth;

const router = express.Router();

// Multer parses the multipart upload and keeps the file in memory (no disk),
// then we save the bytes into MongoDB Atlas so images persist across redeploys.
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB
  fileFilter: (req, file, cb) => {
    if (/^image\/(jpeg|png|webp|gif)$/.test(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Only JPG, PNG, GIF or WEBP images are allowed'));
    }
  },
});

// POST /api/images — multipart/form-data, field name "image"
// Returns { imageUrl: "/api/images/<id>" }
router.post('/', requireAuth, requireStaff, (req, res) => {
  upload.single('image')(req, res, async (err) => {
    if (err) {
      const message =
        err.code === 'LIMIT_FILE_SIZE' ? 'Image is too large (max 5MB)' : err.message;
      return res.status(400).json({ message: message || 'Upload failed' });
    }
    if (!req.file) {
      return res.status(400).json({ message: 'No file uploaded' });
    }

    try {
      const doc = await Image.create({
        data: req.file.buffer,
        contentType: req.file.mimetype,
        ownerId: req.user.id,
      });
      res.status(201).json({ imageUrl: `/api/images/${doc._id.toString()}` });
    } catch (e) {
      console.error('Image save error:', e);
      res.status(500).json({ message: 'Could not save image' });
    }
  });
});

// GET /api/images/:id — public, so <img src> tags work without auth headers
router.get('/:id', async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(404).end();
    }
    const doc = await Image.findById(req.params.id);
    if (!doc) return res.status(404).end();

    res.set('Content-Type', doc.contentType);
    res.set('Cache-Control', 'public, max-age=31536000, immutable');
    res.send(doc.data);
  } catch (err) {
    console.error('Image fetch error:', err);
    res.status(500).end();
  }
});

module.exports = router;
