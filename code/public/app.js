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
};

const normalizeText = (value) => String(value || "").trim();

const applyCustomPropertyTypeVisibility = () => {
  const propertyType = el.listingForm?.elements?.propertyType?.value;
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
    el.buyerSection.classList.add("hidden");
    el.adminSection.classList.add("hidden");
    loadMyListings();
  } else if (state.user?.role === "buyer") {
    el.buyerSection.classList.remove("hidden");
    el.sellerSection.classList.add("hidden");
    el.adminSection.classList.add("hidden");
    loadListings({});
    loadSavedSearches();
    el.savedSearchAlerts.innerHTML = "Click 'Check Alerts' to fetch new matches.";
  } else if (state.user?.role === "admin") {
    el.adminSection.classList.remove("hidden");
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
    if (propertyType === "other" && !normalizeText(form.get("customPropertyType"))) {
      el.authStatus.textContent = "Please write the property type when selecting Other.";
      return;
    }

    form.set("stampDutyPaid", form.get("stampDutyPaid") === "on" ? "true" : "false");

    const result = await api("/api/listings", {
      method: "POST",
      body: form,
    });

    el.authStatus.textContent = `Listing uploaded. Verification status: ${result.verification.verified ? "verified" : "needs_review"}`;
    el.listingForm.reset();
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
          <h3>${listing.title}</h3>
          <p><strong>Owner:</strong> ${listing.owner_name || "N/A"}</p>
          <p><strong>Category:</strong> ${String(listing.property_type || "residential").toUpperCase()}${listing.property_type === "other" && listing.property_type_other ? ` (${listing.property_type_other})` : ""}</p>
          <p><strong>Location:</strong> ${[listing.city, listing.district, listing.state].filter(Boolean).join(", ") || "N/A"}</p>
          <p><strong>Price:</strong> ${Number(listing.price).toLocaleString()} | <strong>Area:</strong> ${listing.area_of_property || listing.size_sqft} ${listing.size_unit || "sqft"}</p>
          <p><strong>Location Link:</strong> ${listing.location_link || "N/A"}</p>
          <p><strong>Verification:</strong> ${listing.verification_status} (${Number(listing.verification_score).toFixed(1)})</p>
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
            <h3>${listing.title}</h3>
            <p><strong>Decision:</strong> ${listing.verification_status}</p>
            <p><strong>Reviewed by:</strong> ${listing.reviewer_name || "Admin"}</p>
            <p><strong>Reviewed at:</strong> ${listing.reviewed_at}</p>
            <p><strong>Notes:</strong> ${listing.review_notes || "No notes provided."}</p>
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
        <div class="property-card">
          ${item.coverImage ? `<img src="${item.coverImage}" alt="${item.title}" />` : ""}
          <h3>${item.title}</h3>
          <p><strong>Category:</strong> ${String(item.propertyType || "residential").toUpperCase()}${item.propertyType === "other" && item.propertyTypeOther ? ` (${item.propertyTypeOther})` : ""}</p>
          <p><strong>Location Range:</strong> ${item.locationRange?.displayText || "Approximate area"} (${Number(item.locationRange?.radiusKm || 0).toFixed(1)} km)</p>
          <p><strong>Price:</strong> ${Number(item.price).toLocaleString()} | <strong>Size:</strong> ${item.sizeSqFt} sq ft</p>
          <p><strong>Unit Price:</strong> ${Number(analytics.pricePerUnitArea).toFixed(2)}</p>
          <p><strong>Projected 5Y Profit:</strong> ${Number(analytics.projectedProfit5Years).toLocaleString()}</p>
          <p><strong>Projected 5Y ROI:</strong> ${Number(analytics.projectedRoiPercent5Years).toFixed(2)}%</p>
          <p><strong>Verification:</strong> ${item.verificationStatus} (${Number(item.verificationScore).toFixed(1)})</p>
          <button type="button" class="find-similar" data-id="${item.id}">Find Similar</button>
          <button type="button" class="open-map-popup" data-map-url="${item.locationRange?.mapPopupUrl || ""}">Open Map Range</button>
          <button type="button" class="show-interest" data-id="${item.id}" data-title="${String(item.title || "").replace(/"/g, "&quot;")}">I am Interested</button>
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
  await renderListings(data.listings);
  if (data.pagination) {
    el.searchMeta.textContent = `Showing up to ${data.pagination.limit} per page | Page ${data.pagination.page} | Total matches ${data.pagination.total}`;
  } else {
    el.searchMeta.textContent = "";
  }
};

el.searchForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  try {
    const form = new FormData(el.searchForm);
    await loadListings({
      minPrice: form.get("minPrice"),
      maxPrice: form.get("maxPrice"),
      minSize: form.get("minSize"),
      maxSize: form.get("maxSize"),
      minRoi: form.get("minRoi"),
      propertyType: form.get("propertyType"),
      location: form.get("location"),
      latitude: form.get("latitude"),
      longitude: form.get("longitude"),
      radiusKm: form.get("radiusKm"),
      sortBy: form.get("sortBy"),
      sortOrder: form.get("sortOrder"),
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
            <h3>${search.name}</h3>
            <p><strong>Created:</strong> ${search.createdAt}</p>
            <p><strong>Alerts:</strong> ${search.alertsEnabled ? "Enabled" : "Disabled"}</p>
            <p><strong>Last checked:</strong> ${search.lastCheckedAt || "Never"}</p>
            <button type="button" data-action="run-saved">Run Search</button>
            <button type="button" data-action="toggle-alerts">${search.alertsEnabled ? "Disable Alerts" : "Enable Alerts"}</button>
            <button type="button" data-action="delete-saved">Delete</button>
          </div>
        `
      )
      .join("");

    el.savedSearches.dataset.payload = JSON.stringify(data.searches);
  } catch (error) {
    el.authStatus.textContent = error.message;
  }
};

el.saveSearchBtn.addEventListener("click", async () => {
  try {
    const name = (el.savedSearchName.value || "").trim();
    if (!name) {
      el.authStatus.textContent = "Enter a name for saved search.";
      return;
    }

    await api("/api/saved-searches", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, query: state.lastBuyerQuery || {} }),
    });

    el.savedSearchName.value = "";
    el.authStatus.textContent = "Search saved.";
    loadSavedSearches();
  } catch (error) {
    el.authStatus.textContent = error.message;
  }
});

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
          <div class="property-card">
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
    const mapUrl = mapBtn.getAttribute("data-map-url");
    if (mapUrl) {
      window.open(mapUrl, "_blank", "noopener,noreferrer,width=980,height=720");
    }
    return;
  }

  const interestBtn = event.target.closest("button.show-interest");
  if (interestBtn) {
    state.pendingInterestListingId = Number(interestBtn.getAttribute("data-id"));
    state.pendingInterestTitle = interestBtn.getAttribute("data-title") || "this listing";
    el.buyerInterestBox.classList.remove("hidden");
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
            <h3>${item.title}</h3>
            <p>${item.locationRange?.displayText || "Approximate area"} (${Number(item.locationRange?.radiusKm || 0).toFixed(1)} km)</p>
            <p><strong>Price:</strong> ${Number(item.price).toLocaleString()} | <strong>Size:</strong> ${item.sizeSqFt} sq ft</p>
            <p><strong>ROI 5Y:</strong> ${Number(item.analytics.projectedRoiPercent5Years).toFixed(2)}%</p>
            <button type="button" class="open-map-popup" data-map-url="${item.locationRange?.mapPopupUrl || ""}">Open Map Range</button>
          </div>
        `
      )
      .join("");
  } catch (error) {
    el.authStatus.textContent = error.message;
  }
});

el.similarResults?.addEventListener("click", (event) => {
  const mapBtn = event.target.closest("button.open-map-popup");
  if (!mapBtn) {
    return;
  }

  const mapUrl = mapBtn.getAttribute("data-map-url");
  if (mapUrl) {
    window.open(mapUrl, "_blank", "noopener,noreferrer,width=980,height=720");
  }
});

el.interestCancelBtn?.addEventListener("click", () => {
  state.pendingInterestListingId = null;
  state.pendingInterestTitle = "";
  el.buyerInterestBox.classList.add("hidden");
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
          <h3>${inquiry.listing_title}</h3>
          <p><strong>Buyer:</strong> ${inquiry.buyer_name}</p>
          <p><strong>Contact:</strong> ${inquiry.buyer_mobile || "N/A"} | ${inquiry.buyer_email}</p>
          <p><strong>Approx Area:</strong> ${[inquiry.city, inquiry.district, inquiry.state].filter(Boolean).join(", ") || "N/A"}</p>
          <p><strong>Budget Context:</strong> ${Number(inquiry.price || 0).toLocaleString()} | ${Number(inquiry.size_sqft || 0).toLocaleString()} sq ft</p>
          <p><strong>Status:</strong> ${inquiry.status}</p>
          <p><strong>Buyer Message:</strong> ${inquiry.message || "No message"}</p>
          <textarea class="admin-notes" placeholder="Admin notes">${inquiry.admin_notes || ""}</textarea>
          <div class="admin-actions">
            <button type="button" data-action="mark-contacted">Mark Contacted</button>
            <button type="button" data-action="mark-closed">Mark Closed</button>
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
          <h3>${listing.title}</h3>
          <p><strong>Seller:</strong> ${listing.seller_name} | <strong>Status:</strong> ${listing.verification_status}</p>
          <p><strong>Location:</strong> ${listing.location_text} | ${listing.address_line}</p>
          <p><strong>Price:</strong> ${Number(listing.price).toLocaleString()} | <strong>Size:</strong> ${listing.size_sqft} sq ft</p>
          <p><strong>Verification score:</strong> ${Number(listing.verification_score).toFixed(1)} | <strong>Docs:</strong> ${listing.document_count}</p>
          <textarea class="admin-notes" placeholder="Review notes">${listing.review_notes || ""}</textarea>
          <div class="admin-actions">
            <button type="button" data-action="approve">Approve</button>
            <button type="button" data-action="reject">Reject</button>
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
