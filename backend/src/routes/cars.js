
import { Router } from 'express';
import mongoose from 'mongoose';
import Car from '../models/Car.js';
import Booking from '../models/Booking.js';
import { requireAuth } from '../middleware/auth.js';
import { upload } from '../middleware/upload.js';
import cloudinary, { cloudinaryEnabled } from '../config/cloudinary.js';
import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import sharp from 'sharp';

const router = Router();

const __dirname = path.dirname(fileURLToPath(import.meta.url));


// Delete images from Cloudinary
async function deleteCloudinaryImages(publicIds = []) {
  if (!cloudinaryEnabled || !Array.isArray(publicIds)) {
    return [];
  }

  const uniqueIds = [...new Set(publicIds.filter(Boolean))];

  const results = await Promise.allSettled(
    uniqueIds.map((publicId) =>
      cloudinary.uploader.destroy(publicId, {
        resource_type: 'image'
      })
    )
  );

  const failedDeletes = [];

  results.forEach((result, index) => {
    if (result.status === 'rejected') {
      failedDeletes.push(uniqueIds[index]);
      return;
    }

    const deleteResult = result.value?.result;

    // "not found" means the image is already absent
    if (deleteResult !== 'ok' && deleteResult !== 'not found') {
      failedDeletes.push(uniqueIds[index]);
    }
  });

  return failedDeletes;
}


// GET all cars
router.get('/', async (req, res, next) => {
  try {
    const cars = await Car.find().sort({ createdAt: 1 });
    res.json(cars);
  } catch (e) {
    next(e);
  }
});


// GET single car by ID
router.get('/:id', async (req, res, next) => {
  try {
    const { id } = req.params;

    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({
        message: 'Invalid car ID'
      });
    }

    const car = await Car.findById(id);

    if (!car) {
      return res.status(404).json({
        message: 'Car not found'
      });
    }

    res.json(car);
  } catch (e) {
    next(e);
  }
});


// Upload car image
router.post(
  '/upload',
  requireAuth,
  upload.single('image'),
  async (req, res, next) => {
    try {
      if (!req.file) {
        return res.status(400).json({
          message: 'Choose an image first'
        });
      }

      // Compress and convert image to WebP
      const compressedImage = await sharp(req.file.buffer)
        .rotate()
        .resize({
          width: 1200,
          height: 1200,
          fit: 'inside',
          withoutEnlargement: true
        })
        .webp({ quality: 80 })
        .toBuffer();

      // Upload to Cloudinary
      if (cloudinaryEnabled) {
        const result = await new Promise((resolve, reject) => {
          const stream = cloudinary.uploader.upload_stream(
            {
              folder: 'alburaak/cars',
              resource_type: 'image',
              format: 'webp'
            },
            (err, data) => {
              if (err) reject(err);
              else resolve(data);
            }
          );

          stream.end(compressedImage);
        });

        return res.json({
          url: result.secure_url,
          public_id: result.public_id
        });
      }

      // Local upload fallback
      const dir = path.resolve(__dirname, '../../uploads');

      await fs.mkdir(dir, { recursive: true });

      const filename = `car-${Date.now()}-${Math.random()
        .toString(36)
        .slice(2)}.webp`;

      await fs.writeFile(
        path.join(dir, filename),
        compressedImage
      );

      return res.json({
        url: `/uploads/${filename}`,
        public_id: null
      });

    } catch (e) {
      next(e);
    }
  }
);


// Import cars
router.post('/import', requireAuth, async (req, res, next) => {
  try {
    if (await Car.countDocuments()) {
      return res.status(409).json({
        message: 'Cars already exist; import is only available for an empty database'
      });
    }

    const rows = Array.isArray(req.body.cars)
      ? req.body.cars
      : [];

    if (!rows.length) {
      return res.status(400).json({
        message: 'No cars supplied'
      });
    }

    const clean = rows.map(({ id, _id, createdAt, updatedAt, ...c }) => ({
      ...c,
      img: typeof c.img === 'string' && c.img.startsWith('data:')
        ? '/images/car.webp'
        : c.img
    }));

    const inserted = await Car.insertMany(clean);

    res.status(201).json(inserted);
  } catch (e) {
    next(e);
  }
});


// Create car
router.post('/', requireAuth, async (req, res, next) => {
  try {
    const car = await Car.create(req.body);

    res.status(201).json(car);
  } catch (e) {
    next(e);
  }
});


// Update car
router.put('/:id', requireAuth, async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({
        message: 'Invalid car ID'
      });
    }

    const existingCar = await Car.findById(req.params.id);

    if (!existingCar) {
      return res.status(404).json({
        message: 'Car not found'
      });
    }

    const oldIds = existingCar.cloudinaryPublicIds || [];

    // Keep old IDs if frontend does not send the field
  const newIds = Array.isArray(req.body.cloudinaryPublicIds)
  ? req.body.cloudinaryPublicIds.map(id => id || '')
  : oldIds;

const removedIds = oldIds.filter(
  id => id && !newIds.includes(id)
);

    // Update MongoDB first
    const updatedCar = await Car.findByIdAndUpdate(
      req.params.id,
      {
        ...req.body,
        cloudinaryPublicIds: newIds
      },
      {
        new: true,
        runValidators: true
      }
    );

    // Delete removed images from Cloudinary
    const failedDeletes = await deleteCloudinaryImages(removedIds);

    res.json({
      message: 'Car updated successfully',
      car: updatedCar,
      failedImageDeletions: failedDeletes
    });

  } catch (e) {
    next(e);
  }
});


// Delete car
router.delete('/:id', requireAuth, async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({
        message: 'Invalid car ID'
      });
    }

    const car = await Car.findById(req.params.id);

    if (!car) {
      return res.status(404).json({
        message: 'Car not found'
      });
    }

    const publicIds = car.cloudinaryPublicIds || [];

    // Delete car and its bookings from MongoDB
    await Car.findByIdAndDelete(req.params.id);

    await Booking.deleteMany({
      car: car._id
    });

    // Delete associated images from Cloudinary
    const failedDeletes = await deleteCloudinaryImages(publicIds);

    res.json({
      message: 'Car and its booking records deleted',
      cloudinaryImagesDeleted: publicIds.length - failedDeletes.length,
      failedImageDeletions: failedDeletes
    });

  } catch (e) {
    next(e);
  }
});


export default router;
