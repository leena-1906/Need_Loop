import fs from 'fs';
import path from 'path';
import { v2 as cloudinary } from 'cloudinary';
import { isProductionEnv } from './httpError.js';

const PLACEHOLDER_VALUES = new Set([
  'your-cloud-name',
  'your-api-key',
  'your-api-secret',
  'replace-me',
  'changeme'
]);

function readCleanEnv(name) {
  const raw = process.env[name];
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed || PLACEHOLDER_VALUES.has(trimmed.toLowerCase())) {
    return '';
  }
  return trimmed;
}

export function isCloudinaryConfigured() {
  return Boolean(
    readCleanEnv('CLOUDINARY_CLOUD_NAME') &&
    readCleanEnv('CLOUDINARY_API_KEY') &&
    readCleanEnv('CLOUDINARY_API_SECRET')
  );
}

export function getUploadStorageStatus() {
  const cloudinaryConfigured = isCloudinaryConfigured();
  if (cloudinaryConfigured) {
    return {
      mode: 'cloudinary',
      persistent: true,
      cloudinaryConfigured: true
    };
  }
  if (isProductionEnv()) {
    return {
      mode: 'unconfigured',
      persistent: false,
      cloudinaryConfigured: false
    };
  }
  return {
    mode: 'local',
    persistent: false,
    cloudinaryConfigured: false
  };
}

export async function uploadBufferToCloudinary(buffer, { mimetype, uploader } = {}) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new Error('Cannot upload an empty image buffer.');
  }

  let targetUploader = uploader;
  if (!targetUploader) {
    const cloudName = readCleanEnv('CLOUDINARY_CLOUD_NAME');
    const apiKey = readCleanEnv('CLOUDINARY_API_KEY');
    const apiSecret = readCleanEnv('CLOUDINARY_API_SECRET');

    if (!cloudName || !apiKey || !apiSecret) {
      throw new Error('Cloudinary credentials are not configured.');
    }

    cloudinary.config({
      cloud_name: cloudName,
      api_key: apiKey,
      api_secret: apiSecret,
      secure: true
    });
    targetUploader = cloudinary.uploader;
  }

  const rawFolder = typeof process.env.CLOUDINARY_FOLDER === 'string'
    ? process.env.CLOUDINARY_FOLDER.trim().replace(/^\/+|\/+$/g, '')
    : '';
  const folder = rawFolder || 'needloop/uploads';

  return new Promise((resolve, reject) => {
    const stream = targetUploader.upload_stream(
      {
        folder,
        resource_type: 'image',
        use_filename: false,
        unique_filename: true
      },
      (err, result) => {
        if (err) {
          return reject(new Error(err?.message || 'Cloudinary upload failed.'));
        }
        if (!result || !result.secure_url) {
          return reject(new Error('Cloudinary returned an invalid upload response.'));
        }
        return resolve({
          url: result.secure_url,
          filename: result.public_id || path.basename(result.secure_url),
          size: buffer.length,
          mimetype: mimetype || 'image/jpeg',
          storage: 'cloudinary'
        });
      }
    );
    stream.end(buffer);
  });
}

export function saveBufferLocally(buffer, originalname, uploadDir, mimetype = 'image/png') {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new Error('Cannot save an empty image buffer.');
  }
  if (!fs.existsSync(uploadDir)) {
    fs.mkdirSync(uploadDir, { recursive: true });
  }
  const ext = path.extname(originalname || '').toLowerCase();
  const safeExt = ['.jpg', '.jpeg', '.png', '.webp', '.gif'].includes(ext) ? ext : '.png';
  const uniqueName = `${Date.now()}-${Math.round(Math.random() * 1E9)}${safeExt}`;
  const targetPath = path.join(uploadDir, uniqueName);
  fs.writeFileSync(targetPath, buffer);
  return {
    url: `/uploads/${uniqueName}`,
    filename: uniqueName,
    size: buffer.length,
    mimetype,
    storage: 'local'
  };
}
