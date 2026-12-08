import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import { getMongooseModels } from './models/schemas.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SERVER_DIR = path.resolve(__dirname, '..');
const DEFAULT_DATA_DIR = path.join(SERVER_DIR, 'data');

// Explicit ordered migration manifest (dependency order: accounts -> listings -> orders -> ledgers/social)
export const MIGRATION_MANIFEST = [
  { collection: 'users', modelName: 'User', file: 'users.json', optionalIfMissing: false },
  { collection: 'delivery_accounts', modelName: 'DeliveryAccount', file: 'delivery_accounts.json', optionalIfMissing: false },
  { collection: 'delivery_partners', modelName: 'DeliveryPartner', file: 'delivery_partners.json', optionalIfMissing: true },
  { collection: 'items', modelName: 'Item', file: 'items.json', optionalIfMissing: false },
  { collection: 'borrow_requests', modelName: 'BorrowRequest', file: 'borrow_requests.json', optionalIfMissing: false },
  { collection: 'checkouts', modelName: 'Checkout', file: 'checkouts.json', optionalIfMissing: false },
  { collection: 'disputes', modelName: 'Dispute', file: 'disputes.json', optionalIfMissing: true },
  { collection: 'conversations', modelName: 'Conversation', file: 'conversations.json', optionalIfMissing: false },
  { collection: 'messages', modelName: 'Message', file: 'messages.json', optionalIfMissing: false },
  { collection: 'notifications', modelName: 'Notification', file: 'notifications.json', optionalIfMissing: false },
  { collection: 'reviews', modelName: 'Review', file: 'reviews.json', optionalIfMissing: false },
  { collection: 'reports', modelName: 'Report', file: 'reports.json', optionalIfMissing: false },
  { collection: 'call_logs', modelName: 'CallLog', file: 'call_logs.json', optionalIfMissing: false }
];

// Explicitly quarantined collections excluded from migration by default
export const EXCLUDED_COLLECTIONS = [
  {
    collection: 'survey_responses',
    file: 'survey_responses.json',
    reason: 'Quarantined synthetic seed dataset (215 generated rows); not verified empirical n=15 research responses.'
  }
];

const ACTIVE_DP_STATUSES = new Set([
  'Delivery Partner Assigned',
  'Picked Up',
  'Out for Delivery',
  'Return Collected'
]);
const UNRESOLVED_DISPUTE_STATUSES = new Set(['Open', 'Awaiting Response', 'Under Review']);
const COMPLETED_CHECKOUT_STATUSES = new Set(['paid', 'settled']);

function sanitizeErrorMessage(message) {
  if (typeof message !== 'string') return 'Unknown error';
  return message.replace(/(mongodb(?:\+srv)?:\/\/)([^:@/\s]+):([^@/\s]+)@/gi, '$1***:***@');
}

function readJsonCollection(dataDir, entry) {
  const fp = path.join(dataDir, entry.file);
  if (!fs.existsSync(fp)) {
    if (entry.optionalIfMissing) {
      return { exists: false, docs: [], parseError: null };
    }
    return { exists: false, docs: [], parseError: `Required JSON file missing: ${entry.file}` };
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(fp, 'utf8'));
    if (!Array.isArray(parsed)) {
      return { exists: true, docs: [], parseError: `${entry.file} does not contain a JSON array.` };
    }
    return { exists: true, docs: parsed, parseError: null };
  } catch (err) {
    return { exists: true, docs: [], parseError: `Invalid JSON in ${entry.file}: ${err.message}` };
  }
}

function getUniqueKeysForDoc(collection, doc) {
  switch (collection) {
    case 'users':
    case 'delivery_accounts': {
      const email = typeof doc.email === 'string' ? doc.email.trim().toLowerCase() : '';
      return email ? [{ indexName: 'email_1', key: `email:${email}` }] : [];
    }
    case 'reviews': {
      if (doc.exchangeId && doc.author && doc.reviewerRole) {
        return [{ indexName: 'exchangeId_1_author_1_reviewerRole_1', key: `rev:${doc.exchangeId}:${doc.author}:${doc.reviewerRole}` }];
      }
      return [];
    }
    case 'checkouts': {
      if (doc.orderId && doc.paymentStage && COMPLETED_CHECKOUT_STATUSES.has(doc.status)) {
        return [{ indexName: 'orderId_1_paymentStage_1', key: `chk:${doc.orderId}:${doc.paymentStage}` }];
      }
      return [];
    }
    case 'disputes': {
      if (doc.orderId && UNRESOLVED_DISPUTE_STATUSES.has(doc.status)) {
        return [{ indexName: 'orderId_1', key: `disp:${doc.orderId}` }];
      }
      return [];
    }
    case 'borrow_requests': {
      const pid = doc.deliveryPartner?.partnerId;
      if (typeof pid === 'string' && pid.trim() !== '' && ACTIVE_DP_STATUSES.has(doc.status)) {
        return [{ indexName: 'deliveryPartner.partnerId_1', key: `dpActive:${pid}` }];
      }
      return [];
    }
    default:
      return [];
  }
}

function validateBasicDocument(collection, doc) {
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) {
    return 'Document is not a plain object.';
  }
  if (typeof doc._id !== 'string' || doc._id.trim() === '') {
    return 'Missing or invalid string _id.';
  }
  if ((collection === 'users' || collection === 'delivery_accounts') && (typeof doc.email !== 'string' || !doc.email.includes('@'))) {
    return 'Account document missing valid email field.';
  }
  if (collection === 'items' && (typeof doc.title !== 'string' || typeof doc.owner !== 'string')) {
    return 'Item document missing required title or owner.';
  }
  if (collection === 'borrow_requests' && (!doc.borrower || !doc.lender || !doc.item)) {
    return 'BorrowRequest missing borrower, lender, or item.';
  }
  return null;
}

export async function runMigration({
  dataDir = DEFAULT_DATA_DIR,
  uri = process.env.MONGODB_URI,
  expectedDbName = 'needloop',
  dryRun = true
} = {}) {
  const resolvedUri = typeof uri === 'string' ? uri.trim() : '';
  if (!resolvedUri || !/^mongodb(\+srv)?:\/\//i.test(resolvedUri)) {
    throw new Error('A valid MONGODB_URI (mongodb:// or mongodb+srv://) is required.');
  }

  const sourceData = {};
  const sourceParseErrors = [];
  for (const entry of MIGRATION_MANIFEST) {
    const loaded = readJsonCollection(dataDir, entry);
    sourceData[entry.collection] = loaded;
    if (loaded.parseError) {
      sourceParseErrors.push({ collection: entry.collection, error: loaded.parseError });
    }
  }

  const excludedSummary = EXCLUDED_COLLECTIONS.map((ex) => {
    const fp = path.join(dataDir, ex.file);
    let count = 0;
    if (fs.existsSync(fp)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(fp, 'utf8'));
        count = Array.isArray(parsed) ? parsed.length : 0;
      } catch {
        count = -1;
      }
    }
    return {
      collection: ex.collection,
      file: ex.file,
      sourceCount: count,
      targetCount: null,
      plannedInserts: 0,
      skippedRecords: Math.max(0, count),
      status: 'EXCLUDED_BY_POLICY',
      reason: ex.reason
    };
  });

  await mongoose.connect(resolvedUri, { serverSelectionTimeoutMS: 5000 });
  try {
    const dbName = mongoose.connection.name;
    if (expectedDbName && dbName !== expectedDbName) {
      throw new Error(`Connected to unexpected database "${dbName}" instead of "${expectedDbName}".`);
    }

    const mgModels = getMongooseModels();
    const targetSnapshots = {};

    // Read current target state (IDs and unique-index keys only; zero writes)
    for (const entry of MIGRATION_MANIFEST) {
      const model = mgModels[entry.modelName];
      const existingDocs = await model
        .find({}, { _id: 1, email: 1, exchangeId: 1, author: 1, reviewerRole: 1, orderId: 1, paymentStage: 1, status: 1, 'deliveryPartner.partnerId': 1 })
        .lean()
        .exec();

      const existingIds = new Set(existingDocs.map((d) => String(d._id)));
      const existingUniqueMap = new Map();
      for (const d of existingDocs) {
        for (const uk of getUniqueKeysForDoc(entry.collection, d)) {
          existingUniqueMap.set(uk.key, { _id: String(d._id), indexName: uk.indexName });
        }
      }
      targetSnapshots[entry.collection] = {
        targetCount: existingDocs.length,
        existingIds,
        existingUniqueMap
      };
    }

    // Build union ID sets (source + target) for referential integrity checks
    const allIds = (col) => {
      const s = new Set(targetSnapshots[col].existingIds);
      for (const d of sourceData[col].docs) {
        if (d && typeof d._id === 'string') s.add(String(d._id));
      }
      return s;
    };
    const userIds = allIds('users');
    const dpIds = new Set([...allIds('delivery_accounts'), ...allIds('delivery_partners')]);
    const itemIds = allIds('items');
    const brIds = allIds('borrow_requests');
    const convIds = allIds('conversations');

    const collectionReports = [];
    const hardValidationErrors = [...sourceParseErrors];
    const softWarnings = [];

    for (const entry of MIGRATION_MANIFEST) {
      const { docs, exists } = sourceData[entry.collection];
      const snap = targetSnapshots[entry.collection];
      const seenSourceIds = new Set();
      const seenSourceUnique = new Map();

      let duplicateIdsInSource = 0;
      let invalidDocs = 0;
      let existingIdsCount = 0;
      const toInsert = [];
      const conflicts = [];

      for (const rawDoc of docs) {
        const docErr = validateBasicDocument(entry.collection, rawDoc);
        if (docErr) {
          invalidDocs++;
          hardValidationErrors.push({ collection: entry.collection, docId: rawDoc?._id ?? null, error: docErr });
          continue;
        }

        const id = String(rawDoc._id);
        if (seenSourceIds.has(id)) {
          duplicateIdsInSource++;
          conflicts.push({ type: 'duplicate_source_id', docId: id });
          hardValidationErrors.push({ collection: entry.collection, docId: id, error: 'Duplicate _id in source JSON.' });
          continue;
        }
        seenSourceIds.add(id);

        // Source unique-key collision check
        let hasUniqueConflict = false;
        for (const uk of getUniqueKeysForDoc(entry.collection, rawDoc)) {
          if (seenSourceUnique.has(uk.key)) {
            hasUniqueConflict = true;
            conflicts.push({ type: 'source_unique_conflict', index: uk.indexName, docId: id, otherDocId: seenSourceUnique.get(uk.key) });
            hardValidationErrors.push({ collection: entry.collection, docId: id, error: `Duplicate unique key (${uk.indexName}) in source JSON.` });
          } else {
            seenSourceUnique.set(uk.key, id);
          }

          if (!snap.existingIds.has(id) && snap.existingUniqueMap.has(uk.key)) {
            const targetOwner = snap.existingUniqueMap.get(uk.key);
            hasUniqueConflict = true;
            conflicts.push({ type: 'target_unique_conflict', index: uk.indexName, docId: id, targetDocId: targetOwner._id });
            hardValidationErrors.push({
              collection: entry.collection,
              docId: id,
              error: `Unique key (${uk.indexName}) already exists in MongoDB under different _id.`
            });
          }
        }

        // Referential integrity checks
        const checkRef = (field, targetSet, refVal, soft = false) => {
          if (refVal === undefined || refVal === null || refVal === '') return;
          if (!targetSet.has(String(refVal))) {
            const msg = { collection: entry.collection, docId: id, field, error: `Missing referenced target in ${field}.` };
            if (soft) softWarnings.push(msg);
            else hardValidationErrors.push(msg);
          }
        };

        if (entry.collection === 'items') {
          checkRef('owner', userIds, rawDoc.owner);
        } else if (entry.collection === 'borrow_requests') {
          checkRef('borrower', userIds, rawDoc.borrower);
          checkRef('lender', userIds, rawDoc.lender);
          checkRef('item', itemIds, rawDoc.item);
          checkRef('deliveryPartner.partnerId', dpIds, rawDoc.deliveryPartner?.partnerId);
        } else if (entry.collection === 'checkouts') {
          checkRef('orderId', brIds, rawDoc.orderId);
          checkRef('customerId', userIds, rawDoc.customerId);
        } else if (entry.collection === 'disputes') {
          checkRef('orderId', brIds, rawDoc.orderId);
          checkRef('ownerId', userIds, rawDoc.ownerId);
          checkRef('renterId', userIds, rawDoc.renterId);
        } else if (entry.collection === 'conversations') {
          for (const p of rawDoc.participants || []) {
            checkRef('participants', userIds, p);
          }
          checkRef('itemContext.id', itemIds, rawDoc.itemContext?.id, true);
        } else if (entry.collection === 'messages') {
          checkRef('conversationId', convIds, rawDoc.conversationId);
          checkRef('sender', userIds, rawDoc.sender);
        } else if (entry.collection === 'notifications') {
          const combinedRecipients = new Set([...userIds, ...dpIds]);
          checkRef('recipient', combinedRecipients, rawDoc.recipient);
        } else if (entry.collection === 'reviews') {
          checkRef('exchangeId', brIds, rawDoc.exchangeId);
          checkRef('item', itemIds, rawDoc.item);
          checkRef('author', userIds, rawDoc.author);
          checkRef('recipient', userIds, rawDoc.recipient);
        } else if (entry.collection === 'reports') {
          checkRef('reporter', userIds, rawDoc.reporter);
        } else if (entry.collection === 'call_logs') {
          checkRef('caller', userIds, rawDoc.caller);
          checkRef('recipient', userIds, rawDoc.recipient);
        }

        if (snap.existingIds.has(id)) {
          existingIdsCount++;
        } else if (!hasUniqueConflict) {
          toInsert.push(rawDoc);
        }
      }

      collectionReports.push({
        collection: entry.collection,
        file: entry.file,
        fileExists: exists,
        sourceCount: docs.length,
        targetCount: snap.targetCount,
        plannedInserts: toInsert.length,
        existingIdsCount,
        skippedRecords: existingIdsCount,
        duplicateIdsInSource,
        invalidDocs,
        conflicts,
        insertedCount: 0,
        _docsToInsert: toInsert,
        _model: mgModels[entry.modelName]
      });
    }

    if (!dryRun) {
      if (hardValidationErrors.length > 0) {
        throw new Error(`Migration aborted due to ${hardValidationErrors.length} blocking validation error(s).`);
      }

      for (const rep of collectionReports) {
        if (rep._docsToInsert.length === 0) continue;
        // Idempotent upsert via $setOnInsert: inserts missing _id documents only; never overwrites existing Atlas records
        const ops = rep._docsToInsert.map((doc) => ({
          updateOne: {
            filter: { _id: String(doc._id) },
            update: { $setOnInsert: { ...doc, _id: String(doc._id) } },
            upsert: true
          }
        }));
        const writeRes = await rep._model.collection.bulkWrite(ops, { ordered: true });
        rep.insertedCount = writeRes.upsertedCount || 0;
        rep.targetCount = await rep._model.countDocuments({});
      }
    }

    return {
      mode: dryRun ? 'DRY_RUN' : 'EXECUTE',
      dbName,
      validationPassed: hardValidationErrors.length === 0,
      hardValidationErrorCount: hardValidationErrors.length,
      hardValidationErrors,
      softWarningCount: softWarnings.length,
      softWarnings,
      collections: collectionReports.map(({ _docsToInsert, _model, ...summary }) => summary),
      excludedCollections: excludedSummary
    };
  } finally {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.connection.close();
    }
  }
}

const isDirectCli = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isDirectCli) {
  dotenv.config({ path: path.join(SERVER_DIR, '.env') });
  const args = new Set(process.argv.slice(2));
  const executeMode = args.has('--execute');
  const dryRun = !executeMode;

  runMigration({ dryRun })
    .then((report) => {
      console.log(JSON.stringify(report, null, 2));
      if (!report.validationPassed) process.exitCode = 1;
    })
    .catch((err) => {
      console.error('Migration error:', sanitizeErrorMessage(err?.message || String(err)));
      process.exit(1);
    });
}
