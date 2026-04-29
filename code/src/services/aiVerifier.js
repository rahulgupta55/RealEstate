const requiredDocumentKeywords = ["sale-deed", "tax-receipt", "owner-id"];

const asBool = (value) => value === true || value === "true" || value === 1 || value === "1";

const verifyListingDocuments = ({ listing, documents }) => {
  const reasons = [];
  let score = 0;

  const uploadedNames = documents.map((doc) => doc.original_name.toLowerCase());

  const missingDocTypes = requiredDocumentKeywords.filter(
    (keyword) => !uploadedNames.some((name) => name.includes(keyword))
  );

  if (missingDocTypes.length === 0) {
    score += 40;
  } else {
    reasons.push(`Missing required documents: ${missingDocTypes.join(", ")}`);
  }

  const registrationValid = /^[A-Z0-9-]{6,24}$/i.test(listing.registration_number || "");
  if (registrationValid) {
    score += 20;
  } else {
    reasons.push("Registration number format is invalid");
  }

  const propertyTaxValid = /^[A-Z0-9-]{5,24}$/i.test(listing.property_tax_id || "");
  if (propertyTaxValid) {
    score += 15;
  } else {
    reasons.push("Property tax ID format is invalid");
  }

  if (asBool(listing.stamp_duty_paid)) {
    score += 15;
  } else {
    reasons.push("Stamp duty status is not marked as paid");
  }

  const coordinatesValid =
    Number.isFinite(Number(listing.latitude)) &&
    Number.isFinite(Number(listing.longitude)) &&
    Math.abs(Number(listing.latitude)) <= 90 &&
    Math.abs(Number(listing.longitude)) <= 180;

  if (coordinatesValid) {
    score += 10;
  } else {
    reasons.push("Geolocation coordinates are invalid");
  }

  const verified = score >= 75 && missingDocTypes.length === 0 && registrationValid && propertyTaxValid;

  return {
    verified,
    score,
    reasons,
    checkedAt: new Date().toISOString(),
  };
};

module.exports = {
  verifyListingDocuments,
};
