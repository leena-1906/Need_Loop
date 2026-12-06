import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import mongoose from 'mongoose';
import { v4 as uuidv4 } from 'uuid';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.resolve(__dirname, '../data');

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

export let isMongoConnected = false;

export async function initDatabase(uri) {
  if (uri) {
    try {
      await mongoose.connect(uri, { serverSelectionTimeoutMS: 3000 });
      isMongoConnected = true;
      console.log('✅ Connected to MongoDB server');
      return true;
    } catch (err) {
      console.warn('⚠️ MongoDB connection failed. Falling back to persistent local JSON store:', err.message);
      isMongoConnected = false;
      return false;
    }
  } else {
    console.log('ℹ️ No MONGODB_URI provided. Using persistent local JSON store at server/data');
    isMongoConnected = false;
    return false;
  }
}

// Memory/File-backed Collection Adapter that mirrors Mongoose Model methods
class LocalCollection {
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

  // Serialize check-and-write operations to prevent concurrent double acceptance
  runExclusive(task) {
    const next = this._lockChain.then(() => task(), () => task());
    this._lockChain = next.then(() => undefined, () => undefined);
    return next;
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

  _match(item, query) {
    if (!query) return true;
    for (const key of Object.keys(query)) {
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
      const queryVal = query[key];
      const itemVal = item[key];

      if (queryVal instanceof RegExp) {
        if (!queryVal.test(String(itemVal || ''))) return false;
      } else if (typeof queryVal === 'object' && queryVal !== null) {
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

  async find(query = {}) {
    let results = this.data.filter(item => this._match(item, query));
    // clone to avoid accidental mutations
    results = JSON.parse(JSON.stringify(results));
    return this._chainable(results);
  }

  async findOne(query = {}) {
    const item = this.data.find(item => this._match(item, query));
    return item ? JSON.parse(JSON.stringify(item)) : null;
  }

  async findById(id) {
    return this.findOne({ _id: String(id) });
  }

  async create(doc) {
    const now = new Date().toISOString();
    const newDoc = {
      _id: doc._id ? String(doc._id) : uuidv4(),
      ...doc,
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
      _id: doc._id ? String(doc._id) : uuidv4(),
      ...doc,
      createdAt: doc.createdAt || now,
      updatedAt: doc.updatedAt || now,
    }));
    for (let i = created.length - 1; i >= 0; i--) {
      this.data.unshift(created[i]);
    }
    this._save();
    return JSON.parse(JSON.stringify(created));
  }

  async findByIdAndUpdate(id, update, options = { new: true }) {
    const index = this.data.findIndex(item => String(item._id) === String(id));
    if (index === -1) return null;

    const prevDoc = this.data[index];
    let updatedDoc = { ...prevDoc };
    if (update.$set) {
      updatedDoc = { ...updatedDoc, ...update.$set };
    } else {
      updatedDoc = { ...updatedDoc, ...update };
    }
    updatedDoc.updatedAt = new Date().toISOString();
    this.data[index] = updatedDoc;
    this._save();
    return JSON.parse(JSON.stringify(options.new !== false ? updatedDoc : prevDoc));
  }

  async findByIdAndDelete(id) {
    const index = this.data.findIndex(item => String(item._id) === String(id));
    if (index === -1) return null;
    const removed = this.data.splice(index, 1)[0];
    this._save();
    return removed;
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
    const self = this;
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
      async populate(field, select) {
        // Simple automatic population if needed
        return results;
      },
      then(resolve, reject) {
        return Promise.resolve(results).then(resolve, reject);
      }
    };
    return wrapper;
  }
}

// Database Models Registry
export const models = {
  User: new LocalCollection('users'),
  Item: new LocalCollection('items'),
  BorrowRequest: new LocalCollection('borrow_requests'),
  Conversation: new LocalCollection('conversations'),
  Message: new LocalCollection('messages'),
  Notification: new LocalCollection('notifications'),
  Review: new LocalCollection('reviews'),
  Report: new LocalCollection('reports'),
  CallLog: new LocalCollection('call_logs'),
  SurveyResponse: new LocalCollection('survey_responses'),
  DeliveryPartner: new LocalCollection('delivery_partners'),
  DeliveryAccount: new LocalCollection('delivery_accounts'),
  Checkout: new LocalCollection('checkouts'),
  Dispute: new LocalCollection('disputes'),
};
