require("dotenv").config();

const { loadData } = require("india-pincode");
const { initDb, run } = require("./db");

const STATE_LANGUAGE_MAP = {
  ANDHRA_PRADESH: "Telugu",
  ARUNACHAL_PRADESH: "English",
  ASSAM: "Assamese",
  BIHAR: "Hindi",
  CHHATTISGARH: "Hindi",
  GOA: "Konkani",
  GUJARAT: "Gujarati",
  HARYANA: "Hindi",
  HIMACHAL_PRADESH: "Hindi",
  JHARKHAND: "Hindi",
  KARNATAKA: "Kannada",
  KERALA: "Malayalam",
  MADHYA_PRADESH: "Hindi",
  MAHARASHTRA: "Marathi",
  MANIPUR: "Meitei",
  MEGHALAYA: "English",
  MIZORAM: "Mizo",
  NAGALAND: "English",
  ODISHA: "Odia",
  PUNJAB: "Punjabi",
  RAJASTHAN: "Hindi",
  SIKKIM: "Nepali",
  TAMIL_NADU: "Tamil",
  TELANGANA: "Telugu",
  TRIPURA: "Bengali",
  UTTAR_PRADESH: "Hindi",
  UTTARAKHAND: "Hindi",
  WEST_BENGAL: "Bengali",
  ANDAMAN_AND_NICOBAR_ISLANDS: "Hindi",
  CHANDIGARH: "Hindi",
  DADRA_AND_NAGAR_HAVELI_AND_DAMAN_AND_DIU: "Gujarati",
  DELHI: "Hindi",
  JAMMU_AND_KASHMIR: "Urdu",
  LADAKH: "Ladakhi",
  LAKSHADWEEP: "Malayalam",
  PUDUCHERRY: "Tamil",
};

const normalizeStateKey = (state) =>
  String(state || "")
    .trim()
    .replace(/&/g, "AND")
    .replace(/[^A-Z0-9]+/gi, "_")
    .replace(/^_+|_+$/g, "")
    .toUpperCase();

const mapLanguage = (state) => {
  const key = normalizeStateKey(state);
  return STATE_LANGUAGE_MAP[key] || "English";
};

const toCity = (record) => {
  const district = String(record.district || "").trim();
  if (district) {
    return district;
  }

  return String(record.area || "").trim() || "Unknown";
};

const importLocationDirectory = async () => {
  await initDb();

  const records = loadData();
  if (!Array.isArray(records) || !records.length) {
    throw new Error("No pincode records were loaded from india-pincode package.");
  }

  await run("BEGIN TRANSACTION");

  try {
    await run("DELETE FROM location_directory");

    for (const item of records) {
      const pincode = String(item.pincode || "").trim();
      const state = String(item.state || "").trim() || "Unknown";
      const district = String(item.district || "").trim();
      const area = String(item.area || "").trim();
      const city = toCity(item);
      const language = mapLanguage(state);
      const country = String(item.country || "INDIA").trim();
      const latitude = Number.isFinite(Number(item.latitude)) ? Number(item.latitude) : null;
      const longitude = Number.isFinite(Number(item.longitude)) ? Number(item.longitude) : null;

      if (!pincode) {
        continue;
      }

      await run(
        `INSERT OR REPLACE INTO location_directory
         (pincode, state, city, district, area, language, country, latitude, longitude, source, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'india-pincode@2.5.9', CURRENT_TIMESTAMP)`,
        [pincode, state, city, district, area, language, country, latitude, longitude]
      );
    }

    await run("COMMIT");
    // eslint-disable-next-line no-console
    console.log(`Imported ${records.length} pincode records into location_directory.`);
  } catch (error) {
    await run("ROLLBACK");
    throw error;
  }
};

importLocationDirectory().catch((error) => {
  // eslint-disable-next-line no-console
  console.error("Location import failed:", error.message || error);
  process.exit(1);
});
