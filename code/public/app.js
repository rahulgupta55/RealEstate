const state = {
  token: null,
  user: null,
  lastBuyerQuery: {},
  pendingInterestListingId: null,
  pendingInterestTitle: "",
  authFlow: {
    loginOtpPending: false,
    loginIdentifier: "",
    forgotPending: false,
  },
  speechRecognizer: null,
  map: null,
  mapProvider: "",
  mapInfoWindow: null,
  googleMapsPromise: null,
  appConfig: null,
  mapMarkers: [],
  cachedListings: [], // Cache listings to avoid re-fetching
  mapInitialized: false, // Track if map has been initialized
  mapSearchFilters: {
    location: "",
    propertyType: "",
    priceRange: "",
  },
  mapFilteredListings: [], // Filtered listings for current map view
};

const el = {
  registerForm: document.getElementById("register-form"),
  loginForm: document.getElementById("login-form"),
  loginOtpInput: document.getElementById("login-otp"),
  loginSubmitBtn: document.getElementById("login-submit-btn"),
  forgotPasswordBtn: document.getElementById("forgot-password-btn"),
  forgotOtpInput: document.getElementById("forgot-otp"),
  newPasswordInput: document.getElementById("new-password"),
  resetPasswordBtn: document.getElementById("reset-password-btn"),
  authStatus: document.getElementById("auth-status"),
  tabRegister: document.getElementById("tab-register"),
  tabLogin: document.getElementById("tab-login"),
  sellerSection: document.getElementById("seller-section"),
  buyerSection: document.getElementById("buyer-section"),
  adminSection: document.getElementById("admin-section"),
  listingForm: document.getElementById("listing-form"),
  commercialPropertyType: document.getElementById("commercial-property-type"),
  customPropertyType: document.getElementById("custom-property-type"),
  descriptionInput: document.getElementById("description-input"),
  startVoiceBtn: document.getElementById("start-voice-btn"),
  stopVoiceBtn: document.getElementById("stop-voice-btn"),
  locationLinkInput: document.getElementById("location-link-input"),
  shareLocationBtn: document.getElementById("share-location-btn"),
  sellerListings: document.getElementById("seller-listings"),
  sellerReviewHistory: document.getElementById("seller-review-history"),
  searchForm: document.getElementById("search-form"),
  buyerResults: document.getElementById("buyer-results"),
  loadAllBtn: document.getElementById("load-all"),
  savedSearchName: document.getElementById("saved-search-name"),
  saveSearchBtn: document.getElementById("save-search"),
  checkAlertsBtn: document.getElementById("check-alerts"),
  savedSearches: document.getElementById("saved-searches"),
  savedSearchAlerts: document.getElementById("saved-search-alerts"),
  searchMeta: document.getElementById("search-meta"),
  similarResults: document.getElementById("similar-results"),
  adminFilterForm: document.getElementById("admin-filter-form"),
  adminResults: document.getElementById("admin-results"),
  loadAdminInquiriesBtn: document.getElementById("load-admin-inquiries"),
  adminInquiries: document.getElementById("admin-inquiries"),
  buyerInterestBox: document.getElementById("buyer-interest-box"),
  interestTarget: document.getElementById("interest-target"),
  interestMessage: document.getElementById("interest-message"),
  interestSubmitBtn: document.getElementById("interest-submit-btn"),
  interestCancelBtn: document.getElementById("interest-cancel-btn"),
  compliance: document.getElementById("compliance"),
  btnTabSearch: document.getElementById("btn-tab-search"),
  btnTabMap: document.getElementById("btn-tab-map"),
  btnTabAlerts: document.getElementById("btn-tab-alerts"),
  buyerResultsContainer: document.getElementById("buyer-results-container"),
  mapViewContainer: document.getElementById("map-view-container"),
  alertsContainer: document.getElementById("alerts-container"),
  similarResultsContainer: document.getElementById("similar-results-container"),
  authContainer: document.getElementById("auth-container"),
  mapSearchForm: document.getElementById("map-search-form"),
  mapSearchLocation: document.getElementById("map-search-location"),
  mapSearchProperty: document.getElementById("map-search-property"),
  mapSearchPrice: document.getElementById("map-search-price"),
  mapSearchBtn: document.getElementById("map-search-btn"),
};

const normalizeText = (value) => String(value || "").trim();

const applyCustomPropertyTypeVisibility = () => {
  const propertyType = el.listingForm?.elements?.propertyType?.value;
  if (el.commercialPropertyType) {
    if (propertyType === "commercial") {
      el.commercialPropertyType.classList.remove("hidden");
      el.commercialPropertyType.required = true;
    } else {
      el.commercialPropertyType.classList.add("hidden");
      el.commercialPropertyType.required = false;
      el.commercialPropertyType.value = "";
    }
  }

  if (propertyType === "other") {
    el.customPropertyType.classList.remove("hidden");
    el.customPropertyType.required = true;
    return;
  }

  el.customPropertyType.classList.add("hidden");
  el.customPropertyType.required = false;
  el.customPropertyType.value = "";
};

const startVoiceRecognition = () => {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition) {
    el.authStatus.textContent = "Voice transcription is not supported in this browser.";
    return;
  }

  if (state.speechRecognizer) {
    return;
  }

  const recognizer = new SpeechRecognition();
  recognizer.continuous = true;
  recognizer.interimResults = true;
  recognizer.lang = "en-US";

  recognizer.onresult = (event) => {
    const transcript = Array.from(event.results)
      .map((result) => result[0].transcript)
      .join(" ")
      .trim();

    if (transcript) {
      el.descriptionInput.value = transcript;
    }
  };

  recognizer.onerror = () => {
    el.authStatus.textContent = "Voice transcription failed. Please try again.";
  };

  recognizer.onend = () => {
    state.speechRecognizer = null;
    el.startVoiceBtn.classList.remove("hidden");
    el.stopVoiceBtn.classList.add("hidden");
  };

  state.speechRecognizer = recognizer;
  recognizer.start();
  el.startVoiceBtn.classList.add("hidden");
  el.stopVoiceBtn.classList.remove("hidden");
};

const stopVoiceRecognition = () => {
  if (!state.speechRecognizer) {
    return;
  }
  state.speechRecognizer.stop();
};

el.listingForm?.elements?.propertyType?.addEventListener("change", applyCustomPropertyTypeVisibility);
el.startVoiceBtn?.addEventListener("click", startVoiceRecognition);
el.stopVoiceBtn?.addEventListener("click", stopVoiceRecognition);
el.shareLocationBtn?.addEventListener("click", () => {
  const locationText = normalizeText(el.listingForm?.elements?.locationText?.value);
  const locationLink = normalizeText(el.locationLinkInput?.value);
  const payload = ["Property location details:", locationText, locationLink].filter(Boolean).join("\n");
  if (!payload || payload === "Property location details:") {
    el.authStatus.textContent = "Add location text or location link before sharing to WhatsApp.";
    return;
  }

  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(payload)}`;
  window.open(whatsappUrl, "_blank", "noopener,noreferrer");
});

applyCustomPropertyTypeVisibility();

const setAuth = (payload) => {
  state.token = payload?.token || null;
  state.user = payload?.user || null;

  if (state.user?.role === "seller") {
    el.sellerSection.classList.remove("hidden");
    if(el.authContainer) el.authContainer.classList.add("hidden");
    el.buyerSection.classList.add("hidden");
    el.adminSection.classList.add("hidden");
    loadMyListings();
  } else if (state.user?.role === "buyer") {
    el.buyerSection.classList.remove("hidden");
    if(el.authContainer) el.authContainer.classList.add("hidden");
    el.sellerSection.classList.add("hidden");
    el.adminSection.classList.add("hidden");
    loadListings({});
    loadSavedSearches();
    el.savedSearchAlerts.innerHTML = "Click 'Check Alerts' to fetch new matches.";
  } else if (state.user?.role === "admin") {
    el.adminSection.classList.remove("hidden");
    if(el.authContainer) el.authContainer.classList.add("hidden");
    el.sellerSection.classList.add("hidden");
    el.buyerSection.classList.add("hidden");
    loadAdminListings("needs_review");
    loadAdminInquiries("new");
  } else {
    el.sellerSection.classList.add("hidden");
    el.buyerSection.classList.add("hidden");
    el.adminSection.classList.add("hidden");
  }
};

const resetAuthFlowUi = () => {
  state.authFlow.loginOtpPending = false;
  state.authFlow.loginIdentifier = "";
  state.authFlow.forgotPending = false;

  el.loginOtpInput.classList.add("hidden");
  el.forgotOtpInput.classList.add("hidden");
  el.newPasswordInput.classList.add("hidden");
  el.resetPasswordBtn.classList.add("hidden");
  el.loginSubmitBtn.textContent = "Send OTP";

  el.loginOtpInput.value = "";
  el.forgotOtpInput.value = "";
  el.newPasswordInput.value = "";
};

const api = async (url, options = {}) => {
  const headers = options.headers || {};
  if (state.token) {
    headers.Authorization = `Bearer ${state.token}`;
  }
  const response = await fetch(url, { ...options, headers });
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || "Request failed");
  }
  return data;
};

el.tabRegister.addEventListener("click", () => {
  el.registerForm.classList.remove("hidden");
  el.loginForm.classList.add("hidden");
  el.tabRegister.classList.add("active");
  el.tabLogin.classList.remove("active");
  resetAuthFlowUi();
});

el.tabLogin.addEventListener("click", () => {
  el.loginForm.classList.remove("hidden");
  el.registerForm.classList.add("hidden");
  el.tabLogin.classList.add("active");
  el.tabRegister.classList.remove("active");
  resetAuthFlowUi();
});

el.registerForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  try {
    const form = new FormData(el.registerForm);
    const payload = {
      fullName: form.get("fullName"),
      email: form.get("email"),
      mobileNumber: form.get("mobileNumber"),
      password: form.get("password"),
      referralCode: form.get("referralCode"),
      role: form.get("role"),
      acceptedTerms: form.get("acceptedTerms") === "on",
      acceptedPrivacy: form.get("acceptedPrivacy") === "on",
    };

    const result = await api("/api/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    setAuth(result);
    el.authStatus.textContent = `Logged in as ${result.user.full_name} (${result.user.role})`;
  } catch (error) {
    el.authStatus.textContent = error.message;
  }
});

el.loginForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  try {
    const form = new FormData(el.loginForm);
    if (!state.authFlow.loginOtpPending) {
      const result = await api("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          identifier: form.get("identifier"),
          password: form.get("password"),
        }),
      });

      state.authFlow.loginOtpPending = true;
      state.authFlow.loginIdentifier = String(form.get("identifier") || "").trim();
      el.loginOtpInput.classList.remove("hidden");
      el.loginSubmitBtn.textContent = "Verify OTP & Login";
      el.authStatus.textContent = result.devOtp
        ? `OTP sent. Demo OTP: ${result.devOtp}`
        : "OTP sent to your registered email/mobile.";
      return;
    }

    const result = await api("/api/auth/login/verify-otp", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        identifier: state.authFlow.loginIdentifier,
        otp: form.get("otp"),
      }),
    });

    setAuth(result);
    resetAuthFlowUi();
    el.authStatus.textContent = `Logged in as ${result.user.full_name} (${result.user.role})`;
  } catch (error) {
    el.authStatus.textContent = error.message;
  }
});

el.forgotPasswordBtn.addEventListener("click", async () => {
  try {
    const form = new FormData(el.loginForm);
    const identifier = String(form.get("identifier") || "").trim();
    if (!identifier) {
      el.authStatus.textContent = "Enter your registered email or mobile number first.";
      return;
    }

    const result = await api("/api/auth/forgot-password/request-otp", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ identifier }),
    });

    state.authFlow.forgotPending = true;
    state.authFlow.loginIdentifier = identifier;
    el.forgotOtpInput.classList.remove("hidden");
    el.newPasswordInput.classList.remove("hidden");
    el.resetPasswordBtn.classList.remove("hidden");

    el.authStatus.textContent = result.devOtp
      ? `Forgot-password OTP sent. Demo OTP: ${result.devOtp}`
      : "Forgot-password OTP sent to your registered email/mobile.";
  } catch (error) {
    el.authStatus.textContent = error.message;
  }
});

el.resetPasswordBtn.addEventListener("click", async () => {
  try {
    if (!state.authFlow.forgotPending) {
      el.authStatus.textContent = "Click Forgot Password first.";
      return;
    }

    const form = new FormData(el.loginForm);
    const result = await api("/api/auth/forgot-password/reset", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        identifier: state.authFlow.loginIdentifier,
        otp: form.get("forgotOtp"),
        newPassword: form.get("newPassword"),
      }),
    });

    resetAuthFlowUi();
    el.authStatus.textContent = result.message || "Password reset successful. Please login again.";
  } catch (error) {
    el.authStatus.textContent = error.message;
  }
});

el.listingForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  try {
    const form = new FormData(el.listingForm);
    const propertyType = normalizeText(form.get("propertyType"));
    const commercialPropertyType = normalizeText(form.get("commercialPropertyType"));
    if (propertyType === "other" && !normalizeText(form.get("customPropertyType"))) {
      el.authStatus.textContent = "Please write the property type when selecting Other.";
      return;
    }

    if (propertyType === "commercial" && !commercialPropertyType) {
      el.authStatus.textContent = "Please choose whether the commercial listing is a building or a plot.";
      return;
    }

    form.set("stampDutyPaid", form.get("stampDutyPaid") === "on" ? "true" : "false");

    const result = await api("/api/listings", {
      method: "POST",
      body: form,
    });

    el.authStatus.textContent = `Listing uploaded. Verification status: ${result.verification.verified ? "verified" : "needs_review"}`;
    el.listingForm.reset();
    applyCustomPropertyTypeVisibility();
    loadMyListings();
  } catch (error) {
    el.authStatus.textContent = error.message;
  }
});

const loadMyListings = async () => {
  try {
    const data = await api("/api/listings/mine");
    el.sellerListings.innerHTML = data.listings
      .map(
        (listing) => `
        <div class="property-card">
          
          <div class="property-card-content">
            <h3>${listing.title}</h3>
          <p><strong>Owner:</strong> ${listing.owner_name || "N/A"}</p>
          <p><strong>Category:</strong> ${String(listing.property_type || "residential").toUpperCase()}${listing.property_type === "other" && listing.property_type_other ? ` (${listing.property_type_other})` : ""}</p>
          <p><strong>Location:</strong> ${[listing.city, listing.district, listing.state].filter(Boolean).join(", ") || "N/A"}</p>
          <p class="price">Price: ${Number(listing.price).toLocaleString()} | <strong>Area:</strong> ${listing.area_of_property || listing.size_sqft} ${listing.size_unit || "sqft"}</p>
          <p><strong>Location Link:</strong> ${listing.location_link || "N/A"}</p>
          <p><strong>Verification:</strong> ${listing.verification_status} (${Number(listing.verification_score).toFixed(1)})</p>
          </div>
        </div>
      `
      )
      .join("");

    const reviewItems = data.listings.filter((listing) => listing.reviewed_at);
    if (!reviewItems.length) {
      el.sellerReviewHistory.innerHTML = "No manual reviews yet.";
      return;
    }

    el.sellerReviewHistory.innerHTML = reviewItems
      .map(
        (listing) => `
          <div class="property-card">
          
          <div class="property-card-content">
            <h3>${listing.title}</h3>
            <p><strong>Decision:</strong> ${listing.verification_status}</p>
            <p><strong>Reviewed by:</strong> ${listing.reviewer_name || "Admin"}</p>
            <p><strong>Reviewed at:</strong> ${listing.reviewed_at}</p>
            <p><strong>Notes:</strong> ${listing.review_notes || "No notes provided."}</p>
          </div>
        </div>
        `
      )
      .join("");
  } catch (_error) {
    el.sellerListings.innerHTML = "";
    el.sellerReviewHistory.innerHTML = "";
  }
};

const renderListings = async (items) => {
  if (!items.length) {
    el.buyerResults.innerHTML = "No properties found.";
    return;
  }

  const cards = await Promise.all(
    items.map(async (item) => {
      let analytics = item.analytics;
      try {
        const detail = await api(`/api/listings/${item.id}/analytics`);
        analytics = detail.analytics;
      } catch (_error) {
        // keep fallback analytics
      }

      return `
        <div class="property-card" data-id="${item.id}">
          <img src="${item.coverImage}" alt="${item.title}" />
          <div class="property-card-content">
            ${item.coverImage ? `` : ""}
          <h3>${item.title}</h3>
          <p><strong>Category:</strong> ${String(item.propertyType || "residential").toUpperCase()}${item.propertyType === "other" && item.propertyTypeOther ? ` (${item.propertyTypeOther})` : ""}</p>
          <p><strong>Location Range:</strong> ${item.locationRange?.displayText || "Approximate area"} (${Number(item.locationRange?.radiusKm || 0).toFixed(1)} km)</p>
          <p class="price">Price: ${Number(item.price).toLocaleString()} | <strong>Size:</strong> ${item.sizeSqFt} sq ft</p>
          <p><strong>Unit Price:</strong> ${Number(analytics.pricePerUnitArea).toFixed(2)}</p>
          <p><strong>Projected 5Y Profit:</strong> ${Number(analytics.projectedProfit5Years).toLocaleString()}</p>
          <p><strong>Projected 5Y ROI:</strong> ${Number(analytics.projectedRoiPercent5Years).toFixed(2)}%</p>
          <p><strong>Verification:</strong> ${item.verificationStatus} (${Number(item.verificationScore).toFixed(1)})</p>
          
          <div class="actions">
            <button type="button" class="find-similar" data-id="${item.id}">Find Similar</button>
          <button type="button" class="open-map-popup" data-id="${item.id}" data-map-url="${item.locationRange?.mapPopupUrl || ""}">Open Map Range</button>
          <button type="button" class="show-interest" data-id="${item.id}" data-title="${String(item.title || "").replace(/"/g, "&quot;")}">I am Interested</button>
          </div>

          </div>
        </div>
      `;
    })
  );

  el.buyerResults.innerHTML = cards.join("");
};

const loadListings = async (query) => {
  state.lastBuyerQuery = { ...query };
  const search = new URLSearchParams();
  Object.entries(query).forEach(([key, value]) => {
    if (value !== "" && value !== undefined && value !== null) {
      search.set(key, String(value));
    }
  });

  const data = await api(`/api/listings?${search.toString()}`);
  
  // Cache the listings for map rendering
  state.cachedListings = data.listings || [];
  
  await renderListings(data.listings);
  if (data.pagination) {
    el.searchMeta.textContent = `Showing up to ${data.pagination.limit} per page | Page ${data.pagination.page} | Total matches ${data.pagination.total}`;
  } else {
    el.searchMeta.textContent = "";
  }
};

// Helper function to convert price range to min/max values
const getPriceRange = (priceRange) => {
  const ranges = {
    "1-5": { min: 100000, max: 500000 },
    "5-10": { min: 500000, max: 1000000 },
    "10-20": { min: 1000000, max: 2000000 },
    "20-30": { min: 2000000, max: 3000000 },
    "30+": { min: 3000000, max: null },
  };
  return ranges[priceRange] || { min: null, max: null };
};

// Helper function to convert size range to min/max values in sq ft
const getSizeRange = (sizeRange) => {
  const ranges = {
    // Sq Ft ranges
    "sqft-500-1000": { min: 500, max: 1000 },
    "sqft-1000-2000": { min: 1000, max: 2000 },
    "sqft-2000-5000": { min: 2000, max: 5000 },
    "sqft-5000+": { min: 5000, max: null },
    // Bigha ranges (1 bigha ≈ 10,000 sq ft as average)
    "bigha-1-2": { min: 10000, max: 20000 },
    "bigha-2-5": { min: 20000, max: 50000 },
    "bigha-5-10": { min: 50000, max: 100000 },
    "bigha-10+": { min: 100000, max: null },
    // Acre ranges (1 acre = 43,560 sq ft)
    "acre-0.5-1": { min: 21780, max: 43560 },
    "acre-1-2": { min: 43560, max: 87120 },
    "acre-2-5": { min: 87120, max: 217800 },
    "acre-5+": { min: 217800, max: null },
  };
  return ranges[sizeRange] || { min: null, max: null };
};

// Filter listings by map search criteria
const applyMapSearchFilters = (listings) => {
  const { location, propertyType, priceRange } = state.mapSearchFilters;
  
  return listings.filter(listing => {
    // Filter by location (city, district, or area)
    if (location && location.trim() !== "") {
      const searchText = location.toLowerCase();
      const listingText = [
        listing.city,
        listing.district,
        listing.state,
        listing.location_text,
        listing.address_line,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      if (!listingText.includes(searchText)) {
        return false;
      }
    }
    
    // Filter by property type
    if (propertyType && propertyType !== "") {
      if (listing.property_type !== propertyType) {
        return false;
      }
    }
    
    // Filter by price range
    if (priceRange && priceRange !== "") {
      const { min, max } = getPriceRange(priceRange);
      const listingPrice = Number(listing.price || 0);
      if (min && listingPrice < min) return false;
      if (max && listingPrice > max) return false;
    }
    
    return true;
  });
};

const loadAppConfig = async () => {
  if (state.appConfig) {
    return state.appConfig;
  }

  try {
    const response = await fetch("/api/config");
    state.appConfig = response.ok ? await response.json() : {};
  } catch (_error) {
    state.appConfig = {};
  }

  return state.appConfig;
};

const loadGoogleMapsApi = async () => {
  if (window.google?.maps) {
    return window.google.maps;
  }

  if (state.googleMapsPromise) {
    return state.googleMapsPromise;
  }

  state.googleMapsPromise = (async () => {
    const config = await loadAppConfig();
    const apiKey = String(config.googleMapsApiKey || "").trim();
    if (!apiKey) {
      return null;
    }

    await new Promise((resolve, reject) => {
      const existing = document.querySelector('script[data-google-maps="true"]');
      if (existing) {
        if (window.google?.maps) {
          resolve();
          return;
        }

        existing.addEventListener("load", () => resolve(), { once: true });
        existing.addEventListener("error", () => reject(new Error("Failed to load Google Maps")), { once: true });
        return;
      }

      const script = document.createElement("script");
      script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}`;
      script.async = true;
      script.defer = true;
      script.dataset.googleMaps = "true";
      script.onload = () => resolve();
      script.onerror = () => reject(new Error("Failed to load Google Maps"));
      document.head.appendChild(script);
    });

    return window.google?.maps || null;
  })();

  return state.googleMapsPromise;
};

const destroyMap = () => {
  if (state.mapProvider === "google") {
    state.mapInfoWindow = null;
  } else if (state.map?.remove) {
    state.map.remove();
  }

  state.map = null;
  state.mapProvider = "";
  state.mapInitialized = false;
};

const clearMapMarkers = () => {
  state.mapMarkers.forEach((overlay) => {
    if (!overlay) {
      return;
    }

    if (state.mapProvider === "google" && overlay.setMap) {
      overlay.setMap(null);
      return;
    }

    if (overlay.remove) {
      overlay.remove();
      return;
    }

    if (overlay.setMap) {
      overlay.setMap(null);
    }
  });

  state.mapMarkers = [];
};

const extendMapBounds = (bounds, overlayBounds) => {
  if (!bounds || !overlayBounds) {
    return;
  }

  if (state.mapProvider === "google" && bounds.union) {
    bounds.union(overlayBounds);
    return;
  }

  if (bounds.extend) {
    bounds.extend(overlayBounds);
  }
};

const fitMapToBounds = (bounds, centerLat, centerLng) => {
  if (!state.map) {
    return;
  }

  if (state.mapProvider === "google") {
    if (bounds && !bounds.isEmpty()) {
      state.map.fitBounds(bounds, 50);
      return;
    }

    if (Number.isFinite(centerLat) && Number.isFinite(centerLng)) {
      state.map.setCenter({ lat: centerLat, lng: centerLng });
      state.map.setZoom(14);
    }
    return;
  }

  if (bounds && bounds.isValid && bounds.isValid()) {
    state.map.fitBounds(bounds, { padding: [50, 50] });
    return;
  }

  if (Number.isFinite(centerLat) && Number.isFinite(centerLng)) {
    state.map.setView([centerLat, centerLng], 14);
  }
};

const createMapCircle = ({ centerLat, centerLng, radiusMeters, color, isSelected, popupHtml }) => {
  if (state.mapProvider === "google" && window.google?.maps) {
    const circle = new google.maps.Circle({
      map: state.map,
      center: { lat: centerLat, lng: centerLng },
      radius: radiusMeters,
      strokeColor: color,
      strokeOpacity: isSelected ? 1 : 0.7,
      strokeWeight: isSelected ? 4 : 2,
      fillColor: color,
      fillOpacity: isSelected ? 0.25 : 0.08,
      clickable: true,
    });

    const openInfoWindow = () => {
      if (!state.mapInfoWindow) {
        state.mapInfoWindow = new google.maps.InfoWindow();
      }

      state.mapInfoWindow.setContent(popupHtml);
      state.mapInfoWindow.setPosition(circle.getCenter());
      state.mapInfoWindow.open({ map: state.map });
    };

    circle.addListener("click", openInfoWindow);
    if (isSelected) {
      openInfoWindow();
    }

    return { overlay: circle, bounds: circle.getBounds() };
  }

  const circle = L.circle([centerLat, centerLng], {
    radius: radiusMeters,
    color,
    weight: isSelected ? 4 : 2,
    opacity: isSelected ? 1 : 0.7,
    fillColor: color,
    fillOpacity: isSelected ? 0.25 : 0.08,
  }).addTo(state.map);

  circle.bindPopup(popupHtml);
  if (isSelected) {
    circle.openPopup();
  }

  return { overlay: circle, bounds: circle.getBounds() };
};

// Initialize map with Google Maps when an API key is available, otherwise fall back to Leaflet.
const initMap = async () => {
  destroyMap();

  const mapEl = document.getElementById("map-container");
  if (mapEl) {
    mapEl.innerHTML = "";
  }

  const googleMaps = await loadGoogleMapsApi();
  if (googleMaps) {
    state.mapProvider = "google";
    state.map = new googleMaps.Map(mapEl, {
      center: { lat: 20.5937, lng: 78.9629 },
      zoom: 5,
      mapTypeControl: false,
      streetViewControl: false,
      fullscreenControl: true,
      clickableIcons: false,
      gestureHandling: "greedy",
    });
    state.mapInfoWindow = new googleMaps.InfoWindow();
  } else {
    state.mapProvider = "leaflet";
    state.map = L.map("map-container", {
      attributionControl: false,
      zoomAnimation: true,
      fadeAnimation: false,
    }).setView([20.5937, 78.9629], 5);

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "© OpenStreetMap contributors",
      maxZoom: 19,
      maxNativeZoom: 19,
      crossOrigin: true,
    }).addTo(state.map);
  }

  state.mapMarkers = [];
  state.mapInitialized = true;
  return state.map;
};

// Get color based on property type
const getPropertyColor = (propertyType) => {
  const colorMap = {
    residential: "#8b5cf6",    // Purple
    commercial: "#f59e0b",     // Amber
    agriculture: "#10b981",    // Emerald
    land: "#3b82f6",           // Blue
    other: "#6b7280",          // Gray
  };
  return colorMap[propertyType?.toLowerCase()] || "#6b7280";
};

// Get search radius in meters based on property type and listing subtype text
const getLocationRadius = (listing) => {
  const propertyType = String(listing?.property_type || "other").toLowerCase();
  const commercialSubtype = String(listing?.commercial_property_type || "").toLowerCase();
  const searchableText = [
    listing?.title,
    listing?.description,
    listing?.property_type_other,
    listing?.address_line,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();

  const radiusMap = {
    residential: 125,
    agriculture: 450,
    commercial: commercialSubtype.includes("plot") || searchableText.includes("plot") || searchableText.includes("site") ? 200 : 150,
    land: 400,
    other: 300,
  };

  return radiusMap[propertyType] || 300;
};

// Load listings on map with viewport-based rendering for performance
const loadMapForListing = async (listingId) => {
  try {
    // Initialize map if not exists
    if (!state.map) {
      await initMap();
    }
    
    // Show loading indicator
    const info = document.getElementById("map-info");
    if (info) {
      info.textContent = "Loading map...";
    }
    
    // Clear existing markers and circles
    clearMapMarkers();
    
    // Use cached listings if available, otherwise fetch
    let listings = state.cachedListings && state.cachedListings.length > 0 
      ? state.cachedListings 
      : [];
    
    // If no cached listings, try to fetch
    if (listings.length === 0) {
      try {
        const data = await api("/api/listings?limit=1000"); // Fetch more listings but with limit
        listings = data.listings || [];
        state.cachedListings = listings;
      } catch (apiError) {
        // Fallback to public listings JSON if API fails (no auth)
        const response = await fetch("/listings-test.json");
        if (response.ok) {
          const data = await response.json();
          listings = data.listings || [];
          state.cachedListings = listings;
        } else {
          throw new Error("Could not load listings");
        }
      }
    }
    
    // Find the selected listing
    const selectedListing = listings.find((l) => l.id === listingId);
    if (!selectedListing) {
      el.authStatus.textContent = "Listing not found.";
      if (info) info.textContent = "Listing not found";
      return;
    }
    
    // Filter listings to only show nearby ones (within 100km of selected)
    // and the selected listing
    const selectedLat = Number(selectedListing.latitude);
    const selectedLng = Number(selectedListing.longitude);
    const maxDistanceKm = 100;
    
    const getNearbyListings = (listings, centerLat, centerLng, radiusKm = 100) => {
      // Simple distance check: approx 111 km per degree
      const latDelta = radiusKm / 111;
      const lngDelta = radiusKm / (111 * Math.cos(centerLat * Math.PI / 180));
      
      return listings.filter(l => {
        const lat = Number(l.latitude);
        const lng = Number(l.longitude);
        return Math.abs(lat - centerLat) <= latDelta && Math.abs(lng - centerLng) <= lngDelta;
      });
    };
    
    const nearbyListings = getNearbyListings(listings, selectedLat, selectedLng, maxDistanceKm);
    
    
    // Apply map search filters (location, property type, price) to further narrow results
    const filteredListings = applyMapSearchFilters(nearbyListings);
    state.mapFilteredListings = filteredListings;
    let bounds = state.mapProvider === "google" && window.google?.maps ? new google.maps.LatLngBounds() : L.latLngBounds();
    
    filteredListings.forEach((listing) => {
      const centerLat = Number(listing.latitude);
      const centerLng = Number(listing.longitude);
      const propertyType = listing.property_type || "other";
      const radiusMeters = getLocationRadius(listing);
      const isSelected = listing.id === listingId;
      const baseColor = getPropertyColor(propertyType);
      
      if (!isNaN(centerLat) && !isNaN(centerLng)) {
        const sizeDisplay =
          listing.size_unit && listing.area_of_property
            ? `${listing.area_of_property} ${listing.size_unit}`
            : `${listing.size_sqft || 0} sqft`;
        const priceDisplay = `₹${Number(listing.price || 0).toLocaleString()}`;
        const typeDisplay = listing.property_type || "N/A";
        const rangeText = `${radiusMeters}m radius`;

        // Prepare address / locality display (street name, ward/sector if available)
        const cityText = listing.city ? String(listing.city) : "";
        const addressLine = listing.address_line || listing.location_text || "";

        // Bind popup to the circle with requested details:
        // 1. City + street/ward/sector (address_line)
        // 2. Property type
        // 3. Area of property
        // 4. Price
        const popupHtml = `\
          <strong>${listing.title || "Listing"}</strong><br/>\
          <small>ID: ${listing.id}</small><br/>\
          ${cityText ? `<div><strong>City:</strong> ${cityText}</div>` : ""}\
          ${addressLine ? `<div><strong>Address:</strong> ${addressLine}</div>` : ""}\
          <div><strong>Type:</strong> ${typeDisplay}</div>\
          <div><strong>Area:</strong> ${sizeDisplay}</div>\
          <div><strong>Price:</strong> ${priceDisplay}</div>\
          <div style=\"margin-top:6px;font-size:0.9em;color:#666\">Search area: ${rangeText}</div>\
        `;

        const circle = createMapCircle({
          centerLat,
          centerLng,
          radiusMeters,
          color: baseColor,
          isSelected,
          popupHtml,
        });

        state.mapMarkers.push(circle.overlay);
        extendMapBounds(bounds, circle.bounds);
      }
    });
    
    // Fit bounds if we have valid circles
    fitMapToBounds(bounds, Number(selectedListing.latitude), Number(selectedListing.longitude));
    
    // Update info text
    if (info) {
      const radius = getLocationRadius(selectedListing);
      const filterStatus = (state.mapSearchFilters.location || state.mapSearchFilters.propertyType || state.mapSearchFilters.priceRange) 
        ? ` (filtered: ${filteredListings.length}/${nearbyListings.length})`
        : "";
      info.textContent = `Showing ${filteredListings.length} listings${filterStatus} within ${maxDistanceKm}km | Selected: ${selectedListing.title}`;
    }
  } catch (error) {
    el.authStatus.textContent = `Map error: ${error.message}`;
  }
};

el.searchForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  try {
    const form = new FormData(el.searchForm);
    const priceRange = form.get("priceRange");
    const sizeRange = form.get("sizeRange");
    
    const priceObj = getPriceRange(priceRange);
    const sizeObj = getSizeRange(sizeRange);
    
    await loadListings({
      minPrice: priceObj.min,
      maxPrice: priceObj.max,
      minSize: sizeObj.min,
      maxSize: sizeObj.max,
      propertyType: form.get("propertyType"),
      location: form.get("location"),
      page: form.get("page"),
      limit: form.get("limit"),
      onlyVerified: form.get("onlyVerified") === "on",
    });
  } catch (error) {
    el.authStatus.textContent = error.message;
  }
});

el.loadAllBtn.addEventListener("click", () => {
  el.similarResults.innerHTML = "";
  return loadListings({});
});

const loadSavedSearches = async () => {
  if (state.user?.role !== "buyer") {
    return;
  }

  try {
    const data = await api("/api/saved-searches");
    if (!data.searches.length) {
      el.savedSearches.innerHTML = "No saved searches yet.";
      el.savedSearches.dataset.payload = "[]";
      return;
    }

    el.savedSearches.innerHTML = data.searches
      .map(
        (search) => `
          <div class="property-card" data-search-id="${search.id}">
          
          <div class="property-card-content">
            <h3>${search.name}</h3>
            <p><strong>Created:</strong> ${search.createdAt}</p>
            <p><strong>Alerts:</strong> ${search.alertsEnabled ? "Enabled" : "Disabled"}</p>
            <p><strong>Last checked:</strong> ${search.lastCheckedAt || "Never"}</p>
            
          <div class="actions">
            <button type="button" data-action="run-saved">Run Search</button>
            <button type="button" data-action="toggle-alerts">${search.alertsEnabled ? "Disable Alerts" : "Enable Alerts"}</button>
            <button type="button" data-action="delete-saved">Delete</button>
          </div>

          </div>
        </div>
        `
      )
      .join("");

    el.savedSearches.dataset.payload = JSON.stringify(data.searches);
  } catch (error) {
    el.authStatus.textContent = error.message;
  }
};

// Save search button removed - strategy saving feature has been disabled
// el.saveSearchBtn.addEventListener("click", async () => { ... });

el.savedSearches.addEventListener("click", async (event) => {
  const button = event.target.closest("button[data-action]");
  if (!button) {
    return;
  }

  const card = button.closest("[data-search-id]");
  const searchId = card?.getAttribute("data-search-id");
  const payload = el.savedSearches.dataset.payload ? JSON.parse(el.savedSearches.dataset.payload) : [];
  const selected = payload.find((item) => String(item.id) === String(searchId));
  if (!selected) {
    return;
  }

  const action = button.getAttribute("data-action");
  try {
    if (action === "run-saved") {
      await loadListings(selected.query || {});
      el.authStatus.textContent = `Loaded saved search: ${selected.name}`;
    }
    if (action === "toggle-alerts") {
      await api(`/api/saved-searches/${searchId}/alerts`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled: !selected.alertsEnabled }),
      });
      el.authStatus.textContent = `Alerts ${selected.alertsEnabled ? "disabled" : "enabled"} for ${selected.name}.`;
      loadSavedSearches();
    }
    if (action === "delete-saved") {
      await api(`/api/saved-searches/${searchId}`, { method: "DELETE" });
      el.authStatus.textContent = "Saved search deleted.";
      loadSavedSearches();
    }
  } catch (error) {
    el.authStatus.textContent = error.message;
  }
});

el.checkAlertsBtn.addEventListener("click", async () => {
  try {
    const result = await api("/api/saved-searches/alerts");

    if (!result.alerts.length) {
      el.savedSearchAlerts.innerHTML = "No enabled saved searches found for alerts.";
      return;
    }

    if (!result.totalMatches) {
      el.savedSearchAlerts.innerHTML = "No new matches since last check.";
      loadSavedSearches();
      return;
    }

    el.savedSearchAlerts.innerHTML = result.alerts
      .filter((alert) => alert.newMatches > 0)
      .map(
        (alert) => `
          <div class="property-card" data-id="${item.id}">
          
          <div class="property-card-content">
            <h3>${alert.searchName}</h3>
            <p><strong>New matches:</strong> ${alert.newMatches}</p>
            ${alert.matches
              .map(
                (item) => `
                  <div class="property-card">
                    <p><strong>${item.title}</strong></p>
                    <p>${item.locationRange?.displayText || "Approximate area"} (${Number(item.locationRange?.radiusKm || 0).toFixed(1)} km)</p>
                    <p>${Number(item.price).toLocaleString()} | ROI ${Number(item.analytics.projectedRoiPercent5Years).toFixed(2)}%</p>
          </div>
        </div>
                `
              )
              .join("")}
          </div>
        `
      )
      .join("");

    loadSavedSearches();
    el.authStatus.textContent = `Found ${result.totalMatches} new matches across saved searches.`;
  } catch (error) {
    el.authStatus.textContent = error.message;
  }
});

el.buyerResults.addEventListener("click", async (event) => {
  const mapBtn = event.target.closest("button.open-map-popup");
  if (mapBtn) {
    const card = mapBtn.closest(".property-card");
    const listingId = Number(mapBtn.getAttribute("data-id") || card?.getAttribute("data-id"));
    if (listingId) {
      await loadMapForListing(listingId);
      switchBuyerTab("map");
    }
    return;
  }

  const interestBtn = event.target.closest("button.show-interest");
  if (interestBtn) {
    state.pendingInterestListingId = Number(interestBtn.getAttribute("data-id"));
    state.pendingInterestTitle = interestBtn.getAttribute("data-title") || "this listing";
    el.buyerInterestBox.classList.add("active"); el.buyerInterestBox.classList.remove("hidden");
    el.interestTarget.textContent = `Listing: ${state.pendingInterestTitle}`;
    el.interestMessage.value = "I am interested in this property. Please contact me.";
    return;
  }

  const button = event.target.closest("button.find-similar");
  if (!button) {
    return;
  }

  const listingId = button.getAttribute("data-id");
  if (!listingId) {
    return;
  }

  try {
    const data = await api(`/api/listings/${listingId}/similar`);
    if (!data.listings.length) {
      el.similarResults.innerHTML = "No similar properties found.";
      return;
    }

    el.similarResults.innerHTML = data.listings
      .map(
        (item) => `
          <div class="property-card">
          
          <div class="property-card-content">
            <h3>${item.title}</h3>
            <p>${item.locationRange?.displayText || "Approximate area"} (${Number(item.locationRange?.radiusKm || 0).toFixed(1)} km)</p>
            <p class="price">Price: ${Number(item.price).toLocaleString()} | <strong>Size:</strong> ${item.sizeSqFt} sq ft</p>
            <p><strong>ROI 5Y:</strong> ${Number(item.analytics.projectedRoiPercent5Years).toFixed(2)}%</p>
            
          <div class="actions">
            <button type="button" class="open-map-popup" data-id="${item.id}" data-map-url="${item.locationRange?.mapPopupUrl || ""}">Open Map Range</button>
          </div>

          </div>
        </div>
        `
      )
      .join("");
  } catch (error) {
    el.authStatus.textContent = error.message;
  }
});

el.similarResults?.addEventListener("click", async (event) => {
  const mapBtn = event.target.closest("button.open-map-popup");
  if (mapBtn) {
    const card = mapBtn.closest(".property-card");
    const listingId = Number(mapBtn.getAttribute("data-id") || card?.getAttribute("data-id"));
    if (listingId) {
      await loadMapForListing(listingId);
      switchBuyerTab("map");
    }
    return;
  }
});

el.interestCancelBtn?.addEventListener("click", () => {
  state.pendingInterestListingId = null;
  state.pendingInterestTitle = "";
  el.buyerInterestBox.classList.remove("active"); el.buyerInterestBox.classList.add("hidden");
});

el.interestSubmitBtn?.addEventListener("click", async () => {
  try {
    if (!state.pendingInterestListingId) {
      el.authStatus.textContent = "Choose a listing first.";
      return;
    }

    await api(`/api/listings/${state.pendingInterestListingId}/inquiries`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: el.interestMessage.value || "" }),
    });

    el.authStatus.textContent = "Interest submitted. Admin will contact you.";
    state.pendingInterestListingId = null;
    state.pendingInterestTitle = "";
    el.buyerInterestBox.classList.add("hidden");
  } catch (error) {
    el.authStatus.textContent = error.message;
  }
});

const loadAdminInquiries = async (status = "new") => {
  const data = await api(`/api/admin/inquiries?status=${encodeURIComponent(status)}`);
  if (!data.inquiries.length) {
    el.adminInquiries.innerHTML = "No buyer inquiries found.";
    return;
  }

  el.adminInquiries.innerHTML = data.inquiries
    .map(
      (inquiry) => `
        <div class="property-card" data-inquiry-id="${inquiry.id}">
          
          <div class="property-card-content">
            <h3>${inquiry.listing_title}</h3>
          <p><strong>Buyer:</strong> ${inquiry.buyer_name}</p>
          <p><strong>Contact:</strong> ${inquiry.buyer_mobile || "N/A"} | ${inquiry.buyer_email}</p>
          <p><strong>Approx Area:</strong> ${[inquiry.city, inquiry.district, inquiry.state].filter(Boolean).join(", ") || "N/A"}</p>
          <p><strong>Budget Context:</strong> ${Number(inquiry.price || 0).toLocaleString()} | ${Number(inquiry.size_sqft || 0).toLocaleString()} sq ft</p>
          <p><strong>Status:</strong> ${inquiry.status}</p>
          <p><strong>Buyer Message:</strong> ${inquiry.message || "No message"}</p>
          <textarea class="admin-notes" placeholder="Admin notes">${inquiry.admin_notes || ""}</textarea>
          <div class="admin-actions">
            
          <div class="actions">
            <button type="button" data-action="mark-contacted">Mark Contacted</button>
            <button type="button" data-action="mark-closed">Mark Closed</button>
          </div>

          </div>
        </div>
        </div>
      `
    )
    .join("");
};

el.loadAdminInquiriesBtn?.addEventListener("click", async () => {
  try {
    await loadAdminInquiries("new");
  } catch (error) {
    el.authStatus.textContent = error.message;
  }
});

el.adminInquiries?.addEventListener("click", async (event) => {
  const button = event.target.closest("button[data-action]");
  if (!button) {
    return;
  }

  const card = button.closest(".property-card");
  const inquiryId = card?.getAttribute("data-inquiry-id");
  const notes = card?.querySelector(".admin-notes")?.value || "";
  const action = button.getAttribute("data-action");
  const nextStatus = action === "mark-contacted" ? "contacted" : action === "mark-closed" ? "closed" : "new";

  try {
    await api(`/api/admin/inquiries/${inquiryId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: nextStatus, adminNotes: notes }),
    });

    el.authStatus.textContent = `Inquiry ${inquiryId} updated to ${nextStatus}.`;
    await loadAdminInquiries("new");
  } catch (error) {
    el.authStatus.textContent = error.message;
  }
});

const loadAdminListings = async (status) => {
  const data = await api(`/api/admin/listings/review?status=${encodeURIComponent(status)}`);

  if (!data.listings.length) {
    el.adminResults.innerHTML = "No listings found for selected status.";
    return;
  }

  el.adminResults.innerHTML = data.listings
    .map(
      (listing) => `
        <div class="property-card" data-id="${listing.id}">
          
          <div class="property-card-content">
            <h3>${listing.title}</h3>
          <p><strong>Seller:</strong> ${listing.seller_name} | <strong>Status:</strong> ${listing.verification_status}</p>
          <p><strong>Location:</strong> ${listing.location_text} | ${listing.address_line}</p>
          <p class="price">Price: ${Number(listing.price).toLocaleString()} | <strong>Size:</strong> ${listing.size_sqft} sq ft</p>
          <p><strong>Verification score:</strong> ${Number(listing.verification_score).toFixed(1)} | <strong>Docs:</strong> ${listing.document_count}</p>
          <textarea class="admin-notes" placeholder="Review notes">${listing.review_notes || ""}</textarea>
          <div class="admin-actions">
            
          <div class="actions">
            <button type="button" data-action="approve">Approve</button>
            <button type="button" data-action="reject">Reject</button>
          </div>

          </div>
        </div>
        </div>
      `
    )
    .join("");
};

el.adminFilterForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  try {
    const form = new FormData(el.adminFilterForm);
    await loadAdminListings(form.get("status") || "needs_review");
  } catch (error) {
    el.authStatus.textContent = error.message;
  }
});

el.adminResults.addEventListener("click", async (event) => {
  const button = event.target.closest("button[data-action]");
  if (!button) {
    return;
  }

  const card = button.closest(".property-card");
  const listingId = card?.getAttribute("data-id");
  const notes = card?.querySelector(".admin-notes")?.value || "";
  const action = button.getAttribute("data-action");

  if (!listingId || !action) {
    return;
  }

  try {
    await api(`/api/admin/listings/${listingId}/review`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ decision: action, notes }),
    });
    el.authStatus.textContent = `Listing ${listingId} marked as ${action === "approve" ? "verified" : "rejected"}.`;
    const form = new FormData(el.adminFilterForm);
    await loadAdminListings(form.get("status") || "needs_review");
  } catch (error) {
    el.authStatus.textContent = error.message;
  }
});

const loadCompliance = async () => {
  try {
    const rules = await api("/api/compliance");
    el.compliance.innerHTML = `
      <p><strong>Legal:</strong> ${rules.legal.join(" ")}</p>
      <p><strong>Tax:</strong> ${rules.tax.join(" ")}</p>
      <p><strong>Data Protection:</strong> ${rules.privacy.join(" ")}</p>
    `;
  } catch (_error) {
    el.compliance.textContent = "Could not load compliance guidance.";
  }
};

loadCompliance();


// Buyer Section Tabs Logic
const switchBuyerTab = (activeTab) => {
  [el.btnTabSearch, el.btnTabMap, el.btnTabAlerts].forEach(btn => btn?.classList.remove("active"));
  
  if (el.searchForm) el.searchForm.classList.add("hidden");
  if (el.buyerResultsContainer) el.buyerResultsContainer.classList.add("hidden");
  if (el.mapViewContainer) el.mapViewContainer.classList.add("hidden");
  if (el.alertsContainer) el.alertsContainer.classList.add("hidden");
  if (el.similarResultsContainer) el.similarResultsContainer.classList.add("hidden");
  if (el.searchMeta) el.searchMeta.classList.add("hidden");
  
  if (activeTab === 'search') {
    if (el.btnTabSearch) el.btnTabSearch.classList.add("active");
    if (el.searchForm) el.searchForm.classList.remove("hidden");
    if (el.buyerResultsContainer) el.buyerResultsContainer.classList.remove("hidden");
    if (el.similarResultsContainer) el.similarResultsContainer.classList.remove("hidden");
    if (el.searchMeta) el.searchMeta.classList.remove("hidden");
  } else if (activeTab === 'map') {
    if (el.btnTabMap) el.btnTabMap.classList.add("active");
    if (el.mapViewContainer) el.mapViewContainer.classList.remove("hidden");
  } else if (activeTab === 'alerts') {
    if (el.btnTabAlerts) el.btnTabAlerts.classList.add("active");
    if (el.alertsContainer) el.alertsContainer.classList.remove("hidden");
  }
};

el.btnTabSearch?.addEventListener("click", () => switchBuyerTab('search'));
el.btnTabMap?.addEventListener("click", () => switchBuyerTab('map'));
el.btnTabAlerts?.addEventListener("click", () => switchBuyerTab('alerts'));
// Map search filter button listener
el.mapSearchBtn?.addEventListener("click", async () => {
  if (!state.pendingInterestListingId && state.mapFilteredListings.length > 0) {
    // Get filters from form
    state.mapSearchFilters.location = el.mapSearchLocation?.value || "";
    state.mapSearchFilters.propertyType = el.mapSearchProperty?.value || "";
    state.mapSearchFilters.priceRange = el.mapSearchPrice?.value || "";
    
    // Get selected listing ID from filtered results or use first
    const selectedListing = state.mapFilteredListings[0];
    if (selectedListing) {
      // Reload map with current filters applied
      await loadMapForListing(selectedListing.id);
    }
  } else if (state.pendingInterestListingId) {
    // If a listing is already selected, reload with new filters
    state.mapSearchFilters.location = el.mapSearchLocation?.value || "";
    state.mapSearchFilters.propertyType = el.mapSearchProperty?.value || "";
    state.mapSearchFilters.priceRange = el.mapSearchPrice?.value || "";
    await loadMapForListing(state.pendingInterestListingId);
  }
});


// Modals logic updates
const showModal = (overlay) => {
  if(overlay) overlay.classList.add("active");
};
const hideModal = (overlay) => {
  if(overlay) overlay.classList.remove("active");
};
