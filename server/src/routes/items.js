import express from 'express';
import { models } from '../db.js';
import { authMiddleware, optionalAuthMiddleware, isStandardUserRole } from '../auth.js';
import { sendServerError } from '../utils/httpError.js';
import { ALLOWED_ITEM_CATEGORIES, normalizeItemCategory } from '../categories.js';
import {
  MMR_LOCATIONS,
  getHaversineDistanceKm,
  findMmrLocation,
  findNearestMmrLocation,
  isWithinMmrCoverage
} from '../locations.js';

const router = express.Router();

function sanitizePublicItem(item, viewerUser) {
  const isOwner = viewerUser && String(viewerUser._id) === String(item.owner);
  if (isOwner) {
    return item;
  }

  const { pickupInstructions, ...rest } = item;
  if (rest.location) {
    const publicLoc = {};
    if (rest.location.neighbourhood || rest.ownerNeighbourhood) {
      publicLoc.neighbourhood = rest.location.neighbourhood || rest.ownerNeighbourhood;
    }
    if (rest.location.city) {
      publicLoc.city = rest.location.city;
    }
    rest.location = Object.keys(publicLoc).length > 0 ? publicLoc : undefined;
  }
  return rest;
}

function validateAndBuildPickupLocation({ locationName, pickupLat, pickupLng, fallbackNeighbourhood }) {
  const hasLat = pickupLat !== undefined && pickupLat !== null && pickupLat !== '';
  const hasLng = pickupLng !== undefined && pickupLng !== null && pickupLng !== '';

  if (hasLat || hasLng) {
    const lat = parseFloat(pickupLat);
    const lng = parseFloat(pickupLng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      return { error: 'Pickup latitude and longitude must be valid numbers.' };
    }
    if (!isWithinMmrCoverage(lat, lng)) {
      return {
        error:
          'Pickup coordinates are outside our supported Mumbai Metropolitan Region (MMR) coverage area.'
      };
    }

    let matched = null;
    if (typeof locationName === 'string' && locationName.trim()) {
      matched = findMmrLocation(locationName);
      if (!matched) {
        return {
          error:
            'Pickup locality must be within the approved Mumbai Metropolitan Region (MMR) coverage.'
        };
      }
    } else {
      matched = findNearestMmrLocation(lat, lng);
    }

    return {
      neighbourhood: matched ? matched.label : 'MMR Area',
      location: {
        lat,
        lng,
        neighbourhood: matched ? matched.label : 'MMR Area',
        city: matched ? matched.city : 'MMR',
        coordinateSource: 'gps'
      }
    };
  }

  const candidateName =
    (typeof locationName === 'string' && locationName.trim()) ||
    (typeof fallbackNeighbourhood === 'string' && fallbackNeighbourhood.trim()) ||
    '';

  const matched = findMmrLocation(candidateName);
  if (!matched) {
    return {
      error:
        'Pickup location must be within the approved Mumbai Metropolitan Region (MMR) coverage (Mumbai, Thane, Kalyan, Dombivli, Badlapur, Ambernath, Titwala, Shahad, Ulhasnagar, Navi Mumbai).'
    };
  }

  return {
    neighbourhood: matched.label,
    location: {
      lat: matched.lat,
      lng: matched.lng,
      neighbourhood: matched.label,
      city: matched.city,
      coordinateSource: 'locality_center'
    }
  };
}

// Get supported MMR coverage list
router.get('/coverage/locations', (req, res) => {
  res.json({ locations: MMR_LOCATIONS, defaultRadiusKm: 5 });
});

// List / search items with filters, MMR coverage check & real coordinate distance matching
router.get('/', optionalAuthMiddleware, async (req, res) => {
  try {
    const { search, category, condition, owner, sort, lat, lng, radiusKm, location } = req.query;
    let query = {};

    if (owner) {
      query.owner = owner;
      const canSeePaused = req.user && String(req.user._id) === String(owner);
      if (!canSeePaused) {
        query.isPaused = { $ne: true };
      }
    } else {
      query.isPaused = { $ne: true };
    }

    if (category && category !== 'All') {
      const normalizedCategory = normalizeItemCategory(category);
      query.category = normalizedCategory || category;
    }

    if (condition && condition !== 'All') {
      query.condition = condition;
    }

    let items = await models.Item.find(query);

    // In-memory text search if provided
    if (search && search.trim()) {
      const q = search.toLowerCase().trim();
      items = items.filter(
        (item) =>
          item.title.toLowerCase().includes(q) ||
          item.description.toLowerCase().includes(q) ||
          item.category.toLowerCase().includes(q)
      );
    }

    // Resolve user coordinates (explicit GPS/manual lat+lng OR manual MMR city/locality name)
    const hasLatParam = lat !== undefined && lat !== '';
    const hasLngParam = lng !== undefined && lng !== '';
    let userLat = hasLatParam ? parseFloat(lat) : null;
    let userLng = hasLngParam ? parseFloat(lng) : null;
    let resolvedLocationName = null;

    if (hasLatParam || hasLngParam) {
      if (!Number.isFinite(userLat) || !Number.isFinite(userLng)) {
        return res.status(400).json({ error: 'Invalid location coordinates.' });
      }
      if (!isWithinMmrCoverage(userLat, userLng)) {
        return res.json({
          items: [],
          total: 0,
          outOfCoverage: true,
          message: 'Your selected coordinates are outside Mumbai Metropolitan Region (MMR) coverage.'
        });
      }
    } else if (typeof location === 'string' && location.trim() && location.trim().toLowerCase() !== 'all') {
      const matched = findMmrLocation(location);
      if (!matched) {
        return res.json({
          items: [],
          total: 0,
          outOfCoverage: true,
          message: `"${location.trim()}" is outside our Mumbai Metropolitan Region (MMR) coverage.`
        });
      }
      userLat = matched.lat;
      userLng = matched.lng;
      resolvedLocationName = matched.label;
    }

    const hasCoordinatesFilter = Number.isFinite(userLat) && Number.isFinite(userLng);
    const parsedRadius = radiusKm !== undefined && radiusKm !== '' ? parseFloat(radiusKm) : 5;
    const maxRadius = Number.isFinite(parsedRadius) && parsedRadius > 0 ? parsedRadius : 5;

    if (hasCoordinatesFilter) {
      items = items.map((item) => {
        const itemLat = item.location?.lat;
        const itemLng = item.location?.lng;
        if (Number.isFinite(itemLat) && Number.isFinite(itemLng)) {
          return {
            ...item,
            approximateDistanceKm: getHaversineDistanceKm(userLat, userLng, itemLat, itemLng)
          };
        }
        return {
          ...item,
          approximateDistanceKm: undefined
        };
      });

      // Only include listings that actually have stored coordinates within radiusKm
      items = items.filter(
        (item) =>
          item.approximateDistanceKm !== undefined &&
          item.approximateDistanceKm !== null &&
          item.approximateDistanceKm <= maxRadius
      );
    } else {
      // Without user coordinates, do not invent fallback distances
      items = items.map((item) => {
        const { approximateDistanceKm, ...rest } = item;
        return rest;
      });
    }

    // Sort
    if (sort === 'price_low') {
      items.sort((a, b) => (a.rentalPricePerDay || 0) - (b.rentalPricePerDay || 0));
    } else if (sort === 'popular') {
      items.sort((a, b) => (b.viewCount || 0) - (a.viewCount || 0));
    } else if (sort === 'distance' || (hasCoordinatesFilter && !sort)) {
      items.sort((a, b) => (a.approximateDistanceKm ?? Infinity) - (b.approximateDistanceKm ?? Infinity));
    } else if (sort === 'newest') {
      items.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    } else if (hasCoordinatesFilter) {
      items.sort((a, b) => (a.approximateDistanceKm ?? Infinity) - (b.approximateDistanceKm ?? Infinity));
    } else {
      items.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    }

    const sanitized = items.map((item) => sanitizePublicItem(item, req.user));

    res.json({
      items: sanitized,
      total: sanitized.length,
      outOfCoverage: false,
      ...(hasCoordinatesFilter ? { radiusKm: maxRadius, center: { lat: userLat, lng: userLng, label: resolvedLocationName } } : {})
    });
  } catch (err) {
    return sendServerError(res, 'items:list', err, 'Failed to retrieve items.');
  }
});

// Get single item detail
router.get('/:id', optionalAuthMiddleware, async (req, res) => {
  try {
    const item = await models.Item.findById(req.params.id);
    if (!item) {
      return res.status(404).json({ error: 'Item not found.' });
    }

    // Increment view count
    await models.Item.findByIdAndUpdate(item._id, {
      viewCount: (item.viewCount || 0) + 1
    });

    const isOwner = req.user && String(req.user._id) === String(item.owner);
    let isApprovedBorrower = false;

    if (req.user) {
      const activeReq = await models.BorrowRequest.findOne({
        item: item._id,
        borrower: req.user._id,
        status: { $in: ['approved', 'Confirmed', 'Picked Up', 'Delivered', 'Out for Delivery', 'Delivery Partner Assigned'] }
      });
      if (activeReq) isApprovedBorrower = true;
    }

    const responseItem = { ...item };

    // Calculate real distance if user coordinates were provided
    const userLat = req.query.lat ? parseFloat(req.query.lat) : null;
    const userLng = req.query.lng ? parseFloat(req.query.lng) : null;
    if (
      Number.isFinite(userLat) &&
      Number.isFinite(userLng) &&
      Number.isFinite(item.location?.lat) &&
      Number.isFinite(item.location?.lng)
    ) {
      responseItem.approximateDistanceKm = getHaversineDistanceKm(
        userLat,
        userLng,
        item.location.lat,
        item.location.lng
      );
    } else {
      delete responseItem.approximateDistanceKm;
    }

    // Privacy protection: hide exact private pickup address & coordinates unless owner or approved borrower
    if (!isOwner && !isApprovedBorrower) {
      responseItem.pickupInstructions =
        'Exact pickup address and handover details are shared only after your rental request is approved.';
      if (responseItem.location) {
        responseItem.location = {
          ...(responseItem.location.neighbourhood || responseItem.ownerNeighbourhood
            ? { neighbourhood: responseItem.location.neighbourhood || responseItem.ownerNeighbourhood }
            : {}),
          ...(responseItem.location.city ? { city: responseItem.location.city } : {})
        };
      }
    }

    const ownerReviews = await models.Review.find({ recipient: item.owner });

    const activeBookings = await models.BorrowRequest.find({
      item: item._id,
      status: {
        $in: ['approved', 'active', 'Confirmed', 'Delivery Partner Assigned', 'Picked Up', 'Out for Delivery', 'Delivered']
      }
    });

    const bookedRanges = activeBookings.map((b) => ({
      startDate: b.startDate,
      endDate: b.endDate,
      status: b.status
    }));

    res.json({
      item: responseItem,
      bookedRanges,
      ownerReviews: ownerReviews.slice(0, 5)
    });
  } catch (err) {
    return sendServerError(res, 'items:get', err, 'Failed to load item.');
  }
});

// Create item listing (Any authenticated standard user + MMR coverage validation)
router.post('/', authMiddleware, async (req, res) => {
  try {
    if (!isStandardUserRole(req.user.role)) {
      return res.status(403).json({
        error: 'Access denied. Only standard member accounts can list items.'
      });
    }

    const {
      title,
      description,
      category,
      condition,
      images,
      rentalPricePerDay,
      rentalPricePerHour,
      depositAmount,
      deliveryFee,
      serviceRadiusKm,
      minDurationHours,
      maxDurationDays,
      pickupInstructions,
      returnInstructions,
      lendingTerms,
      availableWindow,
      locationName,
      pickupLat,
      pickupLng,
      estimatedValue,
      riskLevel,
      lateFeePerDay,
      lateFeeGraceHours
    } = req.body;

    if (!title || !description || !category) {
      return res.status(400).json({ error: 'Title, description, and category are required.' });
    }

    const validatedCategory = normalizeItemCategory(category);
    if (!validatedCategory) {
      return res.status(400).json({
        error: `Invalid category. Allowed categories: ${ALLOWED_ITEM_CATEGORIES.join(', ')}.`
      });
    }

    const pricePerDay = parseFloat(rentalPricePerDay);
    if (!Number.isFinite(pricePerDay) || pricePerDay < 0) {
      return res.status(400).json({ error: 'Please enter a valid rental price per day.' });
    }

    let deposit = 0;
    if (depositAmount !== undefined && depositAmount !== null && depositAmount !== '') {
      deposit = parseFloat(depositAmount);
      if (!Number.isFinite(deposit) || deposit < 0) {
        return res.status(400).json({ error: 'Please enter a valid refundable deposit amount.' });
      }
    }

    let fee;
    if (deliveryFee !== undefined && deliveryFee !== null && deliveryFee !== '') {
      fee = parseFloat(deliveryFee);
      if (!Number.isFinite(fee) || fee < 0) {
        return res.status(400).json({ error: 'Please enter a valid delivery fee.' });
      }
    }

    let parsedEstimatedValue;
    if (estimatedValue !== undefined && estimatedValue !== null && estimatedValue !== '') {
      parsedEstimatedValue = parseFloat(estimatedValue);
      if (!Number.isFinite(parsedEstimatedValue) || parsedEstimatedValue < 0) {
        return res.status(400).json({ error: 'Please enter a valid estimated item value.' });
      }
    }

    let parsedLateFeePerDay;
    if (lateFeePerDay !== undefined && lateFeePerDay !== null && lateFeePerDay !== '') {
      parsedLateFeePerDay = parseFloat(lateFeePerDay);
      if (!Number.isFinite(parsedLateFeePerDay) || parsedLateFeePerDay < 0) {
        return res.status(400).json({ error: 'Please enter a valid daily late fee.' });
      }
    }

    let parsedLateGraceHours;
    if (lateFeeGraceHours !== undefined && lateFeeGraceHours !== null && lateFeeGraceHours !== '') {
      parsedLateGraceHours = parseFloat(lateFeeGraceHours);
      if (!Number.isFinite(parsedLateGraceHours) || parsedLateGraceHours < 0) {
        return res.status(400).json({ error: 'Please enter a valid grace period in hours.' });
      }
    }

    const normalizedRiskLevel =
      typeof riskLevel === 'string' && ['low', 'medium', 'high'].includes(riskLevel.toLowerCase().trim())
        ? riskLevel.toLowerCase().trim()
        : undefined;

    const pickupValidation = validateAndBuildPickupLocation({
      locationName,
      pickupLat,
      pickupLng,
      fallbackNeighbourhood: req.user.neighbourhood
    });

    if (pickupValidation.error) {
      return res.status(400).json({ error: pickupValidation.error });
    }

    const validImages = Array.isArray(images)
      ? images.map((img) => (typeof img === 'string' ? img.trim() : '')).filter(Boolean)
      : [];

    const newItem = await models.Item.create({
      title: title.trim(),
      description: description.trim(),
      category: validatedCategory,
      condition: condition || 'Good',
      images: validImages,
      rentalPricePerDay: pricePerDay,
      ...(rentalPricePerHour !== undefined && rentalPricePerHour !== ''
        ? { rentalPricePerHour: parseFloat(rentalPricePerHour) }
        : {}),
      depositAmount: deposit,
      ...(fee !== undefined ? { deliveryFee: fee } : {}),
      ...(serviceRadiusKm !== undefined && serviceRadiusKm !== ''
        ? { serviceRadiusKm: parseFloat(serviceRadiusKm) }
        : {}),
      owner: req.user._id,
      ownerName: req.user.name,
      ownerAvatar: req.user.avatar,
      ownerTrustScore: req.user.trustScore,
      ownerNeighbourhood: pickupValidation.neighbourhood,
      location: {
        ...pickupValidation.location,
        ...(req.user.address ? { address: req.user.address } : {})
      },
      ...(availableWindow ? { availableWindow } : {}),
      ...(minDurationHours ? { minDurationHours: parseInt(minDurationHours, 10) } : {}),
      ...(maxDurationDays ? { maxDurationDays: parseInt(maxDurationDays, 10) } : {}),
      ...(pickupInstructions ? { pickupInstructions } : {}),
      ...(returnInstructions ? { returnInstructions } : {}),
      ...(lendingTerms ? { lendingTerms } : {}),
      ...(parsedEstimatedValue !== undefined ? { estimatedValue: parsedEstimatedValue } : {}),
      ...(normalizedRiskLevel ? { riskLevel: normalizedRiskLevel } : {}),
      ...(parsedLateFeePerDay !== undefined ? { lateFeePerDay: parsedLateFeePerDay } : {}),
      ...(parsedLateGraceHours !== undefined ? { lateFeeGraceHours: parsedLateGraceHours } : {}),
      depositRequired: deposit > 0,
      isPaused: false,
      viewCount: 0,
      loopCount: 0
    });

    await models.User.findByIdAndUpdate(req.user._id, {
      itemsSharedCount: (req.user.itemsSharedCount || 0) + 1
    });

    res.status(201).json({ item: newItem, message: 'Item listing created successfully!' });
  } catch (err) {
    return sendServerError(res, 'items:create', err, 'Failed to create item listing.');
  }
});

// Update item listing (Owner-only standard user check + MMR coverage validation)
router.put('/:id', authMiddleware, async (req, res) => {
  try {
    if (!isStandardUserRole(req.user.role)) {
      return res.status(403).json({ error: 'Access denied. Standard member account required.' });
    }

    const item = await models.Item.findById(req.params.id);
    if (!item) {
      return res.status(404).json({ error: 'Item not found.' });
    }

    if (String(item.owner) !== String(req.user._id)) {
      return res.status(403).json({ error: 'You are not authorized to edit this listing.' });
    }

    const {
      title,
      description,
      category,
      condition,
      images,
      rentalPricePerDay,
      rentalPricePerHour,
      depositAmount,
      deliveryFee,
      serviceRadiusKm,
      minDurationHours,
      maxDurationDays,
      pickupInstructions,
      returnInstructions,
      lendingTerms,
      locationName,
      pickupLat,
      pickupLng,
      estimatedValue,
      riskLevel,
      lateFeePerDay,
      lateFeeGraceHours
    } = req.body;

    let validatedCategoryUpdate = item.category;
    if (category !== undefined) {
      const normalizedCategory = normalizeItemCategory(category);
      if (!normalizedCategory) {
        return res.status(400).json({
          error: `Invalid category. Allowed categories: ${ALLOWED_ITEM_CATEGORIES.join(', ')}.`
        });
      }
      validatedCategoryUpdate = normalizedCategory;
    }

    let locationUpdates = {};
    if (locationName !== undefined || pickupLat !== undefined || pickupLng !== undefined) {
      const pickupValidation = validateAndBuildPickupLocation({
        locationName,
        pickupLat,
        pickupLng,
        fallbackNeighbourhood: item.ownerNeighbourhood
      });
      if (pickupValidation.error) {
        return res.status(400).json({ error: pickupValidation.error });
      }
      locationUpdates = {
        ownerNeighbourhood: pickupValidation.neighbourhood,
        location: {
          ...(item.location || {}),
          ...pickupValidation.location
        }
      };
    }

    const parseOptionalNonNeg = (val, label) => {
      if (val === undefined) return { skip: true };
      if (val === null || val === '') return { clear: true };
      const num = parseFloat(val);
      if (!Number.isFinite(num) || num < 0) {
        return { error: `Please enter a valid ${label}.` };
      }
      return { value: num };
    };

    let nextTitle = item.title;
    if (title !== undefined) {
      if (typeof title !== 'string' || !title.trim()) {
        return res.status(400).json({ error: 'Title cannot be empty.' });
      }
      nextTitle = title.trim();
    }

    let nextDescription = item.description;
    if (description !== undefined) {
      if (typeof description !== 'string' || !description.trim()) {
        return res.status(400).json({ error: 'Description cannot be empty.' });
      }
      nextDescription = description.trim();
    }

    const dayPriceCheck = parseOptionalNonNeg(rentalPricePerDay, 'rental price per day');
    if (dayPriceCheck.error || dayPriceCheck.clear) {
      return res.status(400).json({ error: dayPriceCheck.error || 'Please enter a valid rental price per day.' });
    }
    const hourPriceCheck = parseOptionalNonNeg(rentalPricePerHour, 'hourly rental rate');
    if (hourPriceCheck.error) return res.status(400).json({ error: hourPriceCheck.error });
    const depositCheck = parseOptionalNonNeg(depositAmount, 'refundable deposit amount');
    if (depositCheck.error) return res.status(400).json({ error: depositCheck.error });
    const deliveryFeeCheck = parseOptionalNonNeg(deliveryFee, 'delivery fee');
    if (deliveryFeeCheck.error) return res.status(400).json({ error: deliveryFeeCheck.error });
    const radiusCheck = parseOptionalNonNeg(serviceRadiusKm, 'service radius');
    if (radiusCheck.error || (radiusCheck.value !== undefined && (radiusCheck.value <= 0 || radiusCheck.value > 50))) {
      return res.status(400).json({ error: radiusCheck.error || 'Service radius must be between 1 and 50 km.' });
    }
    const estValueCheck = parseOptionalNonNeg(estimatedValue, 'estimated item value');
    if (estValueCheck.error) return res.status(400).json({ error: estValueCheck.error });
    const lateFeeCheck = parseOptionalNonNeg(lateFeePerDay, 'late return fee per day');
    if (lateFeeCheck.error) return res.status(400).json({ error: lateFeeCheck.error });
    const graceCheck = parseOptionalNonNeg(lateFeeGraceHours, 'late fee grace hours');
    if (graceCheck.error) return res.status(400).json({ error: graceCheck.error });
    const minHoursCheck = parseOptionalNonNeg(minDurationHours, 'minimum duration hours');
    if (minHoursCheck.error) return res.status(400).json({ error: minHoursCheck.error });
    const maxDaysCheck = parseOptionalNonNeg(maxDurationDays, 'maximum duration days');
    if (maxDaysCheck.error) return res.status(400).json({ error: maxDaysCheck.error });

    const nextDeposit = depositCheck.clear
      ? 0
      : depositCheck.value !== undefined
        ? depositCheck.value
        : item.depositAmount;

    const updated = await models.Item.findByIdAndUpdate(item._id, {
      title: nextTitle,
      description: nextDescription,
      category: validatedCategoryUpdate,
      condition: condition ?? item.condition,
      images: images ?? item.images,
      rentalPricePerDay: dayPriceCheck.value !== undefined ? dayPriceCheck.value : item.rentalPricePerDay,
      rentalPricePerHour: hourPriceCheck.clear ? undefined : hourPriceCheck.value !== undefined ? hourPriceCheck.value : item.rentalPricePerHour,
      depositAmount: nextDeposit,
      depositRequired: Number(nextDeposit) > 0,
      deliveryFee: deliveryFeeCheck.clear ? undefined : deliveryFeeCheck.value !== undefined ? deliveryFeeCheck.value : item.deliveryFee,
      serviceRadiusKm: radiusCheck.value !== undefined ? radiusCheck.value : item.serviceRadiusKm,
      minDurationHours: minHoursCheck.clear ? undefined : minHoursCheck.value !== undefined ? Math.round(minHoursCheck.value) : item.minDurationHours,
      maxDurationDays: maxDaysCheck.clear ? undefined : maxDaysCheck.value !== undefined ? Math.round(maxDaysCheck.value) : item.maxDurationDays,
      pickupInstructions: pickupInstructions ?? item.pickupInstructions,
      returnInstructions: returnInstructions ?? item.returnInstructions,
      lendingTerms: lendingTerms ?? item.lendingTerms,
      ...(estValueCheck.value !== undefined ? { estimatedValue: estValueCheck.value } : {}),
      ...(typeof riskLevel === 'string' && ['low', 'medium', 'high'].includes(riskLevel.toLowerCase().trim())
        ? { riskLevel: riskLevel.toLowerCase().trim() }
        : {}),
      ...(lateFeeCheck.value !== undefined ? { lateFeePerDay: lateFeeCheck.value } : {}),
      ...(graceCheck.value !== undefined ? { lateFeeGraceHours: graceCheck.value } : {}),
      ...locationUpdates
    });

    res.json({ item: updated, message: 'Item listing updated successfully.' });
  } catch (err) {
    return sendServerError(res, 'items:update', err, 'Failed to update item.');
  }
});

// Pause / unpause item
router.patch('/:id/pause', authMiddleware, async (req, res) => {
  try {
    if (!isStandardUserRole(req.user.role)) {
      return res.status(403).json({ error: 'Access denied. Standard member account required.' });
    }

    const item = await models.Item.findById(req.params.id);
    if (!item) {
      return res.status(404).json({ error: 'Item not found.' });
    }

    if (String(item.owner) !== String(req.user._id)) {
      return res.status(403).json({ error: 'You do not own this item.' });
    }

    const newPausedState = !item.isPaused;
    const updated = await models.Item.findByIdAndUpdate(item._id, {
      isPaused: newPausedState
    });

    res.json({
      item: updated,
      message: newPausedState ? 'Listing paused (hidden from search).' : 'Listing resumed (active).'
    });
  } catch (err) {
    return sendServerError(res, 'items:pause', err, 'Failed to update listing pause state.');
  }
});

// Delete item listing
router.delete('/:id', authMiddleware, async (req, res) => {
  try {
    if (!isStandardUserRole(req.user.role)) {
      return res.status(403).json({ error: 'Access denied. Standard member account required.' });
    }

    const item = await models.Item.findById(req.params.id);
    if (!item) {
      return res.status(404).json({ error: 'Item not found.' });
    }

    if (String(item.owner) !== String(req.user._id)) {
      return res.status(403).json({ error: 'Unauthorized to delete this item.' });
    }

    const activeOrderStatuses = [
      'Request Pending',
      'pending',
      'Provider Accepted',
      'Awaiting Demo Payment',
      'Confirmed',
      'Delivery Partner Assigned',
      'Picked Up',
      'Out for Delivery',
      'Delivered',
      'Return Requested',
      'Return Collected',
      'Returned',
      'Return Confirmed',
      'Deposit Refund Pending',
      'approved',
      'active'
    ];
    const relatedOrders = await models.BorrowRequest.find({ item: item._id });
    const blockingOrder = relatedOrders.find(
      (o) => activeOrderStatuses.includes(o.status) || Boolean(o.hasActiveDispute)
    );
    if (blockingOrder) {
      return res.status(409).json({
        error: 'Cannot delete listing while it has pending, active, or unsettled rental orders. Pause the listing instead.'
      });
    }

    await models.Item.findByIdAndDelete(item._id);
    await models.User.findByIdAndUpdate(req.user._id, {
      itemsSharedCount: Math.max(0, (req.user.itemsSharedCount || 1) - 1)
    });
    res.json({ message: 'Item listing deleted successfully.' });
  } catch (err) {
    return sendServerError(res, 'items:delete', err, 'Failed to delete item.');
  }
});

export default router;
