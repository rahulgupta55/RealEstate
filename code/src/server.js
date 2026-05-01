require("dotenv").config();

const path = require("path");
const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const multer = require("multer");
const { v4: uuidv4 } = require("uuid");

const { initDb, run, get, all } = require("./db");
const { authRequired, requireRole } = require("./middleware/auth");
const { verifyListingDocuments } = require("./services/aiVerifier");

const app = express();
const port = Number(process.env.PORT || 4000);
const isProduction = process.env.NODE_ENV === "production";
const allowedOrigins = String(process.env.CORS_ORIGINS || "")
  .split(",")
  .map((item) => item.trim())
  .filter(Boolean);
const bcryptRounds = Math.max(10, Number(process.env.BCRYPT_ROUNDS || 12));

const parseBoolean = (value) => value === true || value === "true" || value === 1 || value === "1";

const isValidEmail = (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || ""));
const normalizeMobileNumber = (value) => String(value || "").replace(/[^0-9]/g, "");
const isValidMobileNumber = (value) => /^\d{10,15}$/.test(normalizeMobileNumber(value));

const toSafeText = (value, maxLength = 255) => String(value || "").trim().slice(0, maxLength);
const maskDestination = (value) => {
  const safe = String(value || "").trim();
  if (!safe) {
    return "";
  }

  if (safe.includes("@")) {
    const [local, domain] = safe.split("@");
    if (!domain) {
      return "***";
    }
    return `${local.slice(0, 2)}***@${domain}`;
  }

  return `******${safe.slice(-4)}`;
};

const sanitizeOriginalName = (fileName) =>
  path
    .basename(String(fileName || "file"))
    .replace(/[^a-zA-Z0-9._-]/g, "-")
    .replace(/-+/g, "-");

const imageMimeTypes = new Set(["image/jpeg", "image/jpg", "image/png", "image/webp"]);
const documentMimeTypes = new Set([
  "application/pdf",
  "image/jpeg",
  "image/jpg",
  "image/png",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
]);

const sendServerError = (res, error) => {
  // eslint-disable-next-line no-console
  console.error(error);
  return res.status(500).json({ error: "Internal server error" });
};

if (!process.env.JWT_SECRET) {
  throw new Error("JWT_SECRET is required. Copy .env.example to .env and set a strong secret.");
}

if (String(process.env.JWT_SECRET).length < 32) {
  throw new Error("JWT_SECRET must be at least 32 characters long.");
}

app.disable("x-powered-by");

app.use(
  helmet({
    crossOriginResourcePolicy: { policy: "cross-origin" },
    referrerPolicy: { policy: "no-referrer" },
    contentSecurityPolicy: isProduction
      ? {
          directives: {
            defaultSrc: ["'self'"],
            scriptSrc: ["'self'"],
            styleSrc: ["'self'", "https://fonts.googleapis.com", "'unsafe-inline'"],
            fontSrc: ["'self'", "https://fonts.gstatic.com", "data:"],
            imgSrc: ["'self'", "data:", "blob:", "https://maps.gstatic.com", "https://maps.googleapis.com"],
            connectSrc: ["'self'", "https://maps.googleapis.com", "https://maps.gstatic.com"],
            objectSrc: ["'none'"],
            frameAncestors: ["'none'"],
            baseUri: ["'self'"],
            formAction: ["'self'"],
          },
        }
      : false,
  })
);

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin) {
        callback(null, true);
        return;
      }

      if (!allowedOrigins.length || allowedOrigins.includes(origin)) {
        callback(null, true);
        return;
      }

      callback(new Error("CORS blocked for this origin"));
    },
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
    credentials: false,
    maxAge: 600,
  })
);

const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many authentication attempts. Try again later." },
});

const apiRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 600,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many requests. Slow down and try again." },
});

app.use("/api/auth", authRateLimiter);
app.use("/api", apiRateLimiter);

app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true, limit: "1mb" }));
app.use(
  "/uploads",
  express.static(path.join(__dirname, "..", "uploads"), {
    dotfiles: "deny",
    index: false,
    fallthrough: false,
    maxAge: "1d",
  })
);
app.use(express.static(path.join(__dirname, "..", "public")));

app.get("/api/config", (_req, res) => {
  return res.json({
    googleMapsApiKey: process.env.GOOGLE_MAPS_API_KEY || "",
  });
});

const storage = multer.diskStorage({
  destination: (_req, file, cb) => {
    if (file.fieldname === "images") {
      return cb(null, path.join(__dirname, "..", "uploads", "images"));
    }
    return cb(null, path.join(__dirname, "..", "uploads", "docs"));
  },
  filename: (_req, file, cb) => cb(null, `${Date.now()}-${uuidv4()}-${sanitizeOriginalName(file.originalname)}`),
});

const upload = multer({
  storage,
  limits: {
    files: 24,
    fileSize: 8 * 1024 * 1024,
  },
  fileFilter: (_req, file, cb) => {
    if (file.fieldname === "images") {
      cb(null, imageMimeTypes.has(String(file.mimetype || "").toLowerCase()));
      return;
    }

    if (file.fieldname === "documents" || file.fieldname === "locationProof") {
      cb(null, documentMimeTypes.has(String(file.mimetype || "").toLowerCase()));
      return;
    }

    cb(null, false);
  },
});
const PROPERTY_TYPES = ["agriculture", "commercial", "residential", "other"];
const AREA_UNIT_TO_SQFT = {
  sqft: 1,
  acre: 43560,
};
const REFERRAL_CODE_PREFIX = "REF-";

const calculateDistanceKm = (lat1, lon1, lat2, lon2) => {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const earthRadiusKm = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return earthRadiusKm * c;
};

const hasFiniteCoordinate = (value) => Number.isFinite(Number(value));
const roundTo = (value, decimals) => {
  const num = Number(value);
  if (!Number.isFinite(num)) {
    return 0;
  }
  const power = 10 ** decimals;
  return Math.round(num * power) / power;
};

const getApproximateCoordinateForListing = async (listing) => {
  const listingLat = Number(listing.latitude);
  const listingLon = Number(listing.longitude);
  if (Number.isFinite(listingLat) && Number.isFinite(listingLon) && Math.abs(listingLat) > 0.0001 && Math.abs(listingLon) > 0.0001) {
    return { latitude: listingLat, longitude: listingLon };
  }

  const byPincode = toSafeText(listing.pincode, 20);
  if (byPincode) {
    const fromPincode = await get(
      `SELECT latitude, longitude
       FROM location_directory
       WHERE pincode = ? AND latitude IS NOT NULL AND longitude IS NOT NULL
       ORDER BY id DESC
       LIMIT 1`,
      [byPincode]
    );

    if (hasFiniteCoordinate(fromPincode?.latitude) && hasFiniteCoordinate(fromPincode?.longitude)) {
      return {
        latitude: Number(fromPincode.latitude),
        longitude: Number(fromPincode.longitude),
      };
    }
  }

  const safeCity = toSafeText(listing.city, 120);
  const safeState = toSafeText(listing.state, 120);
  if (safeCity || safeState) {
    const fromCityState = await get(
      `SELECT latitude, longitude
       FROM location_directory
       WHERE (? = '' OR LOWER(city) = LOWER(?))
         AND (? = '' OR LOWER(state) = LOWER(?))
         AND latitude IS NOT NULL AND longitude IS NOT NULL
       ORDER BY id DESC
       LIMIT 1`,
      [safeCity, safeCity, safeState, safeState]
    );

    if (hasFiniteCoordinate(fromCityState?.latitude) && hasFiniteCoordinate(fromCityState?.longitude)) {
      return {
        latitude: Number(fromCityState.latitude),
        longitude: Number(fromCityState.longitude),
      };
    }
  }

  return { latitude: 20.5937, longitude: 78.9629 };
};

const buildBuyerLocationRange = async (listing) => {
  const coordinate = await getApproximateCoordinateForListing(listing);
  const maskedCenterLat = roundTo(coordinate.latitude, 2);
  const maskedCenterLon = roundTo(coordinate.longitude, 2);
  const radiusKm = 4;
  const zoom = 12;

  return {
    displayText: [listing.city, listing.district, listing.state].filter(Boolean).join(", ") || listing.state || "Approximate area",
    radiusKm,
    centerLatitude: maskedCenterLat,
    centerLongitude: maskedCenterLon,
    mapPopupUrl: `https://www.openstreetmap.org/?mlat=${maskedCenterLat}&mlon=${maskedCenterLon}#map=${zoom}/${maskedCenterLat}/${maskedCenterLon}`,
    note: "Exact property location is hidden until admin-assisted coordination.",
  };
};

const buildBuyerListingResponse = async (listing) => {
  const locationRange = await buildBuyerLocationRange(listing);
  return {
    id: listing.id,
    title: listing.title,
    ownerName: listing.owner_name,
    propertyType: listing.property_type,
    propertyTypeOther: listing.property_type_other,
    commercialPropertyType: listing.commercial_property_type,
    description: listing.description,
    city: listing.city,
    district: listing.district,
    state: listing.state,
    pincode: listing.pincode,
    areaOfProperty: listing.area_of_property,
    sizeUnit: listing.size_unit,
    price: listing.price,
    askingPriceValue: listing.asking_price_value,
    askingPriceUnit: listing.asking_price_unit,
    sizeSqFt: listing.size_sqft,
    verificationStatus: listing.verification_status,
    verificationScore: listing.verification_score,
    createdAt: listing.created_at,
    coverImage: listing.cover_image,
    sellerName: listing.seller_name,
    reviewedBy: listing.reviewed_by,
    reviewedAt: listing.reviewed_at,
    reviewNotes: listing.review_notes,
    locationRange,
    analytics: buildAnalytics(listing),
  };
};

const buildAnalytics = (listing) => {
  const size = Number(listing.size_sqft || 0);
  const price = Number(listing.price || 0);
  const annualRate = Number(listing.expected_annual_appreciation || 6) / 100;
  const pricePerUnitArea = size > 0 ? price / size : 0;
  const futureValue5y = price * (1 + annualRate) ** 5;
  const estimatedProfit5y = futureValue5y - price;
  const roi5yPercent = price > 0 ? (estimatedProfit5y / price) * 100 : 0;

  return {
    sizeSqFt: size,
    pricePerUnitArea,
    annualAppreciationPercent: Number((annualRate * 100).toFixed(2)),
    projectedValue5Years: Number(futureValue5y.toFixed(2)),
    projectedProfit5Years: Number(estimatedProfit5y.toFixed(2)),
    projectedRoiPercent5Years: Number(roi5yPercent.toFixed(2)),
  };
};

const toNumberOrNull = (value) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};

const asTrue = (value) => value === true || value === "true" || value === 1 || value === "1";
const normalizeReferralCode = (value) => String(value || "").trim().toUpperCase();
const createReferralCandidate = () => `${REFERRAL_CODE_PREFIX}${uuidv4().replace(/-/g, "").slice(0, 10).toUpperCase()}`;

const generateUniqueReferralCode = async () => {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const candidate = createReferralCandidate();
    const exists = await get("SELECT id FROM users WHERE referral_code = ?", [candidate]);
    if (!exists) {
      return candidate;
    }
  }

  return `${REFERRAL_CODE_PREFIX}${Date.now().toString(36).toUpperCase()}${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
};

const createOtpCode = () => String(Math.floor(100000 + Math.random() * 900000));

const resolveUserByIdentifier = async (identifierRaw) => {
  const identifier = String(identifierRaw || "").trim();
  if (!identifier) {
    return null;
  }

  if (isValidEmail(identifier)) {
    return get("SELECT * FROM users WHERE LOWER(email) = ?", [identifier.toLowerCase()]);
  }

  const normalizedMobile = normalizeMobileNumber(identifier);
  if (isValidMobileNumber(normalizedMobile)) {
    return get("SELECT * FROM users WHERE mobile_number = ?", [normalizedMobile]);
  }

  return null;
};

const issueOtp = async ({ userId, purpose, channel, destination }) => {
  const otp = createOtpCode();
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
  await run(
    `INSERT INTO otp_codes (user_id, purpose, channel, destination, otp_code, expires_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [userId, purpose, channel, destination, otp, expiresAt]
  );

  return {
    otp,
    expiresAt,
  };
};

const verifyOtp = async ({ userId, purpose, otp }) => {
  const row = await get(
    `SELECT id, otp_code, expires_at, consumed_at
     FROM otp_codes
     WHERE user_id = ? AND purpose = ?
     ORDER BY id DESC
     LIMIT 1`,
    [userId, purpose]
  );

  if (!row || row.consumed_at) {
    return false;
  }

  if (String(row.otp_code) !== String(otp || "").trim()) {
    return false;
  }

  if (Date.parse(row.expires_at) <= Date.now()) {
    return false;
  }

  await run("UPDATE otp_codes SET consumed_at = CURRENT_TIMESTAMP WHERE id = ?", [row.id]);
  return true;
};

const listingMatchesQuery = (listing, rawQuery) => {
  const query = rawQuery || {};
  const minPrice = toNumberOrNull(query.minPrice);
  const maxPrice = toNumberOrNull(query.maxPrice);
  const minSize = toNumberOrNull(query.minSize);
  const maxSize = toNumberOrNull(query.maxSize);
  const minRoi = toNumberOrNull(query.minRoi);
  const centerLat = toNumberOrNull(query.latitude);
  const centerLon = toNumberOrNull(query.longitude);
  const radius = toNumberOrNull(query.radiusKm);

  const price = Number(listing.price || 0);
  const size = Number(listing.size_sqft || listing.sizeSqFt || 0);
  const locationText = String(listing.location_text || listing.locationText || "").toLowerCase();
  const cityText = String(listing.city || listing.location_city || "").toLowerCase();
  const districtText = String(listing.district || "").toLowerCase();
  const stateText = String(listing.state || "").toLowerCase();
  const addressText = String(listing.address_line || listing.addressLine || "").toLowerCase();
  const pincodeText = String(listing.pincode || "").toLowerCase();
  const titleText = String(listing.title || "").toLowerCase();
  const descriptionText = String(listing.description || "").toLowerCase();
  const propertyTypeOtherText = String(listing.property_type_other || listing.propertyTypeOther || "").toLowerCase();
  const commercialPropertyTypeText = String(listing.commercial_property_type || listing.commercialPropertyType || "").toLowerCase();
  const verificationStatus = String(listing.verification_status || listing.verificationStatus || "").toLowerCase();
  const propertyType = String(listing.property_type || listing.propertyType || "residential").toLowerCase();

  const searchableText = [
    titleText,
    locationText,
    cityText,
    districtText,
    stateText,
    pincodeText,
    addressText,
    descriptionText,
    propertyType,
    propertyTypeOtherText,
    commercialPropertyTypeText,
  ]
    .filter(Boolean)
    .join(" ");

  if (minPrice !== null && price < minPrice) {
    return false;
  }
  if (maxPrice !== null && price > maxPrice) {
    return false;
  }
  if (minSize !== null && size < minSize) {
    return false;
  }
  if (maxSize !== null && size > maxSize) {
    return false;
  }
  if (query.location && !searchableText.includes(String(query.location).toLowerCase())) {
    return false;
  }
  if (query.propertyType && PROPERTY_TYPES.includes(String(query.propertyType).toLowerCase())) {
    if (propertyType !== String(query.propertyType).toLowerCase()) {
      return false;
    }
  }
  if (asTrue(query.onlyVerified) && verificationStatus !== "verified") {
    return false;
  }

  if (centerLat !== null && centerLon !== null && radius !== null) {
    const distance = calculateDistanceKm(
      centerLat,
      centerLon,
      Number(listing.latitude),
      Number(listing.longitude)
    );
    if (distance > radius) {
      return false;
    }
  }

  if (minRoi !== null) {
    const analytics = buildAnalytics(listing);
    if (Number(analytics.projectedRoiPercent5Years) < minRoi) {
      return false;
    }
  }

  return true;
};

const signToken = (user) =>
  jwt.sign({ id: user.id, email: user.email, role: user.role }, process.env.JWT_SECRET, {
    expiresIn: "12h",
    issuer: "real-estate-platform",
    audience: "real-estate-clients",
  });

const ensureAdminAccount = async () => {
  const adminEmail = (process.env.ADMIN_EMAIL || "admin@platform.local").toLowerCase();
  const adminPassword = process.env.ADMIN_PASSWORD || "Admin@12345";
  const adminName = process.env.ADMIN_NAME || "Platform Admin";

  const existing = await get("SELECT id FROM users WHERE email = ?", [adminEmail]);
  if (existing) {
    return;
  }

  const passwordHash = await bcrypt.hash(adminPassword, bcryptRounds);
  const referralCode = await generateUniqueReferralCode();
  const created = await run(
    `INSERT INTO users (full_name, email, password_hash, role, referral_code, accepted_terms, accepted_privacy)
     VALUES (?, ?, ?, 'admin', ?, 1, 1)`,
    [adminName, adminEmail, passwordHash, referralCode]
  );

  await run(
    `INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, details)
     VALUES (?, 'seed_admin', 'user', ?, ?)`,
    [created.lastID, created.lastID, JSON.stringify({ email: adminEmail })]
  );
};

app.post("/api/auth/register", async (req, res) => {
  try {
    const { fullName, email, mobileNumber, password, role, acceptedTerms, acceptedPrivacy, referralCode } = req.body;

    if (!fullName || !email || !mobileNumber || !password || !role) {
      return res.status(400).json({ error: "Missing required fields" });
    }

    if (!["buyer", "seller"].includes(role)) {
      return res.status(400).json({ error: "Role must be buyer or seller" });
    }

    if (!acceptedTerms || !acceptedPrivacy) {
      return res.status(400).json({ error: "Terms and privacy consent are required" });
    }

    if (!isValidEmail(email)) {
      return res.status(400).json({ error: "Invalid email format" });
    }

    if (!isValidMobileNumber(mobileNumber)) {
      return res.status(400).json({ error: "Invalid mobile number format" });
    }

    const normalizedMobileNumber = normalizeMobileNumber(mobileNumber);

    const safeFullName = toSafeText(fullName, 120);
    if (safeFullName.length < 2) {
      return res.status(400).json({ error: "Full name must be at least 2 characters" });
    }

    const existing = await get("SELECT id FROM users WHERE email = ?", [email.toLowerCase()]);
    if (existing) {
      return res.status(409).json({ error: "Email already exists" });
    }

    const existingMobile = await get("SELECT id FROM users WHERE mobile_number = ?", [normalizedMobileNumber]);
    if (existingMobile) {
      return res.status(409).json({ error: "Mobile number already exists" });
    }

    let referredByUserId = null;
    const normalizedReferral = normalizeReferralCode(referralCode);
    if (normalizedReferral) {
      const referrer = await get("SELECT id FROM users WHERE referral_code = ?", [normalizedReferral]);
      if (!referrer) {
        return res.status(400).json({ error: "Invalid referral code" });
      }
      referredByUserId = referrer.id;
    }

    const passwordHash = await bcrypt.hash(password, bcryptRounds);
    const userReferralCode = await generateUniqueReferralCode();
    const result = await run(
      `INSERT INTO users (full_name, email, mobile_number, password_hash, role, referral_code, referred_by_user_id, accepted_terms, accepted_privacy)
       VALUES (?, ?, ?, ?, ?, ?, ?, 1, 1)`,
      [safeFullName, email.toLowerCase(), normalizedMobileNumber, passwordHash, role, userReferralCode, referredByUserId]
    );

    await run(
      `INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, details)
       VALUES (?, 'register', 'user', ?, ?)`,
      [result.lastID, result.lastID, JSON.stringify({ role, referredByUserId })]
    );

    const user = await get("SELECT id, full_name, email, mobile_number, role, referral_code FROM users WHERE id = ?", [result.lastID]);
    const token = signToken(user);

    return res.status(201).json({ token, user });
  } catch (error) {
    return sendServerError(res, error);
  }
});

app.post("/api/auth/login", async (req, res) => {
  try {
    const { identifier, password } = req.body;
    if (!identifier || !password) {
      return res.status(400).json({ error: "Email/mobile and password are required" });
    }

    const user = await resolveUserByIdentifier(identifier);
    if (!user) {
      return res.status(401).json({ error: "Invalid credentials" });
    }

    const ok = await bcrypt.compare(password, user.password_hash);
    if (!ok) {
      return res.status(401).json({ error: "Invalid credentials" });
    }

    const otpChannel = isValidEmail(identifier) ? "email" : "mobile";
    const destination = otpChannel === "email" ? user.email : user.mobile_number;
    const otpPayload = await issueOtp({
      userId: user.id,
      purpose: "login",
      channel: otpChannel,
      destination,
    });

    return res.json({
      message: "OTP sent for login",
      otpRequired: true,
      channel: otpChannel,
      destination: maskDestination(destination),
      ...(isProduction ? {} : { devOtp: otpPayload.otp }),
    });
  } catch (error) {
    return sendServerError(res, error);
  }
});

app.post("/api/auth/login/verify-otp", async (req, res) => {
  try {
    const { identifier, otp } = req.body;
    if (!identifier || !otp) {
      return res.status(400).json({ error: "Identifier and OTP are required" });
    }

    const user = await resolveUserByIdentifier(identifier);
    if (!user) {
      return res.status(401).json({ error: "Invalid OTP or identifier" });
    }

    const validOtp = await verifyOtp({ userId: user.id, purpose: "login", otp });
    if (!validOtp) {
      return res.status(401).json({ error: "Invalid or expired OTP" });
    }

    const token = signToken(user);
    return res.json({
      token,
      user: {
        id: user.id,
        full_name: user.full_name,
        email: user.email,
        mobile_number: user.mobile_number,
        role: user.role,
        referral_code: user.referral_code,
      },
    });
  } catch (error) {
    return sendServerError(res, error);
  }
});

app.post("/api/auth/forgot-password/request-otp", async (req, res) => {
  try {
    const { identifier } = req.body;
    if (!identifier) {
      return res.status(400).json({ error: "Email or mobile number is required" });
    }

    const user = await resolveUserByIdentifier(identifier);
    if (!user) {
      return res.json({ message: "If account exists, OTP has been sent." });
    }

    const otpChannel = isValidEmail(identifier) ? "email" : "mobile";
    const destination = otpChannel === "email" ? user.email : user.mobile_number;
    const otpPayload = await issueOtp({
      userId: user.id,
      purpose: "forgot_password",
      channel: otpChannel,
      destination,
    });

    return res.json({
      message: "If account exists, OTP has been sent.",
      channel: otpChannel,
      destination: maskDestination(destination),
      ...(isProduction ? {} : { devOtp: otpPayload.otp }),
    });
  } catch (error) {
    return sendServerError(res, error);
  }
});

app.post("/api/auth/forgot-password/reset", async (req, res) => {
  try {
    const { identifier, otp, newPassword } = req.body;
    if (!identifier || !otp || !newPassword) {
      return res.status(400).json({ error: "Identifier, OTP, and new password are required" });
    }

    const user = await resolveUserByIdentifier(identifier);
    if (!user) {
      return res.status(400).json({ error: "Invalid request" });
    }

    const validOtp = await verifyOtp({ userId: user.id, purpose: "forgot_password", otp });
    if (!validOtp) {
      return res.status(401).json({ error: "Invalid or expired OTP" });
    }

    const nextPasswordHash = await bcrypt.hash(String(newPassword), bcryptRounds);
    await run("UPDATE users SET password_hash = ? WHERE id = ?", [nextPasswordHash, user.id]);

    await run(
      `INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, details)
       VALUES (?, 'password_reset', 'user', ?, ?)` ,
      [user.id, user.id, JSON.stringify({ via: "otp" })]
    );

    return res.json({ message: "Password reset successful. Please login with OTP." });
  } catch (error) {
    return sendServerError(res, error);
  }
});

app.post(
  "/api/listings",
  authRequired,
  requireRole(["seller"]),
  upload.fields([
    { name: "images", maxCount: 12 },
    { name: "documents", maxCount: 12 },
    { name: "locationProof", maxCount: 1 },
  ]),
  async (req, res) => {
    try {
      const {
        ownerName,
        propertyType,
        customPropertyType,
        commercialPropertyType,
        description,
        locationText,
        locationLink,
        city,
        district,
        state,
        pincode,
        addressLine,
        areaOfProperty,
        areaUnit,
        price,
        priceUnit,
        registrationNumber,
        stampDutyPaid,
        expectedAnnualAppreciation,
      } = req.body;

      if (
        !ownerName ||
        !locationText ||
        !city ||
        !district ||
        !state ||
        !pincode ||
        !addressLine ||
        !areaOfProperty ||
        !areaUnit ||
        !price ||
        !priceUnit ||
        !registrationNumber
      ) {
        return res.status(400).json({ error: "Missing required listing fields" });
      }

      const imageFiles = req.files?.images || [];
      const docFiles = req.files?.documents || [];
      const locationProofFiles = req.files?.locationProof || [];
      const normalizedPropertyType = String(propertyType || "residential").toLowerCase();
      const normalizedAreaUnit = String(areaUnit || "sqft").toLowerCase();
      const normalizedPriceUnit = String(priceUnit || "total").toLowerCase();

      if (!PROPERTY_TYPES.includes(normalizedPropertyType)) {
        return res.status(400).json({ error: "propertyType must be one of: agriculture, commercial, residential, other" });
      }

      if (normalizedPropertyType === "other" && !toSafeText(customPropertyType, 80)) {
        return res.status(400).json({ error: "Custom property type is required when selecting other" });
      }

      if (normalizedPropertyType === "commercial" && !toSafeText(commercialPropertyType, 80)) {
        return res.status(400).json({ error: "Commercial property type is required when selecting commercial" });
      }

      if (!["sqft", "acre"].includes(normalizedAreaUnit)) {
        return res.status(400).json({ error: "areaUnit must be one of: sqft, acre" });
      }

      if (!["total", "sqft", "acre"].includes(normalizedPriceUnit)) {
        return res.status(400).json({ error: "priceUnit must be one of: total, sqft, acre" });
      }

      if (imageFiles.length === 0 || docFiles.length === 0) {
        return res.status(400).json({ error: "At least one image and one legal document are required" });
      }

      const areaValue = Number(areaOfProperty);
      const askingPriceValue = Number(price);
      if (!Number.isFinite(areaValue) || areaValue <= 0 || !Number.isFinite(askingPriceValue) || askingPriceValue <= 0) {
        return res.status(400).json({ error: "Area and price must be valid positive numbers" });
      }

      const normalizedSizeSqFt = normalizedAreaUnit === "acre" ? areaValue * AREA_UNIT_TO_SQFT.acre : areaValue;
      const totalPrice =
        normalizedPriceUnit === "total"
          ? askingPriceValue
          : normalizedPriceUnit === "acre"
            ? (normalizedSizeSqFt / AREA_UNIT_TO_SQFT.acre) * askingPriceValue
            : normalizedSizeSqFt * askingPriceValue;

      const safeLatitude = Number(req.body.latitude);
      const safeLongitude = Number(req.body.longitude);
      let normalizedLatitude = Number.isFinite(safeLatitude) ? safeLatitude : 0;
      let normalizedLongitude = Number.isFinite(safeLongitude) ? safeLongitude : 0;

      const safeOwnerName = toSafeText(ownerName, 120);
      const safeCustomPropertyType = normalizedPropertyType === "other" ? toSafeText(customPropertyType, 80) : "";
      const safeCommercialPropertyType = normalizedPropertyType === "commercial" ? toSafeText(commercialPropertyType, 80) : "";
      const safeLocationText = toSafeText(locationText, 200);
      const safeLocationLink = toSafeText(locationLink, 500);
      const safeAddressLine = toSafeText(addressLine, 240);
      const safeCity = toSafeText(city, 120);
      const safeDistrict = toSafeText(district, 120);
      const safeState = toSafeText(state, 120);
      const safePincode = toSafeText(pincode, 20);
      const safeRegistrationNumber = toSafeText(registrationNumber, 120);
      const safePropertyTaxId = toSafeText(req.body.propertyTaxId || "TAX-NA-000", 120);
      const safeTitle = toSafeText(`${safeOwnerName} - ${safeCommercialPropertyType || safeCustomPropertyType || normalizedPropertyType} - ${safeCity}`, 150);

      if (!/^\d{6}$/.test(safePincode)) {
        return res.status(400).json({ error: "Pincode must be a 6-digit number" });
      }

      if (Math.abs(normalizedLatitude) <= 0.0001 || Math.abs(normalizedLongitude) <= 0.0001) {
        const fromDirectory = await get(
          `SELECT latitude, longitude
           FROM location_directory
           WHERE pincode = ? AND latitude IS NOT NULL AND longitude IS NOT NULL
           ORDER BY id DESC
           LIMIT 1`,
          [safePincode]
        );

        if (hasFiniteCoordinate(fromDirectory?.latitude) && hasFiniteCoordinate(fromDirectory?.longitude)) {
          normalizedLatitude = Number(fromDirectory.latitude);
          normalizedLongitude = Number(fromDirectory.longitude);
        }
      }

      const insert = await run(
        `INSERT INTO listings (
          seller_id, title, owner_name, property_type, property_type_other, commercial_property_type, description, location_text, location_link, city, district, state, pincode,
          latitude, longitude, address_line, area_of_property, size_unit, size_sqft,
          asking_price_value, asking_price_unit, price, registration_number, property_tax_id, stamp_duty_paid,
          expected_annual_appreciation
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)` ,
        [
          req.user.id,
          safeTitle,
          safeOwnerName,
          normalizedPropertyType,
          safeCustomPropertyType || null,
          safeCommercialPropertyType || null,
          description || "",
          safeLocationText,
          safeLocationLink || null,
          safeCity,
          safeDistrict,
          safeState,
          safePincode,
          normalizedLatitude,
          normalizedLongitude,
          safeAddressLine,
          areaValue,
          normalizedAreaUnit,
          normalizedSizeSqFt,
          askingPriceValue,
          normalizedPriceUnit,
          totalPrice,
          safeRegistrationNumber,
          safePropertyTaxId,
          stampDutyPaid === "true" || stampDutyPaid === true ? 1 : 0,
          Number(expectedAnnualAppreciation || 6),
        ]
      );

      const listingId = insert.lastID;

      for (const file of imageFiles) {
        await run(
          `INSERT INTO listing_images (listing_id, file_name, file_path, mime_type)
           VALUES (?, ?, ?, ?)`,
          [listingId, file.filename, `/uploads/images/${file.filename}`, file.mimetype || "image/*"]
        );
      }

      for (const file of docFiles) {
        await run(
          `INSERT INTO listing_documents (listing_id, file_name, original_name, file_path, mime_type)
           VALUES (?, ?, ?, ?, ?)`,
          [listingId, file.filename, file.originalname, `/uploads/docs/${file.filename}`, file.mimetype || "application/octet-stream"]
        );
      }

      for (const file of locationProofFiles) {
        await run(
          `INSERT INTO listing_documents (listing_id, file_name, original_name, file_path, mime_type)
           VALUES (?, ?, ?, ?, ?)`,
          [listingId, file.filename, file.originalname, `/uploads/docs/${file.filename}`, file.mimetype || "application/octet-stream"]
        );
      }

      const listing = await get("SELECT * FROM listings WHERE id = ?", [listingId]);
      const documents = await all("SELECT * FROM listing_documents WHERE listing_id = ?", [listingId]);

      const verification = verifyListingDocuments({
        listing,
        documents: documents.map((doc) => ({
          original_name: doc.original_name,
          mime_type: doc.mime_type,
          file_path: doc.file_path,
        })),
      });

      await run(
        `UPDATE listings
         SET verification_status = ?, verification_score = ?, verification_report = ?, updated_at = CURRENT_TIMESTAMP
         WHERE id = ?`,
        [verification.verified ? "verified" : "needs_review", verification.score, JSON.stringify(verification), listingId]
      );

      await run(
        `INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, details)
         VALUES (?, 'create_listing', 'listing', ?, ?)`,
        [req.user.id, listingId, JSON.stringify({ verificationStatus: verification.verified ? "verified" : "needs_review" })]
      );

      return res.status(201).json({
        message: "Listing created and processed by AI verification",
        listingId,
        verification,
      });
    } catch (error) {
      return sendServerError(res, error);
    }
  }
);

app.get("/api/listings", authRequired, async (req, res) => {
  try {
    const {
      minPrice,
      maxPrice,
      minSize,
      maxSize,
      minRoi,
      propertyType,
      location,
      latitude,
      longitude,
      radiusKm,
      onlyVerified,
      sortBy,
      sortOrder,
      page,
      limit,
    } = req.query;

    const where = ["1=1"];
    const params = [];

    if (minPrice) {
      where.push("price >= ?");
      params.push(Number(minPrice));
    }

    if (maxPrice) {
      where.push("price <= ?");
      params.push(Number(maxPrice));
    }

    if (minSize) {
      where.push("size_sqft >= ?");
      params.push(Number(minSize));
    }

    if (maxSize) {
      where.push("size_sqft <= ?");
      params.push(Number(maxSize));
    }

    if (location) {
      const locationTerm = String(location).toLowerCase();
      where.push(
        "(LOWER(COALESCE(l.title, '')) LIKE ? OR LOWER(COALESCE(l.location_text, '')) LIKE ? OR LOWER(COALESCE(l.city, '')) LIKE ? OR LOWER(COALESCE(l.district, '')) LIKE ? OR LOWER(COALESCE(l.state, '')) LIKE ? OR LOWER(COALESCE(l.pincode, '')) LIKE ? OR LOWER(COALESCE(l.address_line, '')) LIKE ? OR LOWER(COALESCE(l.description, '')) LIKE ? OR LOWER(COALESCE(l.property_type_other, '')) LIKE ? OR LOWER(COALESCE(l.commercial_property_type, '')) LIKE ?)"
      );
      params.push(
        `%${locationTerm}%`,
        `%${locationTerm}%`,
        `%${locationTerm}%`,
        `%${locationTerm}%`,
        `%${locationTerm}%`,
        `%${locationTerm}%`,
        `%${locationTerm}%`,
        `%${locationTerm}%`,
        `%${locationTerm}%`,
        `%${locationTerm}%`
      );
    }

    if (propertyType && PROPERTY_TYPES.includes(String(propertyType).toLowerCase())) {
      where.push("LOWER(property_type) = ?");
      params.push(String(propertyType).toLowerCase());
    }

    if (onlyVerified === "true") {
      where.push("verification_status = 'verified'");
    }

    const allowedSortColumns = {
      createdAt: "l.created_at",
      price: "l.price",
      size: "l.size_sqft",
      score: "l.verification_score",
    };
    const resolvedSortBy = allowedSortColumns[sortBy] || "l.created_at";
    const resolvedSortOrder = String(sortOrder || "desc").toLowerCase() === "asc" ? "ASC" : "DESC";

    const pageNumber = Math.max(1, Number(page || 1));
    const limitNumber = Math.min(50, Math.max(1, Number(limit || 20)));
    const offset = (pageNumber - 1) * limitNumber;

    const listings = await all(
      `SELECT
        l.*, u.full_name AS seller_name,
        (SELECT file_path FROM listing_images WHERE listing_id = l.id ORDER BY id ASC LIMIT 1) AS cover_image
       FROM listings l
       JOIN users u ON u.id = l.seller_id
       WHERE ${where.join(" AND ")}
       ORDER BY ${resolvedSortBy} ${resolvedSortOrder}
       LIMIT ? OFFSET ?`,
      [...params, limitNumber, offset]
    );

    const totalRow = await get(
      `SELECT COUNT(*) AS total
       FROM listings l
       JOIN users u ON u.id = l.seller_id
       WHERE ${where.join(" AND ")}`,
      params
    );

    let filtered = listings;
    if (latitude && longitude && radiusKm) {
      const centerLat = Number(latitude);
      const centerLon = Number(longitude);
      const radius = Number(radiusKm);
      filtered = listings.filter((item) => {
        const distance = calculateDistanceKm(centerLat, centerLon, Number(item.latitude), Number(item.longitude));
        return distance <= radius;
      });
    }

    const buyerSafeListings = await Promise.all(filtered.map((listing) => buildBuyerListingResponse(listing)));

    const withRoiFilter = minRoi
      ? buyerSafeListings.filter((item) => Number(item.analytics.projectedRoiPercent5Years) >= Number(minRoi))
      : buyerSafeListings;

    return res.json({
      listings: withRoiFilter,
      pagination: {
        page: pageNumber,
        limit: limitNumber,
        total: Number(totalRow?.total || 0),
      },
    });
  } catch (error) {
    return sendServerError(res, error);
  }
});

app.get("/api/referral/me", authRequired, async (req, res) => {
  try {
    const me = await get(
      `SELECT id, referral_code, referred_by_user_id
       FROM users
       WHERE id = ?`,
      [req.user.id]
    );

    if (!me) {
      return res.status(404).json({ error: "User not found" });
    }

    const referralCountRow = await get(
      `SELECT COUNT(*) AS referral_count
       FROM users
       WHERE referred_by_user_id = ?`,
      [req.user.id]
    );

    return res.json({
      referralCode: me.referral_code,
      referredByUserId: me.referred_by_user_id,
      referralCount: Number(referralCountRow?.referral_count || 0),
    });
  } catch (error) {
    return sendServerError(res, error);
  }
});

app.post("/api/referral/apply", authRequired, async (req, res) => {
  try {
    const normalized = normalizeReferralCode(req.body.referralCode);
    if (!normalized) {
      return res.status(400).json({ error: "Referral code is required" });
    }

    const me = await get("SELECT id, referral_code, referred_by_user_id FROM users WHERE id = ?", [req.user.id]);
    if (!me) {
      return res.status(404).json({ error: "User not found" });
    }
    if (me.referred_by_user_id) {
      return res.status(400).json({ error: "Referral code already applied" });
    }
    if (normalizeReferralCode(me.referral_code) === normalized) {
      return res.status(400).json({ error: "Cannot apply your own referral code" });
    }

    const referrer = await get("SELECT id FROM users WHERE referral_code = ?", [normalized]);
    if (!referrer) {
      return res.status(400).json({ error: "Invalid referral code" });
    }

    await run("UPDATE users SET referred_by_user_id = ? WHERE id = ?", [referrer.id, req.user.id]);
    await run(
      `INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, details)
       VALUES (?, 'apply_referral', 'user', ?, ?)`,
      [req.user.id, req.user.id, JSON.stringify({ referrerId: referrer.id })]
    );

    return res.json({ message: "Referral code applied successfully", referrerId: referrer.id });
  } catch (error) {
    return sendServerError(res, error);
  }
});

app.get("/api/listings/mine", authRequired, requireRole(["seller"]), async (req, res) => {
  try {
    const listings = await all(
      `SELECT
        l.id, l.title, l.owner_name, l.property_type, l.property_type_other, l.commercial_property_type, l.location_link, l.price, l.asking_price_value, l.asking_price_unit,
         l.area_of_property, l.size_sqft, l.size_unit, l.city, l.district, l.state, l.verification_status, l.verification_score,
         l.created_at, l.reviewed_by, l.reviewed_at, l.review_notes,
         reviewer.full_name AS reviewer_name
       FROM listings l
       LEFT JOIN users reviewer ON reviewer.id = l.reviewed_by
       WHERE seller_id = ?
       ORDER BY l.created_at DESC`,
      [req.user.id]
    );
    return res.json({ listings });
  } catch (error) {
    return sendServerError(res, error);
  }
});

app.get("/api/listings/:id/analytics", authRequired, async (req, res) => {
  try {
    const listing = await get("SELECT * FROM listings WHERE id = ?", [req.params.id]);
    if (!listing) {
      return res.status(404).json({ error: "Listing not found" });
    }

    const analytics = buildAnalytics(listing);
    return res.json({ listingId: listing.id, analytics });
  } catch (error) {
    return sendServerError(res, error);
  }
});

app.get("/api/listings/:id/similar", authRequired, async (req, res) => {
  try {
    const base = await get("SELECT * FROM listings WHERE id = ?", [req.params.id]);
    if (!base) {
      return res.status(404).json({ error: "Listing not found" });
    }

    const minPrice = Number(base.price) * 0.8;
    const maxPrice = Number(base.price) * 1.2;
    const minSize = Number(base.size_sqft) * 0.8;
    const maxSize = Number(base.size_sqft) * 1.2;

    const items = await all(
      `SELECT
        l.*, u.full_name AS seller_name,
        (SELECT file_path FROM listing_images WHERE listing_id = l.id ORDER BY id ASC LIMIT 1) AS cover_image
       FROM listings l
       JOIN users u ON u.id = l.seller_id
       WHERE l.id <> ?
         AND LOWER(l.property_type) = ?
         AND l.price BETWEEN ? AND ?
         AND l.size_sqft BETWEEN ? AND ?
         AND LOWER(l.location_text) LIKE ?
       ORDER BY l.verification_score DESC, l.created_at DESC
       LIMIT 8`,
      [base.id, String(base.property_type || "residential").toLowerCase(), minPrice, maxPrice, minSize, maxSize, `%${String(base.location_text || "").toLowerCase()}%`]
    );

    const listings = await Promise.all(items.map((listing) => buildBuyerListingResponse(listing)));

    return res.json({ listings });
  } catch (error) {
    return sendServerError(res, error);
  }
});

app.post("/api/listings/:id/inquiries", authRequired, requireRole(["buyer"]), async (req, res) => {
  try {
    const listingId = Number(req.params.id);
    const message = toSafeText(req.body.message, 600);

    if (!Number.isInteger(listingId) || listingId <= 0) {
      return res.status(400).json({ error: "Invalid listing id" });
    }

    const listing = await get("SELECT id, seller_id, title FROM listings WHERE id = ?", [listingId]);
    if (!listing) {
      return res.status(404).json({ error: "Listing not found" });
    }

    const buyer = await get(
      "SELECT id, full_name, email, mobile_number FROM users WHERE id = ?",
      [req.user.id]
    );

    if (!buyer) {
      return res.status(404).json({ error: "Buyer account not found" });
    }

    const created = await run(
      `INSERT INTO buyer_inquiries (
        listing_id, buyer_id, buyer_name, buyer_email, buyer_mobile, message, status
      ) VALUES (?, ?, ?, ?, ?, ?, 'new')`,
      [
        listing.id,
        buyer.id,
        buyer.full_name,
        buyer.email,
        buyer.mobile_number || "",
        message || "Buyer is interested in this property.",
      ]
    );

    await run(
      `INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, details)
       VALUES (?, 'create_inquiry', 'buyer_inquiry', ?, ?)`,
      [buyer.id, created.lastID, JSON.stringify({ listingId: listing.id, sellerId: listing.seller_id })]
    );

    return res.status(201).json({
      message: "Interest submitted. Admin will coordinate next steps.",
      inquiryId: created.lastID,
    });
  } catch (error) {
    return sendServerError(res, error);
  }
});

app.get("/api/saved-searches", authRequired, requireRole(["buyer"]), async (req, res) => {
  try {
    const rows = await all(
      `SELECT id, name, query_json, alerts_enabled, last_checked_at, created_at
       FROM saved_searches
       WHERE buyer_id = ?
       ORDER BY created_at DESC`,
      [req.user.id]
    );

    const searches = rows.map((item) => ({
      id: item.id,
      name: item.name,
      query: JSON.parse(item.query_json),
      alertsEnabled: !!item.alerts_enabled,
      lastCheckedAt: item.last_checked_at,
      createdAt: item.created_at,
    }));

    return res.json({ searches });
  } catch (error) {
    return sendServerError(res, error);
  }
});

app.post("/api/saved-searches", authRequired, requireRole(["buyer"]), async (req, res) => {
  try {
    const { name, query, alertsEnabled } = req.body;
    if (!name || !query || typeof query !== "object") {
      return res.status(400).json({ error: "Name and query object are required" });
    }

    const created = await run(
      `INSERT INTO saved_searches (buyer_id, name, query_json, alerts_enabled, last_checked_at)
       VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)`,
      [req.user.id, name, JSON.stringify(query), asTrue(alertsEnabled) || alertsEnabled === undefined ? 1 : 0]
    );

    await run(
      `INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, details)
       VALUES (?, 'save_search', 'saved_search', ?, ?)`,
      [req.user.id, created.lastID, JSON.stringify({ name })]
    );

    return res.status(201).json({ id: created.lastID, message: "Search saved" });
  } catch (error) {
    return sendServerError(res, error);
  }
});

app.patch("/api/saved-searches/:id/alerts", authRequired, requireRole(["buyer"]), async (req, res) => {
  try {
    const { enabled } = req.body;
    if (![true, false, "true", "false", 1, 0, "1", "0"].includes(enabled)) {
      return res.status(400).json({ error: "enabled must be true or false" });
    }

    const existing = await get(
      `SELECT id FROM saved_searches WHERE id = ? AND buyer_id = ?`,
      [req.params.id, req.user.id]
    );
    if (!existing) {
      return res.status(404).json({ error: "Saved search not found" });
    }

    const next = asTrue(enabled) ? 1 : 0;
    await run(
      `UPDATE saved_searches
       SET alerts_enabled = ?, last_checked_at = COALESCE(last_checked_at, CURRENT_TIMESTAMP)
       WHERE id = ? AND buyer_id = ?`,
      [next, req.params.id, req.user.id]
    );

    return res.json({ message: "Alert preference updated", alertsEnabled: !!next });
  } catch (error) {
    return sendServerError(res, error);
  }
});

app.get("/api/saved-searches/alerts", authRequired, requireRole(["buyer"]), async (req, res) => {
  try {
    const rows = await all(
      `SELECT id, name, query_json, last_checked_at
       FROM saved_searches
       WHERE buyer_id = ? AND alerts_enabled = 1
       ORDER BY created_at DESC`,
      [req.user.id]
    );

    const alerts = [];

    for (const row of rows) {
      const query = JSON.parse(row.query_json || "{}");
      const lastCheckedAt = row.last_checked_at || "1970-01-01 00:00:00";
      const candidates = await all(
        `SELECT
          l.*, u.full_name AS seller_name,
          (SELECT file_path FROM listing_images WHERE listing_id = l.id ORDER BY id ASC LIMIT 1) AS cover_image
         FROM listings l
         JOIN users u ON u.id = l.seller_id
         WHERE l.created_at > ?
         ORDER BY l.created_at DESC
         LIMIT 100`,
        [lastCheckedAt]
      );

      const matchedCandidates = candidates.filter((listing) => listingMatchesQuery(listing, query));
      const matches = await Promise.all(matchedCandidates.map((listing) => buildBuyerListingResponse(listing)));

      alerts.push({
        searchId: row.id,
        searchName: row.name,
        lastCheckedAt,
        newMatches: matches.length,
        matches,
      });
    }

    await run(
      `UPDATE saved_searches
       SET last_checked_at = CURRENT_TIMESTAMP
       WHERE buyer_id = ? AND alerts_enabled = 1`,
      [req.user.id]
    );

    const totalMatches = alerts.reduce((sum, item) => sum + Number(item.newMatches || 0), 0);
    return res.json({ totalMatches, alerts });
  } catch (error) {
    return sendServerError(res, error);
  }
});

app.delete("/api/saved-searches/:id", authRequired, requireRole(["buyer"]), async (req, res) => {
  try {
    const existing = await get(
      `SELECT id FROM saved_searches WHERE id = ? AND buyer_id = ?`,
      [req.params.id, req.user.id]
    );
    if (!existing) {
      return res.status(404).json({ error: "Saved search not found" });
    }

    await run(`DELETE FROM saved_searches WHERE id = ? AND buyer_id = ?`, [req.params.id, req.user.id]);
    return res.json({ message: "Saved search deleted" });
  } catch (error) {
    return sendServerError(res, error);
  }
});

app.get("/api/admin/listings/review", authRequired, requireRole(["admin"]), async (req, res) => {
  try {
    const status = req.query.status || "needs_review";
    const allowed = ["needs_review", "verified", "rejected", "pending"];
    if (!allowed.includes(status)) {
      return res.status(400).json({ error: "Invalid status filter" });
    }

    const listings = await all(
      `SELECT
        l.id, l.title, l.location_text, l.address_line, l.price, l.size_sqft,
        l.verification_status, l.verification_score, l.verification_report,
        l.review_notes, l.reviewed_at, u.full_name AS seller_name,
        (SELECT COUNT(*) FROM listing_documents WHERE listing_id = l.id) AS document_count
       FROM listings l
       JOIN users u ON u.id = l.seller_id
       WHERE l.verification_status = ?
       ORDER BY l.updated_at DESC`,
      [status]
    );

    return res.json({ listings });
  } catch (error) {
    return sendServerError(res, error);
  }
});

app.get("/api/admin/inquiries", authRequired, requireRole(["admin"]), async (req, res) => {
  try {
    const status = toSafeText(req.query.status || "", 40).toLowerCase();
    const allowedStatuses = ["", "new", "contacted", "closed"];
    if (!allowedStatuses.includes(status)) {
      return res.status(400).json({ error: "Invalid status filter" });
    }

    const whereSql = status ? "WHERE i.status = ?" : "";
    const params = status ? [status] : [];
    const inquiries = await all(
      `SELECT
        i.id, i.listing_id, i.buyer_id, i.buyer_name, i.buyer_email, i.buyer_mobile,
        i.message, i.status, i.admin_notes, i.created_at, i.updated_at,
        l.title AS listing_title, l.city, l.district, l.state, l.price, l.size_sqft
       FROM buyer_inquiries i
       JOIN listings l ON l.id = i.listing_id
       ${whereSql}
       ORDER BY i.created_at DESC`,
      params
    );

    return res.json({ inquiries });
  } catch (error) {
    return sendServerError(res, error);
  }
});

app.patch("/api/admin/inquiries/:id", authRequired, requireRole(["admin"]), async (req, res) => {
  try {
    const inquiryId = Number(req.params.id);
    const status = toSafeText(req.body.status, 40).toLowerCase();
    const adminNotes = toSafeText(req.body.adminNotes, 600);
    const allowedStatuses = ["new", "contacted", "closed"];

    if (!Number.isInteger(inquiryId) || inquiryId <= 0) {
      return res.status(400).json({ error: "Invalid inquiry id" });
    }

    if (!allowedStatuses.includes(status)) {
      return res.status(400).json({ error: "Status must be new, contacted, or closed" });
    }

    const existing = await get("SELECT id FROM buyer_inquiries WHERE id = ?", [inquiryId]);
    if (!existing) {
      return res.status(404).json({ error: "Inquiry not found" });
    }

    await run(
      `UPDATE buyer_inquiries
       SET status = ?, admin_notes = ?, updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [status, adminNotes || null, inquiryId]
    );

    await run(
      `INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, details)
       VALUES (?, 'update_inquiry_status', 'buyer_inquiry', ?, ?)`,
      [req.user.id, inquiryId, JSON.stringify({ status, adminNotes: adminNotes || "" })]
    );

    return res.json({ message: "Inquiry updated", status });
  } catch (error) {
    return sendServerError(res, error);
  }
});

app.post("/api/admin/listings/:id/review", authRequired, requireRole(["admin"]), async (req, res) => {
  try {
    const { decision, notes } = req.body;
    if (!["approve", "reject"].includes(decision)) {
      return res.status(400).json({ error: "Decision must be approve or reject" });
    }

    const listing = await get("SELECT id FROM listings WHERE id = ?", [req.params.id]);
    if (!listing) {
      return res.status(404).json({ error: "Listing not found" });
    }

    const nextStatus = decision === "approve" ? "verified" : "rejected";
    await run(
      `UPDATE listings
       SET verification_status = ?, reviewed_by = ?, reviewed_at = CURRENT_TIMESTAMP,
           review_notes = ?, updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [nextStatus, req.user.id, notes || "", req.params.id]
    );

    await run(
      `INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, details)
       VALUES (?, 'manual_review', 'listing', ?, ?)`,
      [req.user.id, req.params.id, JSON.stringify({ decision: nextStatus, notes: notes || "" })]
    );

    return res.json({ message: "Review decision saved", status: nextStatus });
  } catch (error) {
    return sendServerError(res, error);
  }
});

app.get("/api/compliance", (_req, res) => {
  return res.json({
    legal: [
      "Seller must upload sale deed, tax receipt, and owner ID documents.",
      "Listing requires registration number and property tax ID.",
      "Stamp duty payment declaration is mandatory.",
      "Flagged listings are marked needs_review for manual legal verification.",
    ],
    tax: [
      "Property tax ID captured and validated format.",
      "Tax receipts required in uploaded document set.",
    ],
    privacy: [
      "User passwords are hashed with bcrypt.",
      "Terms and privacy consent is required during registration.",
      "Audit logs capture critical actions for accountability.",
    ],
  });
});

app.use((error, req, res, next) => {
  if (!error) {
    return next();
  }

  if (error instanceof multer.MulterError) {
    if (error.code === "LIMIT_FILE_SIZE") {
      return res.status(400).json({ error: "File too large. Max size is 8MB per file." });
    }
    return res.status(400).json({ error: "Invalid upload payload" });
  }

  if (error.message && error.message.includes("CORS blocked")) {
    return res.status(403).json({ error: "Origin not allowed" });
  }

  if (req.path.startsWith("/api/")) {
    return sendServerError(res, error);
  }

  return next(error);
});

app.get("*", (_req, res) => {
  res.sendFile(path.join(__dirname, "..", "public", "index.html"));
});

(async () => {
  await initDb();
  await ensureAdminAccount();
  app.listen(port, () => {
    // eslint-disable-next-line no-console
    console.log(`Server running on http://localhost:${port}`);
  });
})();
