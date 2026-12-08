import { v4 as uuidv4 } from 'uuid';

const SUPPORTED_QUERY_LOGICAL = new Set(['$or', '$and']);
const SUPPORTED_QUERY_FIELD_OPS = new Set(['$in', '$nin', '$ne', '$regex', '$options', '$gt', '$gte', '$lt', '$lte', '$exists']);
const SUPPORTED_UPDATE_OPS = new Set(['$set', '$unset', '$inc', '$push']);

function validateFilter(query) {
  if (!query || typeof query !== 'object' || Array.isArray(query)) {
    return {};
  }
  const normalized = {};
  for (const [key, value] of Object.entries(query)) {
    if (key.startsWith('$')) {
      if (!SUPPORTED_QUERY_LOGICAL.has(key)) {
        throw new Error(`Unsupported query operator "${key}" in MongoCollection.`);
      }
      if (!Array.isArray(value)) {
        throw new Error(`Logical operator "${key}" requires an array.`);
      }
      normalized[key] = value.map(validateFilter);
      continue;
    }

    if (value instanceof RegExp) {
      normalized[key] = value;
      continue;
    }

    if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
      const sub = {};
      for (const [op, opVal] of Object.entries(value)) {
        if (op.startsWith('$') && !SUPPORTED_QUERY_FIELD_OPS.has(op)) {
          throw new Error(`Unsupported field query operator "${op}" in MongoCollection.`);
        }
        sub[op] = opVal;
      }
      normalized[key] = sub;
      continue;
    }

    if (key === '_id' && value !== undefined && value !== null) {
      normalized[key] = String(value);
    } else {
      normalized[key] = value;
    }
  }
  return normalized;
}

function buildMongoUpdate(update = {}) {
  if (!update || typeof update !== 'object' || Array.isArray(update)) {
    throw new Error('Update payload must be an object.');
  }

  const now = new Date().toISOString();
  const keys = Object.keys(update);
  const hasDollarOps = keys.some((k) => k.startsWith('$'));

  if (!hasDollarOps) {
    return { $set: { ...update, updatedAt: now } };
  }

  for (const key of keys) {
    if (key.startsWith('$') && !SUPPORTED_UPDATE_OPS.has(key)) {
      throw new Error(`Unsupported update operator "${key}" in MongoCollection.`);
    }
  }

  const result = { ...update };
  result.$set = { ...(update.$set || {}), updatedAt: now };
  return result;
}

function toPlainObject(doc) {
  if (!doc) return null;
  if (typeof doc.toObject === 'function') {
    return doc.toObject({ depopulate: true });
  }
  return doc;
}

export class MongoCollection {
  constructor(name, mongooseModel) {
    this.name = name;
    this.model = mongooseModel;
    this._lockChain = Promise.resolve();
    this._afterCreateHook = null;
  }

  setAfterCreateHook(fn) {
    this._afterCreateHook = typeof fn === 'function' ? fn : null;
  }

  // Process-local serialization parity with LocalCollection; multi-instance concurrency uses DB atomic ops & indexes.
  runExclusive(task) {
    const next = this._lockChain.then(() => task(), () => task());
    this._lockChain = next.then(() => undefined, () => undefined);
    return next;
  }

  async create(doc) {
    const now = new Date().toISOString();
    const payload = {
      ...doc,
      _id: doc?._id ? String(doc._id) : uuidv4(),
      createdAt: doc?.createdAt || now,
      updatedAt: doc?.updatedAt || now
    };
    const created = await this.model.create(payload);
    const plain = toPlainObject(created);
    if (this._afterCreateHook) {
      try {
        this._afterCreateHook(plain);
      } catch {}
    }
    return plain;
  }

  async insertMany(docs) {
    if (!Array.isArray(docs) || docs.length === 0) return [];
    const now = new Date().toISOString();
    const payloads = docs.map((doc) => ({
      ...doc,
      _id: doc?._id ? String(doc._id) : uuidv4(),
      createdAt: doc?.createdAt || now,
      updatedAt: doc?.updatedAt || now
    }));
    const created = await this.model.insertMany(payloads, { ordered: true });
    return created.map(toPlainObject);
  }

  find(query = {}) {
    const filter = validateFilter(query);
    let sortCriteria = null;
    let limitCount = null;
    let skipCount = null;
    const model = this.model;

    const wrapper = {
      sort(criteria) {
        sortCriteria = criteria || null;
        return this;
      },
      limit(n) {
        limitCount = Number.isFinite(Number(n)) ? Number(n) : null;
        return this;
      },
      skip(n) {
        skipCount = Number.isFinite(Number(n)) ? Number(n) : null;
        return this;
      },
      async populate() {
        return wrapper._exec();
      },
      _exec() {
        let cursor = model.find(filter).lean();
        if (sortCriteria) cursor = cursor.sort(sortCriteria);
        if (skipCount !== null) cursor = cursor.skip(skipCount);
        if (limitCount !== null) cursor = cursor.limit(limitCount);
        return cursor.exec();
      },
      then(resolve, reject) {
        return wrapper._exec().then(resolve, reject);
      }
    };
    return wrapper;
  }

  async findOne(query = {}) {
    const filter = validateFilter(query);
    return this.model.findOne(filter).lean().exec();
  }

  async findById(id) {
    if (id === undefined || id === null) return null;
    return this.model.findById(String(id)).lean().exec();
  }

  async findOneAndUpdate(query, update, options = { new: true }) {
    const filter = validateFilter(query);
    const updateDoc = buildMongoUpdate(update);
    const returnNew = options?.new !== false;
    return this.model
      .findOneAndUpdate(filter, updateDoc, {
        returnDocument: returnNew ? 'after' : 'before',
        lean: true
      })
      .exec();
  }

  async findByIdAndUpdate(id, update, options = { new: true }) {
    if (id === undefined || id === null) return null;
    const updateDoc = buildMongoUpdate(update);
    const returnNew = options?.new !== false;
    return this.model
      .findByIdAndUpdate(String(id), updateDoc, {
        returnDocument: returnNew ? 'after' : 'before',
        lean: true
      })
      .exec();
  }

  async findByIdAndDelete(id) {
    if (id === undefined || id === null) return null;
    return this.model.findByIdAndDelete(String(id)).lean().exec();
  }

  async updateOne(query, update) {
    const filter = validateFilter(query);
    const updateDoc = buildMongoUpdate(update);
    return this.model.updateOne(filter, updateDoc).exec();
  }

  async deleteOne(query) {
    const filter = validateFilter(query);
    return this.model.deleteOne(filter).exec();
  }

  async countDocuments(query = {}) {
    const filter = validateFilter(query);
    return this.model.countDocuments(filter).exec();
  }

  async deleteMany(query = {}) {
    const filter = validateFilter(query);
    return this.model.deleteMany(filter).exec();
  }
}
