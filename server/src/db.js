import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import mongoose from 'mongoose';
import { v4 as uuidv4 } from 'uuid';
import { getMongooseModels } from './models/schemas.js';
import { MongoCollection } from './models/mongoCollection.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.resolve(__dirname, '../data');

export const COLLECTION_REGISTRY = [
  ['User', 'users'],
  ['Item', 'items'],
  ['BorrowRequest', 'borrow_requests'],
  ['Conversation', 'conversations'],
  ['Message', 'messages'],
  ['Notification', 'notifications'],
  ['Review', 'reviews'],
  ['Report', 'reports'],
  ['CallLog', 'call_logs'],
  ['SurveyResponse', 'survey_responses'],
  ['DeliveryPartner', 'delivery_partners'],
  ['DeliveryAccount', 'delivery_accounts'],
  ['Checkout', 'checkouts'],
  ['Dispute', 'disputes']
];

export let isMongoConnected = false;
export let activeDbDriver = 'json';

const SUPPORTED_QUERY_LOGICAL = new Set(['$or', '$and']);
const SUPPORTED_QUERY_FIELD_OPS = new Set(['$in', '$nin', '$ne', '$regex', '$options', '$gt', '$gte', '$lt', '$lte', '$exists']);
const SUPPORTED_UPDATE_OPS = new Set(['$set', '$unset', '$inc', '$push']);

function getByPath(obj, fieldPath) {
  if (!obj || typeof obj !== 'object') return undefined;
  if (!fieldPath.includes('.')) return obj[fieldPath];
  const parts = fieldPath.split('.');
  let cur = obj;
  for (const part of parts) {
    if (cur === null || cur === undefined || typeof cur !== 'object') return undefined;
    cur = cur[part];
  }
  return cur;
}

function sanitizeMongoUriError(message) {
  if (typeof message !== 'string') return 'Unknown database connection error.';
  return message.replace(/(mongodb(?:\+srv)?:\/\/)([^:@/\s]+):([^@/\s]+)@/gi, '$1***:***@');
}

export function getDatabaseDriver(explicitDriver = process.env.DB_DRIVER) {
  if (explicitDriver === undefined || explicitDriver === null || String(explicitDriver).trim() === '') {
    return 'json';
  }
  const normalized = String(explicitDriver).trim().toLowerCase();
  if (normalized === 'json' || normalized === 'mongo') {
    return normalized;
  }
  throw new Error(`Invalid DB_DRIVER "${explicitDriver}". Supported values are "json" and "mongo".`);
}

// Memory/File-backed Collection Adapter that mirrors Mongoose Model methods
export class LocalCollection {
  constructor(name) {
    this.name = name;
    this.filePath = path.join(DATA_DIR, `${name}.json`);
    this.data = this._load();
    this._lockChain = Promise.resolve();
    this._afterCreateHook = null;
  }

  setAfterCreateHook(fn) {
    this._afterCreateHook = typeof fn === 'function' ? fn : null;
  }

  // Serialize check-and-write operations within a single Node process
  runExclusive(task) {
    const next = this._lockChain.then(() => task(), () => task());
    this._lockChain = next.then(() => undefined, () => undefined);
    return next;
  }

  _ensureDataDir() {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
  }

  _load() {
    try {
      if (fs.existsSync(this.filePath)) {
        const raw = fs.readFileSync(this.filePath, 'utf-8');
        return JSON.parse(raw);
      }
    } catch (e) {
      console.error(`Error loading data for ${this.name}:`, e.message);
    }
    return [];
  }

  _save() {
    this._ensureDataDir();
    const tmpPath = `${this.filePath}.${process.pid}.${Date.now()}.tmp`;
    try {
      fs.writeFileSync(tmpPath, JSON.stringify(this.data, null, 2), 'utf-8');
      fs.renameSync(tmpPath, this.filePath);
    } catch (e) {
      try {
        if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
      } catch {}
      console.error(`Error saving data for ${this.name}:`, e.message);
    }
  }

  _applyUpdate(prevDoc, update) {
    if (!update || typeof update !== 'object' || Array.isArray(update)) {
      throw new Error('Update payload must be an object.');
    }
    const keys = Object.keys(update);
    const hasDollarOps = keys.some((k) => k.startsWith('$'));
    let updatedDoc = { ...prevDoc };

    if (!hasDollarOps) {
      updatedDoc = { ...updatedDoc, ...update };
    } else {
      for (const key of keys) {
        if (key.startsWith('$') && !SUPPORTED_UPDATE_OPS.has(key)) {
          throw new Error(`Unsupported update operator "${key}" in LocalCollection.`);
        }
      }
      if (update.$set && typeof update.$set === 'object') {
        updatedDoc = { ...updatedDoc, ...update.$set };
      }
      if (update.$unset && typeof update.$unset === 'object') {
        for (const field of Object.keys(update.$unset)) {
          delete updatedDoc[field];
        }
      }
      if (update.$inc && typeof update.$inc === 'object') {
        for (const [field, delta] of Object.entries(update.$inc)) {
          const curVal = Number(updatedDoc[field]) || 0;
          updatedDoc[field] = curVal + Number(delta || 0);
        }
      }
      if (update.$push && typeof update.$push === 'object') {
        for (const [field, val] of Object.entries(update.$push)) {
          const arr = Array.isArray(updatedDoc[field]) ? [...updatedDoc[field]] : [];
          arr.push(val);
          updatedDoc[field] = arr;
        }
      }
    }

    updatedDoc.updatedAt = new Date().toISOString();
    return updatedDoc;
  }

  _match(item, query) {
    if (!query) return true;
    for (const key of Object.keys(query)) {
      if (key.startsWith('$')) {
        if (!SUPPORTED_QUERY_LOGICAL.has(key)) {
          throw new Error(`Unsupported query operator "${key}" in LocalCollection.`);
        }
        if (key === '$or' && Array.isArray(query.$or)) {
          const matchesAny = query.$or.some(subQuery => this._match(item, subQuery));
          if (!matchesAny) return false;
          continue;
        }
        if (key === '$and' && Array.isArray(query.$and)) {
          const matchesAll = query.$and.every(subQuery => this._match(item, subQuery));
          if (!matchesAll) return false;
          continue;
        }
      }
      const queryVal = query[key];
      const itemVal = getByPath(item, key);

      if (queryVal instanceof RegExp) {
        if (!queryVal.test(String(itemVal || ''))) return false;
      } else if (typeof queryVal === 'object' && queryVal !== null) {
        for (const op of Object.keys(queryVal)) {
          if (op.startsWith('$') && !SUPPORTED_QUERY_FIELD_OPS.has(op)) {
            throw new Error(`Unsupported field query operator "${op}" in LocalCollection.`);
          }
        }
        if (queryVal.$exists !== undefined) {
          const exists = itemVal !== undefined && itemVal !== null;
          if (Boolean(queryVal.$exists) !== exists) return false;
        }
        if (queryVal.$in !== undefined) {
          if (!Array.isArray(queryVal.$in) || !queryVal.$in.some(v => v === itemVal || String(v) === String(itemVal))) {
            return false;
          }
        }
        if (queryVal.$nin !== undefined) {
          if (Array.isArray(queryVal.$nin) && queryVal.$nin.some(v => v === itemVal || String(v) === String(itemVal))) {
            return false;
          }
        }
        if (queryVal.$ne !== undefined) {
          if (itemVal === queryVal.$ne || String(itemVal) === String(queryVal.$ne)) return false;
        }
        if (queryVal.$regex !== undefined) {
          const re = queryVal.$regex instanceof RegExp
            ? queryVal.$regex
            : new RegExp(queryVal.$regex, queryVal.$options || 'i');
          if (!re.test(String(itemVal || ''))) return false;
        }
        if (queryVal.$gt !== undefined && !(itemVal > queryVal.$gt)) {
          return false;
        }
        if (queryVal.$gte !== undefined && !(itemVal >= queryVal.$gte)) {
          return false;
        }
        if (queryVal.$lt !== undefined && !(itemVal < queryVal.$lt)) {
          return false;
        }
        if (queryVal.$lte !== undefined && !(itemVal <= queryVal.$lte)) {
          return false;
        }
      } else {
        if (String(itemVal) !== String(queryVal)) return false;
      }
    }
    return true;
  }

  find(query = {}) {
    let results = this.data.filter(item => this._match(item, query));
    results = JSON.parse(JSON.stringify(results));
    return this._chainable(results);
  }

  async findOne(query = {}) {
    const item = this.data.find(entry => this._match(entry, query));
    return item ? JSON.parse(JSON.stringify(item)) : null;
  }

  async findById(id) {
    if (id === undefined || id === null) return null;
    return this.findOne({ _id: String(id) });
  }

  async create(doc) {
    const now = new Date().toISOString();
    const newDoc = {
      ...doc,
      _id: doc._id ? String(doc._id) : uuidv4(),
      createdAt: doc.createdAt || now,
      updatedAt: doc.updatedAt || now,
    };
    this.data.unshift(newDoc);
    this._save();
    const cloned = JSON.parse(JSON.stringify(newDoc));
    if (this._afterCreateHook) {
      try {
        this._afterCreateHook(cloned);
      } catch {}
    }
    return cloned;
  }

  async insertMany(docs) {
    if (!Array.isArray(docs) || docs.length === 0) return [];
    const now = new Date().toISOString();
    const created = docs.map(doc => ({
      ...doc,
      _id: doc._id ? String(doc._id) : uuidv4(),
      createdAt: doc.createdAt || now,
      updatedAt: doc.updatedAt || now,
    }));
    for (let i = created.length - 1; i >= 0; i--) {
      this.data.unshift(created[i]);
    }
    this._save();
    return JSON.parse(JSON.stringify(created));
  }

  async findOneAndUpdate(query, update, options = { new: true }) {
    const index = this.data.findIndex(item => this._match(item, query));
    if (index === -1) return null;
    const prevDoc = this.data[index];
    const updatedDoc = this._applyUpdate(prevDoc, update);
    this.data[index] = updatedDoc;
    this._save();
    return JSON.parse(JSON.stringify(options?.new !== false ? updatedDoc : prevDoc));
  }

  async findByIdAndUpdate(id, update, options = { new: true }) {
    if (id === undefined || id === null) return null;
    return this.findOneAndUpdate({ _id: String(id) }, update, options);
  }

  async findByIdAndDelete(id) {
    if (id === undefined || id === null) return null;
    const index = this.data.findIndex(item => String(item._id) === String(id));
    if (index === -1) return null;
    const removed = this.data.splice(index, 1)[0];
    this._save();
    return JSON.parse(JSON.stringify(removed));
  }

  async updateOne(query, update) {
    const index = this.data.findIndex(item => this._match(item, query));
    if (index === -1) return { matchedCount: 0, modifiedCount: 0 };
    this.data[index] = this._applyUpdate(this.data[index], update);
    this._save();
    return { matchedCount: 1, modifiedCount: 1 };
  }

  async deleteOne(query) {
    const index = this.data.findIndex(item => this._match(item, query));
    if (index === -1) return { deletedCount: 0 };
    this.data.splice(index, 1);
    this._save();
    return { deletedCount: 1 };
  }

  async countDocuments(query = {}) {
    return this.data.filter(item => this._match(item, query)).length;
  }

  async deleteMany(query = {}) {
    const initialCount = this.data.length;
    this.data = this.data.filter(item => !this._match(item, query));
    this._save();
    return { deletedCount: initialCount - this.data.length };
  }

  _chainable(results) {
    const wrapper = {
      results,
      sort(criteria) {
        if (criteria) {
          const [field, order] = Object.entries(criteria)[0] || ['createdAt', -1];
          results.sort((a, b) => {
            const valA = a[field] || '';
            const valB = b[field] || '';
            if (valA < valB) return order === -1 ? 1 : -1;
            if (valA > valB) return order === -1 ? -1 : 1;
            return 0;
          });
        }
        return this;
      },
      limit(n) {
        results = results.slice(0, n);
        return this;
      },
      skip(n) {
        results = results.slice(n);
        return this;
      },
      async populate() {
        return results;
      },
      then(resolve, reject) {
        return Promise.resolve(results).then(resolve, reject);
      }
    };
    return wrapper;
  }
}

function createJsonModels() {
  const registry = {};
  for (const [modelName, collectionName] of COLLECTION_REGISTRY) {
    registry[modelName] = new LocalCollection(collectionName);
  }
  return registry;
}

function createMongoModels() {
  const mongooseModels = getMongooseModels();
  const registry = {};
  for (const [modelName, collectionName] of COLLECTION_REGISTRY) {
    registry[modelName] = new MongoCollection(collectionName, mongooseModels[modelName]);
  }
  return registry;
}

// Database Models Registry (initialized in JSON mode by default; switched cleanly in-place by initDatabase)
export const models = createJsonModels();

function bindModelsFrom(nextModels) {
  const existingNotifHook = models.Notification?._afterCreateHook || null;
  for (const [modelName] of COLLECTION_REGISTRY) {
    models[modelName] = nextModels[modelName];
  }
  if (existingNotifHook && models.Notification) {
    models.Notification.setAfterCreateHook(existingNotifHook);
  }
}

export async function initDatabase(uriOrOptions, maybeOptions = {}) {
  const options = typeof uriOrOptions === 'object' && uriOrOptions !== null
    ? uriOrOptions
    : { uri: uriOrOptions, ...maybeOptions };

  const driver = getDatabaseDriver(options.driver ?? process.env.DB_DRIVER);

  if (driver === 'json') {
    activeDbDriver = 'json';
    isMongoConnected = false;
    bindModelsFrom(createJsonModels());
    console.log('ℹ️ DB_DRIVER=json: Using persistent local JSON store at server/data');
    return { driver: 'json', connected: false };
  }

  const resolvedUri = typeof (options.uri ?? process.env.MONGODB_URI) === 'string'
    ? (options.uri ?? process.env.MONGODB_URI).trim()
    : '';

  if (!resolvedUri || !/^mongodb(\+srv)?:\/\//i.test(resolvedUri)) {
    throw new Error('Database configuration error: DB_DRIVER=mongo requires a valid MONGODB_URI (mongodb:// or mongodb+srv://).');
  }

  try {
    await mongoose.connect(resolvedUri, {
      serverSelectionTimeoutMS: Number(options.serverSelectionTimeoutMS) || 5000
    });
  } catch (err) {
    isMongoConnected = false;
    throw new Error(`MongoDB connection failed: ${sanitizeMongoUriError(err?.message)}`);
  }

  isMongoConnected = true;
  activeDbDriver = 'mongo';
  bindModelsFrom(createMongoModels());
  console.log('✅ DB_DRIVER=mongo: Connected to MongoDB server');
  return { driver: 'mongo', connected: true };
}

export async function closeDatabase() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.connection.close();
  }
  isMongoConnected = false;
}

export function getDatabaseHealth() {
  const connected = activeDbDriver === 'json'
    ? true
    : Boolean(isMongoConnected && mongoose.connection.readyState === 1);
  return {
    driver: activeDbDriver,
    connected
  };
}
