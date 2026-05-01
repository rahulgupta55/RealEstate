const path = require("path");
const sqlite3 = require("sqlite3").verbose();

const dbPath = path.join(__dirname, "..", "database.sqlite");
const db = new sqlite3.Database(dbPath);

const run = (sql, params = []) =>
  new Promise((resolve, reject) => {
    db.run(sql, params, function onRun(error) {
      if (error) {
        return reject(error);
      }
      return resolve(this);
    });
  });

const get = (sql, params = []) =>
  new Promise((resolve, reject) => {
    db.get(sql, params, (error, row) => {
      if (error) {
        return reject(error);
      }
      return resolve(row);
    });
  });

const all = (sql, params = []) =>
  new Promise((resolve, reject) => {
    db.all(sql, params, (error, rows) => {
      if (error) {
        return reject(error);
      }
      return resolve(rows);
    });
  });

const ensureColumn = async (tableName, columnName, definitionSql) => {
  const tableInfo = await all(`PRAGMA table_info(${tableName})`);
  const exists = tableInfo.some((column) => column.name === columnName);
  if (!exists) {
    await run(`ALTER TABLE ${tableName} ADD COLUMN ${columnName} ${definitionSql}`);
  }
};

const migrateUsersRoleConstraint = async () => {
  const schema = await get("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'users'");
  const sql = schema?.sql || "";
  const supportsAdmin = sql.toLowerCase().includes("'admin'");

  if (supportsAdmin) {
    return;
  }

  await run(`
    CREATE TABLE IF NOT EXISTS users_new (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      full_name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('buyer', 'seller', 'admin')),
      accepted_terms INTEGER NOT NULL DEFAULT 0,
      accepted_privacy INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await run(`
    INSERT INTO users_new (id, full_name, email, password_hash, role, accepted_terms, accepted_privacy, created_at)
    SELECT id, full_name, email, password_hash, role, accepted_terms, accepted_privacy, created_at
    FROM users
  `);

  await run("DROP TABLE users");
  await run("ALTER TABLE users_new RENAME TO users");
};

const initDb = async () => {
  await run(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      full_name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      mobile_number TEXT UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('buyer', 'seller', 'admin')),
      referral_code TEXT UNIQUE,
      referred_by_user_id INTEGER,
      accepted_terms INTEGER NOT NULL DEFAULT 0,
      accepted_privacy INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await run(`
    CREATE TABLE IF NOT EXISTS listings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      seller_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      owner_name TEXT,
      property_type TEXT NOT NULL DEFAULT 'residential',
      property_type_other TEXT,
      commercial_property_type TEXT,
      description TEXT,
      location_text TEXT NOT NULL,
      location_link TEXT,
      city TEXT,
      district TEXT,
      state TEXT,
      pincode TEXT,
      latitude REAL NOT NULL,
      longitude REAL NOT NULL,
      address_line TEXT NOT NULL,
      area_of_property REAL,
      size_unit TEXT,
      size_sqft REAL NOT NULL,
      asking_price_value REAL,
      asking_price_unit TEXT,
      price REAL NOT NULL,
      registration_number TEXT NOT NULL,
      property_tax_id TEXT NOT NULL,
      stamp_duty_paid INTEGER NOT NULL,
      expected_annual_appreciation REAL NOT NULL DEFAULT 6,
      verification_status TEXT NOT NULL DEFAULT 'pending',
      verification_score REAL NOT NULL DEFAULT 0,
      verification_report TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (seller_id) REFERENCES users(id)
    )
  `);

  await run(`
    CREATE TABLE IF NOT EXISTS listing_documents (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      listing_id INTEGER NOT NULL,
      file_name TEXT NOT NULL,
      original_name TEXT NOT NULL,
      file_path TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      uploaded_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (listing_id) REFERENCES listings(id)
    )
  `);

  await run(`
    CREATE TABLE IF NOT EXISTS listing_images (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      listing_id INTEGER NOT NULL,
      file_name TEXT NOT NULL,
      file_path TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      uploaded_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (listing_id) REFERENCES listings(id)
    )
  `);

  await run(`
    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      actor_user_id INTEGER,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id INTEGER,
      details TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await run(`
    CREATE TABLE IF NOT EXISTS otp_codes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      purpose TEXT NOT NULL,
      channel TEXT NOT NULL,
      destination TEXT NOT NULL,
      otp_code TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      consumed_at TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id)
    )
  `);

  await run(`
    CREATE TABLE IF NOT EXISTS saved_searches (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      buyer_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      query_json TEXT NOT NULL,
      alerts_enabled INTEGER NOT NULL DEFAULT 1,
      last_checked_at TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (buyer_id) REFERENCES users(id)
    )
  `);

  await run(`
    CREATE TABLE IF NOT EXISTS buyer_inquiries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      listing_id INTEGER NOT NULL,
      buyer_id INTEGER NOT NULL,
      buyer_name TEXT NOT NULL,
      buyer_email TEXT NOT NULL,
      buyer_mobile TEXT NOT NULL,
      message TEXT,
      status TEXT NOT NULL DEFAULT 'new',
      admin_notes TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (listing_id) REFERENCES listings(id),
      FOREIGN KEY (buyer_id) REFERENCES users(id)
    )
  `);

  await run(`
    CREATE TABLE IF NOT EXISTS location_directory (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      pincode TEXT NOT NULL,
      state TEXT NOT NULL,
      city TEXT NOT NULL,
      district TEXT,
      area TEXT,
      language TEXT,
      country TEXT,
      latitude REAL,
      longitude REAL,
      source TEXT,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await migrateUsersRoleConstraint();

  await ensureColumn("users", "referral_code", "TEXT");
  await ensureColumn("users", "referred_by_user_id", "INTEGER");
  await ensureColumn("users", "mobile_number", "TEXT");
  await run("CREATE UNIQUE INDEX IF NOT EXISTS idx_users_referral_code ON users(referral_code)");
  await run("CREATE UNIQUE INDEX IF NOT EXISTS idx_users_mobile_number ON users(mobile_number)");
  await run("CREATE INDEX IF NOT EXISTS idx_otp_codes_user_purpose ON otp_codes(user_id, purpose, created_at)");
  await run("CREATE UNIQUE INDEX IF NOT EXISTS idx_location_directory_unique ON location_directory(pincode, area)");
  await run("CREATE INDEX IF NOT EXISTS idx_location_directory_pincode ON location_directory(pincode)");
  await run("CREATE INDEX IF NOT EXISTS idx_location_directory_state_city ON location_directory(state, city)");
  await run("CREATE INDEX IF NOT EXISTS idx_buyer_inquiries_listing ON buyer_inquiries(listing_id, created_at)");
  await run("CREATE INDEX IF NOT EXISTS idx_buyer_inquiries_status ON buyer_inquiries(status, created_at)");

  await run(`
    UPDATE users
    SET referral_code = ('REF-' || UPPER(SUBSTR(HEX(RANDOMBLOB(6)), 1, 10)) || '-' || id)
    WHERE referral_code IS NULL OR TRIM(referral_code) = ''
  `);

  await ensureColumn("listings", "reviewed_by", "INTEGER");
  await ensureColumn("listings", "reviewed_at", "TEXT");
  await ensureColumn("listings", "review_notes", "TEXT");
  await ensureColumn("listings", "property_type", "TEXT");
  await ensureColumn("listings", "owner_name", "TEXT");
  await ensureColumn("listings", "area_of_property", "REAL");
  await ensureColumn("listings", "size_unit", "TEXT");
  await ensureColumn("listings", "city", "TEXT");
  await ensureColumn("listings", "district", "TEXT");
  await ensureColumn("listings", "state", "TEXT");
  await ensureColumn("listings", "pincode", "TEXT");
  await ensureColumn("listings", "asking_price_value", "REAL");
  await ensureColumn("listings", "asking_price_unit", "TEXT");
  await ensureColumn("listings", "property_type_other", "TEXT");
  await ensureColumn("listings", "commercial_property_type", "TEXT");
  await ensureColumn("listings", "location_link", "TEXT");
  await ensureColumn("saved_searches", "alerts_enabled", "INTEGER");
  await ensureColumn("saved_searches", "last_checked_at", "TEXT");
  await ensureColumn("buyer_inquiries", "admin_notes", "TEXT");
  await ensureColumn("buyer_inquiries", "updated_at", "TEXT");

  await run("UPDATE listings SET property_type = 'residential' WHERE property_type IS NULL OR TRIM(property_type) = ''");
  await run(`
    UPDATE listings
    SET commercial_property_type = CASE
      WHEN commercial_property_type IS NOT NULL AND TRIM(commercial_property_type) != '' THEN commercial_property_type
      WHEN property_type = 'commercial' AND (
        LOWER(COALESCE(title, '')) LIKE '%plot%'
        OR LOWER(COALESCE(description, '')) LIKE '%plot%'
        OR LOWER(COALESCE(address_line, '')) LIKE '%plot%'
        OR LOWER(COALESCE(location_text, '')) LIKE '%plot%'
        OR LOWER(COALESCE(title, '')) LIKE '%site%'
        OR LOWER(COALESCE(description, '')) LIKE '%site%'
        OR LOWER(COALESCE(address_line, '')) LIKE '%site%'
        OR LOWER(COALESCE(location_text, '')) LIKE '%site%'
      ) THEN 'commercial plot'
      WHEN property_type = 'commercial' THEN 'commercial building'
      ELSE commercial_property_type
    END
    WHERE property_type = 'commercial'
  `);
  await run("UPDATE saved_searches SET alerts_enabled = 1 WHERE alerts_enabled IS NULL");
  await run("UPDATE saved_searches SET last_checked_at = COALESCE(last_checked_at, created_at, CURRENT_TIMESTAMP)");
};

module.exports = {
  db,
  run,
  get,
  all,
  initDb,
};
