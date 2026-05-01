const { run, get, all } = require("../src/db");
const bcrypt = require("bcryptjs");

const listingExists = async (registrationNumber) => {
  const row = await get("SELECT id FROM listings WHERE registration_number = ?", [registrationNumber]);
  return Boolean(row?.id);
};

const ensureListingCoverImage = async ({ listingId, fileName }) => {
  if (!listingId || !fileName) {
    return;
  }

  const existing = await get(
    "SELECT id FROM listing_images WHERE listing_id = ? AND file_name = ?",
    [listingId, fileName]
  );
  if (existing?.id) {
    return;
  }

  await run(
    `INSERT INTO listing_images (listing_id, file_name, file_path, mime_type)
     VALUES (?, ?, ?, ?)` ,
    [listingId, fileName, `/uploads/images/${fileName}`, "image/svg+xml"]
  );
};

const seed = async () => {
  try {
    const sellerEmail = "seed-seller@example.local";
    let seller = await get("SELECT id FROM users WHERE email = ?", [sellerEmail]);
    let sellerId;

    if (!seller) {
      const passwordHash = bcrypt.hashSync("sellerpass", 10);
      const referralCode = "SEED001";
      const created = await run(
        `INSERT INTO users (full_name, email, mobile_number, password_hash, role, referral_code, accepted_terms, accepted_privacy)
         VALUES (?, ?, ?, ?, 'seller', ?, 1, 1)`,
        ["Seed Seller", sellerEmail, "9000000000", passwordHash, referralCode]
      );
      sellerId = created.lastID;
      console.log("Created seller id", sellerId);
    } else {
      sellerId = seller.id;
      console.log("Found existing seller id", sellerId);
    }

    const listings = [
      {
        title: "Open Field near Lakeside",
        owner_name: "R. Sharma",
        property_type: "land",
        description: "Spacious open field suitable for agriculture or development.",
        location_text: "Lakeside Village, Near Old Bridge",
        city: "Pune",
        district: "Pune",
        state: "Maharashtra",
        pincode: "411001",
        latitude: 18.5204,
        longitude: 73.8567,
        address_line: "Lakeside Road",
        area_of_property: 2.5,
        size_unit: "acre",
        size_sqft: 2.5 * 43560,
        asking_price_value: 2500000,
        asking_price_unit: "INR",
        price: 2500000,
        registration_number: "REG-SEED-001",
        property_tax_id: "TAX-SEED-001",
      },
      {
        title: "Corner Shop in Market",
        owner_name: "A. Kumar",
        property_type: "commercial",
        commercial_property_type: "commercial building",
        description: "High footfall corner shop ideal for retail or cafe.",
        location_text: "Central Market, Main St",
        city: "Mumbai",
        district: "Mumbai",
        state: "Maharashtra",
        pincode: "400001",
        latitude: 19.0760,
        longitude: 72.8777,
        address_line: "Market Road",
        area_of_property: 800,
        size_unit: "sqft",
        size_sqft: 800,
        asking_price_value: 4500000,
        asking_price_unit: "INR",
        price: 4500000,
        registration_number: "REG-SEED-002",
        property_tax_id: "TAX-SEED-002",
      },
      {
        title: "Residential Plot",
        owner_name: "S. Verma",
        property_type: "residential",
        description: "Quiet neighborhood plot, ready to build.",
        location_text: "Sunrise Colony",
        city: "Delhi",
        district: "New Delhi",
        state: "Delhi",
        pincode: "110001",
        latitude: 28.6139,
        longitude: 77.2090,
        address_line: "Plot 12, Sunrise Colony",
        area_of_property: 1000,
        size_unit: "sqft",
        size_sqft: 1000,
        asking_price_value: 3500000,
        asking_price_unit: "INR",
        price: 3500000,
        registration_number: "REG-SEED-003",
        property_tax_id: "TAX-SEED-003",
      },
      {
        title: "Farm Land with Water Access",
        owner_name: "P. Singh",
        property_type: "agriculture",
        description: "Fertile land with easy irrigation access.",
        location_text: "Green Valley",
        city: "Ludhiana",
        district: "Ludhiana",
        state: "Punjab",
        pincode: "141001",
        latitude: 30.9000,
        longitude: 75.8573,
        address_line: "Village Road",
        area_of_property: 5,
        size_unit: "bigha",
        size_sqft: 5 * 10000,
        asking_price_value: 5000000,
        asking_price_unit: "INR",
        price: 5000000,
        registration_number: "REG-SEED-004",
        property_tax_id: "TAX-SEED-004",
      },
      {
        title: "Warehouse Space",
        owner_name: "J. Rao",
        property_type: "commercial",
        commercial_property_type: "commercial building",
        description: "Secure warehouse near industrial park.",
        location_text: "Industrial Park Road",
        city: "Bengaluru",
        district: "Bengaluru",
        state: "Karnataka",
        pincode: "560001",
        latitude: 12.9716,
        longitude: 77.5946,
        address_line: "Unit 5, Industrial Park",
        area_of_property: 10000,
        size_unit: "sqft",
        size_sqft: 10000,
        asking_price_value: 15000000,
        asking_price_unit: "INR",
        price: 15000000,
        registration_number: "REG-SEED-005",
        property_tax_id: "TAX-SEED-005",
      },
      {
        title: "Residential Plot - Main Road Access (Bhatapara)",
        owner_name: "A. Patel",
        property_type: "residential",
        description: "Residential plot with good road frontage, ideal for single family home.",
        location_text: "Bhatapara - Ward 12",
        city: "Bhatapara",
        district: "Baloda Bazar",
        state: "Chhattisgarh",
        pincode: "493118",
        latitude: 21.7372,
        longitude: 81.9484,
        address_line: "Near Bus Stand Road",
        area_of_property: 1200,
        size_unit: "sqft",
        size_sqft: 1200,
        asking_price_value: 1450000,
        asking_price_unit: "INR",
        price: 1450000,
        registration_number: "REG-SEED-006",
        property_tax_id: "TAX-SEED-006",
        seed_image_file: "seed-bhatapara-006.svg",
      },
      {
        title: "Residential Plot - Corner Plot in Colony (Bhatapara)",
        owner_name: "N. Sahu",
        property_type: "residential",
        description: "Corner plot in a developed residential colony with nearby shops and school.",
        location_text: "Shanti Nagar",
        city: "Bhatapara",
        district: "Baloda Bazar",
        state: "Chhattisgarh",
        pincode: "493118",
        latitude: 21.7319,
        longitude: 81.9426,
        address_line: "Plot 18, Shanti Nagar",
        area_of_property: 1500,
        size_unit: "sqft",
        size_sqft: 1500,
        asking_price_value: 1850000,
        asking_price_unit: "INR",
        price: 1850000,
        registration_number: "REG-SEED-007",
        property_tax_id: "TAX-SEED-007",
        seed_image_file: "seed-bhatapara-007.svg",
      },
      {
        title: "Residential Plot - Near Highway Connector (Bhatapara)",
        owner_name: "K. Verma",
        property_type: "residential",
        description: "Plot near highway connector road; good for future appreciation and rental demand.",
        location_text: "NH Access Road",
        city: "Bhatapara",
        district: "Baloda Bazar",
        state: "Chhattisgarh",
        pincode: "493118",
        latitude: 21.7446,
        longitude: 81.9368,
        address_line: "Near NH Connector",
        area_of_property: 1000,
        size_unit: "sqft",
        size_sqft: 1000,
        asking_price_value: 1250000,
        asking_price_unit: "INR",
        price: 1250000,
        registration_number: "REG-SEED-008",
        property_tax_id: "TAX-SEED-008",
        seed_image_file: "seed-bhatapara-008.svg",
      },
      {
        title: "Residential Plot - Gated Layout (Bhatapara)",
        owner_name: "S. Yadav",
        property_type: "residential",
        description: "Plot inside a gated layout with planned internal roads and drainage.",
        location_text: "Green Residency Layout",
        city: "Bhatapara",
        district: "Baloda Bazar",
        state: "Chhattisgarh",
        pincode: "493118",
        latitude: 21.7267,
        longitude: 81.9501,
        address_line: "Green Residency, Sector B",
        area_of_property: 1800,
        size_unit: "sqft",
        size_sqft: 1800,
        asking_price_value: 2150000,
        asking_price_unit: "INR",
        price: 2150000,
        registration_number: "REG-SEED-009",
        property_tax_id: "TAX-SEED-009",
        seed_image_file: "seed-bhatapara-009.svg",
      },
      {
        title: "Agriculture Land - Canal Irrigation (Bhatapara)",
        owner_name: "P. Chandrakar",
        property_type: "agriculture",
        description: "Agricultural land with seasonal canal irrigation access; suitable for paddy and vegetables.",
        location_text: "Near Canal, Village Side",
        city: "Bhatapara",
        district: "Baloda Bazar",
        state: "Chhattisgarh",
        pincode: "493118",
        latitude: 21.7631,
        longitude: 81.9692,
        address_line: "Village Approach Road",
        area_of_property: 2,
        size_unit: "acre",
        size_sqft: 2 * 43560,
        asking_price_value: 3200000,
        asking_price_unit: "INR",
        price: 3200000,
        registration_number: "REG-SEED-010",
        property_tax_id: "TAX-SEED-010",
        seed_image_file: "seed-bhatapara-010.svg",
      },
      {
        title: "Agriculture Land - Road Touch Farmland (Bhatapara)",
        owner_name: "D. Nishad",
        property_type: "agriculture",
        description: "Road-touch farmland with easy tractor access; good soil and open frontage.",
        location_text: "Outer Ring Village Road",
        city: "Bhatapara",
        district: "Baloda Bazar",
        state: "Chhattisgarh",
        pincode: "493118",
        latitude: 21.7558,
        longitude: 81.9254,
        address_line: "Outer Village Road",
        area_of_property: 1.5,
        size_unit: "acre",
        size_sqft: 1.5 * 43560,
        asking_price_value: 2500000,
        asking_price_unit: "INR",
        price: 2500000,
        registration_number: "REG-SEED-011",
        property_tax_id: "TAX-SEED-011",
        seed_image_file: "seed-bhatapara-011.svg",
      },
      {
        title: "Agriculture Land - Orchard Potential (Bhatapara)",
        owner_name: "R. Dubey",
        property_type: "agriculture",
        description: "Open agricultural land with orchard potential; nearby borewell points.",
        location_text: "Mango Belt Side",
        city: "Bhatapara",
        district: "Baloda Bazar",
        state: "Chhattisgarh",
        pincode: "493118",
        latitude: 21.7149,
        longitude: 81.9309,
        address_line: "Village Track",
        area_of_property: 2.5,
        size_unit: "acre",
        size_sqft: 2.5 * 43560,
        asking_price_value: 3900000,
        asking_price_unit: "INR",
        price: 3900000,
        registration_number: "REG-SEED-012",
        property_tax_id: "TAX-SEED-012",
        seed_image_file: "seed-bhatapara-012.svg",
      },
      {
        title: "Agriculture Land - Compact Plot for Farming (Bhatapara)",
        owner_name: "M. Sao",
        property_type: "agriculture",
        description: "Compact farmland suitable for vegetables; close to local mandi and road.",
        location_text: "Near Local Mandi",
        city: "Bhatapara",
        district: "Baloda Bazar",
        state: "Chhattisgarh",
        pincode: "493118",
        latitude: 21.7212,
        longitude: 81.9615,
        address_line: "Mandi Approach Road",
        area_of_property: 1,
        size_unit: "acre",
        size_sqft: 1 * 43560,
        asking_price_value: 1800000,
        asking_price_unit: "INR",
        price: 1800000,
        registration_number: "REG-SEED-013",
        property_tax_id: "TAX-SEED-013",
        seed_image_file: "seed-bhatapara-013.svg",
      },
    ];

    for (const item of listings) {
      const exists = await listingExists(item.registration_number);
      if (exists) {
        console.log("Skipping existing listing", item.registration_number, "->", item.title);
        const existingListing = await get(
          "SELECT id FROM listings WHERE registration_number = ?",
          [item.registration_number]
        );
        await ensureListingCoverImage({
          listingId: existingListing?.id,
          fileName: item.seed_image_file,
        });
        continue;
      }

      const insert = await run(
        `INSERT INTO listings (
          seller_id, title, owner_name, property_type, property_type_other, commercial_property_type, description, location_text, location_link, city, district, state, pincode,
          latitude, longitude, address_line, area_of_property, size_unit, size_sqft,
          asking_price_value, asking_price_unit, price, registration_number, property_tax_id, stamp_duty_paid, expected_annual_appreciation
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 6)` ,
        [
          sellerId,
          item.title,
          item.owner_name,
          item.property_type,
          null,
          item.commercial_property_type || null,
          item.description,
          item.location_text,
          null,
          item.city,
          item.district,
          item.state,
          item.pincode,
          item.latitude,
          item.longitude,
          item.address_line,
          item.area_of_property,
          item.size_unit,
          item.size_sqft,
          item.asking_price_value,
          item.asking_price_unit,
          item.price,
          item.registration_number,
          item.property_tax_id,
        ]
      );

      console.log("Inserted listing id", insert.lastID, "->", item.title);

      await ensureListingCoverImage({
        listingId: insert.lastID,
        fileName: item.seed_image_file,
      });
    }

    console.log("Seeding complete.");
    process.exit(0);
  } catch (err) {
    console.error("Seeding failed:", err);
    process.exit(1);
  }
};

seed();
