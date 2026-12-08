import fs from 'fs';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import { v2 as cloudinary } from 'cloudinary';
import { getMongooseModels } from './models/schemas.js';
import { isCloudinaryConfigured } from './utils/mediaStorage.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SERVER_ROOT = path.resolve(__dirname, '..');
const ENV_PATH = path.join(SERVER_ROOT, '.env');
const UPLOAD_DIR = path.join(SERVER_ROOT, 'uploads');

const LOCAL_UPLOAD_RE = /^\/uploads\/([a-zA-Z0-9._-]+)$/;
const CONDITION_STAGES = ['before_delivery', 'delivery_received', 'return_renter', 'return_owner'];

function parseArgs(argv) {
  const dryRun = argv.includes('--dry-run');
  const execute = argv.includes('--execute');
  if (dryRun === execute) {
    throw new Error('Specify exactly one mode flag: --dry-run OR --execute');
  }
  return { mode: execute ? 'EXECUTE' : 'DRY_RUN' };
}

function getMigratedFolder() {
  const raw = typeof process.env.CLOUDINARY_MIGRATION_FOLDER === 'string'
    ? process.env.CLOUDINARY_MIGRATION_FOLDER.trim().replace(/^\/+|\/+$/g, '')
    : '';
  return raw || 'needloop/migrated';
}

function addFileRef(fileRefsMap, uploadUrl, detail) {
  const match = typeof uploadUrl === 'string' ? uploadUrl.trim().match(LOCAL_UPLOAD_RE) : null;
  if (!match) return { valid: false, reason: 'Invalid or non-/uploads/ reference' };
  const filename = match[1];
  const existing = fileRefsMap.get(filename) || {
    uploadPath: `/uploads/${filename}`,
    filename,
    localPath: path.join(UPLOAD_DIR, filename),
    references: []
  };
  existing.references.push(detail);
  fileRefsMap.set(filename, existing);
  return { valid: true, filename };
}

async function collectAuditPlan(mg) {
  const fileRefs = new Map();
  const invalidReferences = [];
  const missingFiles = [];

  const [items, requests, conversations] = await Promise.all([
    mg.Item.find({}).lean().exec(),
    mg.BorrowRequest.find({}).lean().exec(),
    mg.Conversation.find({}).lean().exec()
  ]);

  const plannedItemUpdates = [];
  let externalItemImageCount = 0;

  for (const item of items) {
    const imgs = Array.isArray(item.images) ? item.images : [];
    const matchingIndexes = [];
    for (let i = 0; i < imgs.length; i++) {
      const val = imgs[i];
      if (typeof val !== 'string' || !val.trim()) continue;
      const trimmed = val.trim();
      if (trimmed.startsWith('/uploads/')) {
        const res = addFileRef(fileRefs, trimmed, {
          collection: 'items',
          docId: String(item._id),
          field: `images[${i}]`
        });
        if (!res.valid) {
          invalidReferences.push({ collection: 'items', docId: String(item._id), field: `images[${i}]`, value: trimmed });
        } else {
          matchingIndexes.push({ index: i, uploadPath: trimmed, filename: res.filename });
        }
      } else {
        externalItemImageCount++;
      }
    }
    if (matchingIndexes.length > 0) {
      plannedItemUpdates.push({
        _id: String(item._id),
        title: item.title || '',
        fields: matchingIndexes.map((m) => `images[${m.index}]`),
        currentUrls: matchingIndexes.map((m) => m.uploadPath)
      });
    }
  }

  const plannedRequestUpdates = [];
  let externalRequestImageCount = 0;

  for (const reqDoc of requests) {
    const fields = [];
    const currentUrls = [];

    if (typeof reqDoc.itemImage === 'string' && reqDoc.itemImage.trim()) {
      const trimmed = reqDoc.itemImage.trim();
      if (trimmed.startsWith('/uploads/')) {
        const res = addFileRef(fileRefs, trimmed, {
          collection: 'borrow_requests',
          docId: String(reqDoc._id),
          field: 'itemImage'
        });
        if (!res.valid) {
          invalidReferences.push({ collection: 'borrow_requests', docId: String(reqDoc._id), field: 'itemImage', value: trimmed });
        } else {
          fields.push('itemImage');
          currentUrls.push(trimmed);
        }
      } else {
        externalRequestImageCount++;
      }
    }

    if (Array.isArray(reqDoc.itemSnapshot?.images)) {
      for (let i = 0; i < reqDoc.itemSnapshot.images.length; i++) {
        const val = reqDoc.itemSnapshot.images[i];
        if (typeof val !== 'string' || !val.trim()) continue;
        const trimmed = val.trim();
        if (trimmed.startsWith('/uploads/')) {
          const res = addFileRef(fileRefs, trimmed, {
            collection: 'borrow_requests',
            docId: String(reqDoc._id),
            field: `itemSnapshot.images[${i}]`
          });
          if (!res.valid) {
            invalidReferences.push({ collection: 'borrow_requests', docId: String(reqDoc._id), field: `itemSnapshot.images[${i}]`, value: trimmed });
          } else {
            fields.push(`itemSnapshot.images[${i}]`);
            currentUrls.push(trimmed);
          }
        } else {
          externalRequestImageCount++;
        }
      }
    }

    if (reqDoc.conditionPhotos && typeof reqDoc.conditionPhotos === 'object') {
      for (const stage of CONDITION_STAGES) {
        const entries = Array.isArray(reqDoc.conditionPhotos[stage]) ? reqDoc.conditionPhotos[stage] : [];
        for (let i = 0; i < entries.length; i++) {
          const entryUrl = entries[i]?.url;
          if (typeof entryUrl !== 'string' || !entryUrl.trim()) continue;
          const trimmed = entryUrl.trim();
          if (trimmed.startsWith('/uploads/')) {
            const res = addFileRef(fileRefs, trimmed, {
              collection: 'borrow_requests',
              docId: String(reqDoc._id),
              field: `conditionPhotos.${stage}[${i}].url`
            });
            if (!res.valid) {
              invalidReferences.push({
                collection: 'borrow_requests',
                docId: String(reqDoc._id),
                field: `conditionPhotos.${stage}[${i}].url`,
                value: trimmed
              });
            } else {
              fields.push(`conditionPhotos.${stage}[${i}].url`);
              currentUrls.push(trimmed);
            }
          } else {
            externalRequestImageCount++;
          }
        }
      }
    }

    if (fields.length > 0) {
      plannedRequestUpdates.push({
        _id: String(reqDoc._id),
        itemTitle: reqDoc.itemTitle || '',
        fields,
        currentUrls: [...new Set(currentUrls)]
      });
    }
  }

  const plannedConversationUpdates = [];
  let externalConversationImageCount = 0;

  for (const conv of conversations) {
    const img = conv.itemContext?.image;
    if (typeof img === 'string' && img.trim()) {
      const trimmed = img.trim();
      if (trimmed.startsWith('/uploads/')) {
        const res = addFileRef(fileRefs, trimmed, {
          collection: 'conversations',
          docId: String(conv._id),
          field: 'itemContext.image'
        });
        if (!res.valid) {
          invalidReferences.push({ collection: 'conversations', docId: String(conv._id), field: 'itemContext.image', value: trimmed });
        } else {
          plannedConversationUpdates.push({
            _id: String(conv._id),
            itemTitle: conv.itemContext?.title || '',
            fields: ['itemContext.image'],
            currentUrls: [trimmed]
          });
        }
      } else {
        externalConversationImageCount++;
      }
    }
  }

  const plannedUploads = [];
  for (const entry of Array.from(fileRefs.values()).sort((a, b) => a.filename.localeCompare(b.filename))) {
    const resolved = path.resolve(entry.localPath);
    const insideUploads = resolved.startsWith(path.resolve(UPLOAD_DIR) + path.sep);
    const exists = insideUploads && fs.existsSync(resolved) && fs.statSync(resolved).isFile();
    const bytes = exists ? fs.statSync(resolved).size : 0;
    if (!exists) {
      missingFiles.push({ uploadPath: entry.uploadPath, filename: entry.filename, referencedBy: entry.references });
    }
    plannedUploads.push({
      filename: entry.filename,
      uploadPath: entry.uploadPath,
      existsLocally: exists,
      bytes,
      targetPublicId: `${getMigratedFolder()}/${path.parse(entry.filename).name}`,
      referenceCount: entry.references.length,
      referencedBy: entry.references
    });
  }

  const referencedSet = new Set(fileRefs.keys());
  const allLocalUploads = fs.existsSync(UPLOAD_DIR)
    ? fs.readdirSync(UPLOAD_DIR).filter((f) => fs.statSync(path.join(UPLOAD_DIR, f)).isFile()).sort()
    : [];
  const unusedLocalUploadsSkipped = allLocalUploads.filter((f) => !referencedSet.has(f));

  return {
    plannedUploads,
    unusedLocalUploadsSkipped,
    missingFiles,
    invalidReferences,
    plannedAtlasUpdates: {
      items: plannedItemUpdates,
      borrow_requests: plannedRequestUpdates,
      conversations: plannedConversationUpdates
    },
    counts: {
      totalItemsInAtlas: items.length,
      totalRequestsInAtlas: requests.length,
      totalConversationsInAtlas: conversations.length,
      plannedUploadCount: plannedUploads.length,
      unusedLocalUploadCount: unusedLocalUploadsSkipped.length,
      itemsToUpdate: plannedItemUpdates.length,
      requestsToUpdate: plannedRequestUpdates.length,
      conversationsToUpdate: plannedConversationUpdates.length,
      externalImageUrlsPreserved:
        externalItemImageCount + externalRequestImageCount + externalConversationImageCount
    }
  };
}

async function uploadToCloudinaryIdempotent(localPath, filename) {
  const folder = getMigratedFolder();
  const publicId = path.parse(filename).name;
  const result = await cloudinary.uploader.upload(localPath, {
    folder,
    public_id: publicId,
    overwrite: false,
    unique_filename: false,
    resource_type: 'image'
  });
  if (!result || !result.secure_url) {
    throw new Error(`Cloudinary did not return a secure_url for ${filename}`);
  }
  return {
    secureUrl: result.secure_url,
    publicId: result.public_id || `${folder}/${publicId}`
  };
}

export async function runCloudinaryMediaMigration({ mode }) {
  dotenv.config({ path: ENV_PATH });

  if (!isCloudinaryConfigured()) {
    throw new Error('CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET must be set in server/.env.');
  }
  const mongoUri = typeof process.env.MONGODB_URI === 'string' ? process.env.MONGODB_URI.trim() : '';
  if (!mongoUri || !/^mongodb(\+srv)?:\/\//i.test(mongoUri)) {
    throw new Error('Valid MONGODB_URI is required in server/.env.');
  }

  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME.trim(),
    api_key: process.env.CLOUDINARY_API_KEY.trim(),
    api_secret: process.env.CLOUDINARY_API_SECRET.trim(),
    secure: true
  });

  await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 8000 });
  try {
    if (mongoose.connection.name !== 'needloop') {
      throw new Error(`Expected Atlas database "needloop", connected to "${mongoose.connection.name}"`);
    }

    const mg = getMongooseModels();
    const audit = await collectAuditPlan(mg);

    const validationPassed =
      audit.missingFiles.length === 0 && audit.invalidReferences.length === 0;

    if (mode === 'DRY_RUN') {
      return {
        mode: 'DRY_RUN',
        dbName: mongoose.connection.name,
        cloudinaryConfigured: true,
        targetFolder: getMigratedFolder(),
        validationPassed,
        ...audit,
        confirmation: {
          localUploadsModified: false,
          localJsonFilesModified: false,
          externalUrlsModified: false,
          unrelatedCollectionsModified: false,
          syntheticSurveyTouched: false
        }
      };
    }

    if (!validationPassed) {
      throw new Error(
        `Pre-execution validation failed: ${audit.missingFiles.length} missing file(s), ${audit.invalidReferences.length} invalid reference(s).`
      );
    }

    // Step 1: Idempotently upload each referenced file to Cloudinary
    const urlMap = new Map();
    const uploadedResults = [];
    for (const item of audit.plannedUploads) {
      const localPath = path.join(UPLOAD_DIR, item.filename);
      const uploaded = await uploadToCloudinaryIdempotent(localPath, item.filename);
      urlMap.set(item.uploadPath, uploaded.secureUrl);
      uploadedResults.push({
        filename: item.filename,
        uploadPath: item.uploadPath,
        cloudinaryUrl: uploaded.secureUrl,
        publicId: uploaded.publicId
      });
    }

    // Step 2: Update only matching /uploads/... references in Atlas target fields
    let updatedItems = 0;
    for (const entry of audit.plannedAtlasUpdates.items) {
      const doc = await mg.Item.findById(entry._id).lean().exec();
      if (!doc || !Array.isArray(doc.images)) continue;
      let changed = false;
      const nextImages = doc.images.map((img) => {
        const trimmed = typeof img === 'string' ? img.trim() : img;
        if (typeof trimmed === 'string' && urlMap.has(trimmed)) {
          changed = true;
          return urlMap.get(trimmed);
        }
        return img;
      });
      if (changed) {
        await mg.Item.updateOne({ _id: entry._id }, { $set: { images: nextImages } }).exec();
        updatedItems++;
      }
    }

    let updatedRequests = 0;
    for (const entry of audit.plannedAtlasUpdates.borrow_requests) {
      const doc = await mg.BorrowRequest.findById(entry._id).lean().exec();
      if (!doc) continue;
      const $set = {};

      if (typeof doc.itemImage === 'string' && urlMap.has(doc.itemImage.trim())) {
        $set.itemImage = urlMap.get(doc.itemImage.trim());
      }

      if (Array.isArray(doc.itemSnapshot?.images)) {
        let snapChanged = false;
        const nextSnapImgs = doc.itemSnapshot.images.map((img) => {
          const trimmed = typeof img === 'string' ? img.trim() : img;
          if (typeof trimmed === 'string' && urlMap.has(trimmed)) {
            snapChanged = true;
            return urlMap.get(trimmed);
          }
          return img;
        });
        if (snapChanged) {
          $set['itemSnapshot.images'] = nextSnapImgs;
        }
      }

      if (doc.conditionPhotos && typeof doc.conditionPhotos === 'object') {
        let condChanged = false;
        const nextCond = { ...doc.conditionPhotos };
        for (const stage of CONDITION_STAGES) {
          if (!Array.isArray(doc.conditionPhotos[stage])) continue;
          nextCond[stage] = doc.conditionPhotos[stage].map((photo) => {
            const url = typeof photo?.url === 'string' ? photo.url.trim() : '';
            if (url && urlMap.has(url)) {
              condChanged = true;
              return { ...photo, url: urlMap.get(url) };
            }
            return photo;
          });
        }
        if (condChanged) {
          $set.conditionPhotos = nextCond;
        }
      }

      if (Object.keys($set).length > 0) {
        await mg.BorrowRequest.updateOne({ _id: entry._id }, { $set }).exec();
        updatedRequests++;
      }
    }

    let updatedConversations = 0;
    for (const entry of audit.plannedAtlasUpdates.conversations) {
      const doc = await mg.Conversation.findById(entry._id).lean().exec();
      const curImg = typeof doc?.itemContext?.image === 'string' ? doc.itemContext.image.trim() : '';
      if (curImg && urlMap.has(curImg)) {
        await mg.Conversation.updateOne(
          { _id: entry._id },
          { $set: { 'itemContext.image': urlMap.get(curImg) } }
        ).exec();
        updatedConversations++;
      }
    }

    return {
      mode: 'EXECUTE',
      dbName: mongoose.connection.name,
      targetFolder: getMigratedFolder(),
      uploadedCount: uploadedResults.length,
      uploadedResults,
      updatedDocuments: {
        items: updatedItems,
        borrow_requests: updatedRequests,
        conversations: updatedConversations
      },
      confirmation: {
        localUploadsModified: false,
        localJsonFilesModified: false,
        externalUrlsModified: false,
        unrelatedCollectionsModified: false,
        syntheticSurveyTouched: false
      }
    };
  } finally {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.connection.close();
    }
  }
}

const isEntrypoint = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isEntrypoint) {
  try {
    const { mode } = parseArgs(process.argv.slice(2));
    const report = await runCloudinaryMediaMigration({ mode });
    console.log(JSON.stringify(report, null, 2));
    if (mode === 'DRY_RUN' && !report.validationPassed) {
      process.exit(1);
    }
  } catch (err) {
    console.error('MEDIA_MIGRATION_ERROR:', err?.message || err);
    process.exit(1);
  }
}
