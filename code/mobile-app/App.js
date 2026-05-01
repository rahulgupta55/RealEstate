import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Linking,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { StatusBar } from "expo-status-bar";
import AsyncStorage from "@react-native-async-storage/async-storage";

const STORAGE_KEY = "realestate_mobile_session_v1";
const DEFAULT_API_URL = "http://10.0.2.2:4000";

const cardStyles = {
  backgroundColor: "#ffffff",
  borderRadius: 12,
  borderWidth: 1,
  borderColor: "#dbe3ec",
  padding: 12,
  marginBottom: 10,
};

const roleButtons = [
  { label: "Buyer", value: "buyer" },
  { label: "Seller", value: "seller" },
];

const propertySectionButtons = [
  { label: "All", value: "" },
  { label: "House", value: "house" },
  { label: "Shop", value: "shop" },
  { label: "Land", value: "land" },
];

export default function App() {
  const [apiUrl, setApiUrl] = useState(DEFAULT_API_URL);
  const [authMode, setAuthMode] = useState("login");
  const [loading, setLoading] = useState(false);
  const [token, setToken] = useState(null);
  const [user, setUser] = useState(null);

  const [registerForm, setRegisterForm] = useState({
    fullName: "",
    email: "",
    mobileNumber: "",
    password: "",
    referralCode: "",
    role: "buyer",
  });
  const [loginForm, setLoginForm] = useState({ identifier: "", password: "", otp: "" });
  const [loginOtpState, setLoginOtpState] = useState({ pending: false, channel: "", destination: "", devOtp: "" });

  const [search, setSearch] = useState({
    priceRange: "",
    sizeRange: "",
    sizeUnit: "sqft",
    propertyType: "",
    location: "",
    onlyVerified: false,
  });
  const [listings, setListings] = useState([]);
  const [similarListings, setSimilarListings] = useState([]);
  const [savedSearches, setSavedSearches] = useState([]);
  const [alerts, setAlerts] = useState([]);
  const [searchName, setSearchName] = useState("");
  const [referralInfo, setReferralInfo] = useState({ referralCode: "", referralCount: 0, referredByUserId: null });
  const [applyReferralInput, setApplyReferralInput] = useState("");

  const [sellerListings, setSellerListings] = useState([]);

  const [adminStatus, setAdminStatus] = useState("needs_review");
  const [adminListings, setAdminListings] = useState([]);
  const [adminNotes, setAdminNotes] = useState({});
  const [adminInquiries, setAdminInquiries] = useState([]);

  const authHeader = useMemo(() => (token ? { Authorization: `Bearer ${token}` } : {}), [token]);

  const api = async (path, options = {}) => {
    const response = await fetch(`${apiUrl}${path}`, {
      ...options,
      headers: {
        ...(options.headers || {}),
        ...authHeader,
      },
    });

    let data = {};
    try {
      data = await response.json();
    } catch (_error) {
      data = {};
    }

    if (!response.ok) {
      throw new Error(data.error || "Request failed");
    }

    return data;
  };

  const showError = (error) => Alert.alert("Error", error.message || "Something went wrong");

  useEffect(() => {
    const hydrate = async () => {
      try {
        const raw = await AsyncStorage.getItem(STORAGE_KEY);
        if (!raw) {
          return;
        }
        const parsed = JSON.parse(raw);
        if (parsed?.token && parsed?.user && parsed?.apiUrl) {
          setToken(parsed.token);
          setUser(parsed.user);
          setApiUrl(parsed.apiUrl);
        }
      } catch (_error) {
        // Ignore corrupted local cache
      }
    };

    hydrate();
  }, []);

  useEffect(() => {
    const persist = async () => {
      if (!token || !user) {
        await AsyncStorage.removeItem(STORAGE_KEY);
        return;
      }
      await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify({ token, user, apiUrl }));
    };

    persist();
  }, [token, user, apiUrl]);

  const onRegister = async () => {
    try {
      setLoading(true);
      const result = await api("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...registerForm,
          acceptedTerms: true,
          acceptedPrivacy: true,
        }),
      });
      setToken(result.token);
      setUser(result.user);
    } catch (error) {
      showError(error);
    } finally {
      setLoading(false);
    }
  };

  const onLogin = async () => {
    try {
      setLoading(true);
      if (!loginOtpState.pending) {
        const result = await api("/api/auth/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            identifier: loginForm.identifier,
            password: loginForm.password,
          }),
        });

        if (result?.otpRequired) {
          setLoginOtpState({
            pending: true,
            channel: result.channel || "",
            destination: result.destination || "",
            devOtp: result.devOtp || "",
          });
          Alert.alert("OTP Sent", `Enter OTP sent to ${result.destination || "your account"}.`);
          return;
        }
      } else {
        const result = await api("/api/auth/login/verify-otp", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            identifier: loginForm.identifier,
            otp: loginForm.otp,
          }),
        });
        setToken(result.token);
        setUser(result.user);
        setLoginOtpState({ pending: false, channel: "", destination: "", devOtp: "" });
        setLoginForm({ identifier: "", password: "", otp: "" });
      }
    } catch (error) {
      showError(error);
    } finally {
      setLoading(false);
    }
  };

  const logout = async () => {
    setToken(null);
    setUser(null);
    setListings([]);
    setSimilarListings([]);
    setSavedSearches([]);
    setAlerts([]);
    setSellerListings([]);
    setAdminListings([]);
    setAdminNotes({});
    setAdminInquiries([]);
    setReferralInfo({ referralCode: "", referralCount: 0, referredByUserId: null });
    setApplyReferralInput("");
    await AsyncStorage.removeItem(STORAGE_KEY);
  };

  const loadReferralInfo = async () => {
    try {
      const data = await api("/api/referral/me");
      setReferralInfo(data || { referralCode: "", referralCount: 0, referredByUserId: null });
    } catch (error) {
      showError(error);
    }
  };

  const applyReferralCode = async () => {
    if (!applyReferralInput.trim()) {
      Alert.alert("Validation", "Enter a referral code.");
      return;
    }

    try {
      await api("/api/referral/apply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ referralCode: applyReferralInput.trim() }),
      });
      setApplyReferralInput("");
      await loadReferralInfo();
      Alert.alert("Success", "Referral code applied.");
    } catch (error) {
      showError(error);
    }
  };

  const loadBuyerListings = async (query = search) => {
    try {
      setLoading(true);
      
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

      const priceObj = getPriceRange(query.priceRange);
      const sizeObj = getSizeRange(query.sizeRange);

      const params = new URLSearchParams();
      
      // Add price range
      if (priceObj.min !== null) params.set("minPrice", String(priceObj.min));
      if (priceObj.max !== null) params.set("maxPrice", String(priceObj.max));
      
      // Add size range
      if (sizeObj.min !== null) params.set("minSize", String(sizeObj.min));
      if (sizeObj.max !== null) params.set("maxSize", String(sizeObj.max));
      
      // Add other fields
      Object.entries(query).forEach(([key, value]) => {
        if ((key === "priceRange" || key === "sizeRange" || key === "sizeUnit") && value) {
          // Skip range fields, already handled
        } else if (value !== "" && value !== undefined && value !== null) {
          params.set(key, String(value));
        }
      });

      const data = await api(`/api/listings?${params.toString()}`);
      setListings(data.listings || []);
    } catch (error) {
      showError(error);
    } finally {
      setLoading(false);
    }
  };

  const loadSimilar = async (listingId) => {
    try {
      setLoading(true);
      const data = await api(`/api/listings/${listingId}/similar`);
      setSimilarListings(data.listings || []);
    } catch (error) {
      showError(error);
    } finally {
      setLoading(false);
    }
  };

  const loadSavedSearches = async () => {
    try {
      const data = await api("/api/saved-searches");
      setSavedSearches(data.searches || []);
    } catch (error) {
      showError(error);
    }
  };

  const saveCurrentSearch = async () => {
    if (!searchName.trim()) {
      Alert.alert("Validation", "Enter a name for saved search.");
      return;
    }
    try {
      await api("/api/saved-searches", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: searchName.trim(), query: search, alertsEnabled: true }),
      });
      setSearchName("");
      await loadSavedSearches();
      Alert.alert("Saved", "Search saved successfully.");
    } catch (error) {
      showError(error);
    }
  };

  const toggleAlert = async (item) => {
    try {
      await api(`/api/saved-searches/${item.id}/alerts`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled: !item.alertsEnabled }),
      });
      await loadSavedSearches();
    } catch (error) {
      showError(error);
    }
  };

  const runSavedSearch = async (item) => {
    setSearch((previous) => ({ ...previous, ...(item.query || {}) }));
    await loadBuyerListings(item.query || {});
  };

  const deleteSavedSearch = async (item) => {
    try {
      await api(`/api/saved-searches/${item.id}`, { method: "DELETE" });
      await loadSavedSearches();
    } catch (error) {
      showError(error);
    }
  };

  const checkAlerts = async () => {
    try {
      setLoading(true);
      const data = await api("/api/saved-searches/alerts");
      setAlerts(data.alerts || []);
      Alert.alert("Alerts", `${data.totalMatches || 0} new matches found.`);
    } catch (error) {
      showError(error);
    } finally {
      setLoading(false);
    }
  };

  const loadSellerListings = async () => {
    try {
      setLoading(true);
      const data = await api("/api/listings/mine");
      setSellerListings(data.listings || []);
    } catch (error) {
      showError(error);
    } finally {
      setLoading(false);
    }
  };

  const loadAdminListings = async (status = adminStatus) => {
    try {
      setLoading(true);
      const data = await api(`/api/admin/listings/review?status=${encodeURIComponent(status)}`);
      setAdminListings(data.listings || []);
    } catch (error) {
      showError(error);
    } finally {
      setLoading(false);
    }
  };

  const loadAdminInquiries = async (status = "new") => {
    try {
      setLoading(true);
      const data = await api(`/api/admin/inquiries?status=${encodeURIComponent(status)}`);
      setAdminInquiries(data.inquiries || []);
    } catch (error) {
      showError(error);
    } finally {
      setLoading(false);
    }
  };

  const updateInquiryStatus = async (inquiryId, status) => {
    try {
      setLoading(true);
      await api(`/api/admin/inquiries/${inquiryId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status, adminNotes: adminNotes[`inquiry-${inquiryId}`] || "" }),
      });
      await loadAdminInquiries("new");
    } catch (error) {
      showError(error);
    } finally {
      setLoading(false);
    }
  };

  const submitInterest = async (listingId, listingTitle) => {
    try {
      const defaultMessage = `I am interested in ${listingTitle}. Please contact me.`;
      await api(`/api/listings/${listingId}/inquiries`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: defaultMessage }),
      });
      Alert.alert("Interest Sent", "Admin will coordinate the next steps with you.");
    } catch (error) {
      showError(error);
    }
  };

  const openRangeMap = async (listing) => {
    const url = listing?.locationRange?.mapPopupUrl;
    if (!url) {
      Alert.alert("Map", "Range map is not available for this listing.");
      return;
    }

    const supported = await Linking.canOpenURL(url);
    if (!supported) {
      Alert.alert("Map", "Unable to open map URL on this device.");
      return;
    }

    await Linking.openURL(url);
  };

  const reviewListing = async (listingId, decision) => {
    try {
      setLoading(true);
      await api(`/api/admin/listings/${listingId}/review`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision, notes: adminNotes[listingId] || "" }),
      });
      await loadAdminListings(adminStatus);
    } catch (error) {
      showError(error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!token || !user) {
      return;
    }

    if (user.role === "buyer") {
      loadBuyerListings();
      loadSavedSearches();
    }

    if (user.role === "seller") {
      loadSellerListings();
    }

    if (user.role === "admin") {
      loadAdminListings(adminStatus);
      loadAdminInquiries("new");
    }

    loadReferralInfo();
  }, [token, user]);

  const renderAuth = () => (
    <View style={styles.card}>
      <Text style={styles.title}>Real Estate Mobile App</Text>
      <Text style={styles.label}>Backend URL (same network)</Text>
      <TextInput value={apiUrl} onChangeText={setApiUrl} style={styles.input} autoCapitalize="none" />
      <Text style={styles.note}>Use your PC LAN IP for physical device, or 10.0.2.2 for Android emulator.</Text>

      <View style={styles.modeRow}>
        <TouchableOpacity
          style={[styles.modeBtn, authMode === "login" && styles.modeBtnActive]}
          onPress={() => {
            setAuthMode("login");
            setLoginOtpState({ pending: false, channel: "", destination: "", devOtp: "" });
            setLoginForm({ identifier: "", password: "", otp: "" });
          }}
        >
          <Text style={[styles.modeText, authMode === "login" && styles.modeTextActive]}>Login</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.modeBtn, authMode === "register" && styles.modeBtnActive]}
          onPress={() => {
            setAuthMode("register");
            setLoginOtpState({ pending: false, channel: "", destination: "", devOtp: "" });
            setLoginForm({ identifier: "", password: "", otp: "" });
          }}
        >
          <Text style={[styles.modeText, authMode === "register" && styles.modeTextActive]}>Register</Text>
        </TouchableOpacity>
      </View>

      {authMode === "login" ? (
        <>
          <TextInput
            style={styles.input}
            placeholder="Email or Mobile"
            value={loginForm.identifier}
            onChangeText={(identifier) => setLoginForm((prev) => ({ ...prev, identifier }))}
            autoCapitalize="none"
            editable={!loginOtpState.pending}
          />
          <TextInput
            style={styles.input}
            placeholder="Password"
            value={loginForm.password}
            onChangeText={(password) => setLoginForm((prev) => ({ ...prev, password }))}
            secureTextEntry
            editable={!loginOtpState.pending}
          />
          {loginOtpState.pending ? (
            <>
              <Text style={styles.note}>OTP sent via {loginOtpState.channel || "selected channel"} to {loginOtpState.destination || "your account"}.</Text>
              {loginOtpState.devOtp ? <Text style={styles.note}>Dev OTP: {loginOtpState.devOtp}</Text> : null}
              <TextInput
                style={styles.input}
                placeholder="Enter OTP"
                value={loginForm.otp}
                onChangeText={(otp) => setLoginForm((prev) => ({ ...prev, otp }))}
                keyboardType="numeric"
              />
            </>
          ) : null}
          <TouchableOpacity style={styles.primaryBtn} onPress={onLogin}>
            <Text style={styles.primaryBtnText}>{loginOtpState.pending ? "Verify OTP" : "Send OTP"}</Text>
          </TouchableOpacity>
          {loginOtpState.pending ? (
            <TouchableOpacity
              style={styles.secondaryBtnSmall}
              onPress={() => {
                setLoginOtpState({ pending: false, channel: "", destination: "", devOtp: "" });
                setLoginForm((prev) => ({ ...prev, otp: "" }));
              }}
            >
              <Text style={styles.secondaryBtnText}>Edit Credentials</Text>
            </TouchableOpacity>
          ) : null}
        </>
      ) : (
        <>
          <TextInput
            style={styles.input}
            placeholder="Full Name"
            value={registerForm.fullName}
            onChangeText={(fullName) => setRegisterForm((prev) => ({ ...prev, fullName }))}
          />
          <TextInput
            style={styles.input}
            placeholder="Email"
            value={registerForm.email}
            onChangeText={(email) => setRegisterForm((prev) => ({ ...prev, email }))}
            autoCapitalize="none"
          />
          <TextInput
            style={styles.input}
            placeholder="Mobile Number"
            value={registerForm.mobileNumber}
            onChangeText={(mobileNumber) => setRegisterForm((prev) => ({ ...prev, mobileNumber }))}
            keyboardType="phone-pad"
          />
          <TextInput
            style={styles.input}
            placeholder="Password"
            value={registerForm.password}
            onChangeText={(password) => setRegisterForm((prev) => ({ ...prev, password }))}
            secureTextEntry
          />
          <TextInput
            style={styles.input}
            placeholder="Referral Code (optional)"
            value={registerForm.referralCode}
            onChangeText={(referralCode) => setRegisterForm((prev) => ({ ...prev, referralCode }))}
            autoCapitalize="characters"
          />

          <Text style={styles.label}>Role</Text>
          <View style={styles.modeRow}>
            {roleButtons.map((role) => (
              <TouchableOpacity
                key={role.value}
                style={[styles.modeBtn, registerForm.role === role.value && styles.modeBtnActive]}
                onPress={() => setRegisterForm((prev) => ({ ...prev, role: role.value }))}
              >
                <Text style={[styles.modeText, registerForm.role === role.value && styles.modeTextActive]}>{role.label}</Text>
              </TouchableOpacity>
            ))}
          </View>

          <TouchableOpacity style={styles.primaryBtn} onPress={onRegister}>
            <Text style={styles.primaryBtnText}>Create Account</Text>
          </TouchableOpacity>
        </>
      )}
    </View>
  );

  const renderBuyer = () => (
    <ScrollView>
      <View style={styles.card}>
        <Text style={styles.title}>Buyer Dashboard</Text>
        
        <Text style={styles.label}>Price Range</Text>
        <View style={styles.modeRow}>
          {[
            { label: "All", value: "" },
            { label: "₹1-5L", value: "1-5" },
            { label: "₹5-10L", value: "5-10" },
            { label: "₹10-20L", value: "10-20" },
            { label: "₹20-30L", value: "20-30" },
            { label: "₹30+L", value: "30+" },
          ].map((range) => (
            <TouchableOpacity
              key={range.value}
              style={[styles.modeBtn, search.priceRange === range.value && styles.modeBtnActive]}
              onPress={() => setSearch((prev) => ({ ...prev, priceRange: range.value }))}
            >
              <Text style={[styles.modeText, search.priceRange === range.value && styles.modeTextActive]}>{range.label}</Text>
            </TouchableOpacity>
          ))}
        </View>

        <Text style={styles.label}>Size Unit</Text>
        <View style={styles.modeRow}>
          {[
            { label: "Sq Ft", value: "sqft" },
            { label: "Bigha", value: "bigha" },
            { label: "Acre", value: "acre" },
          ].map((unit) => (
            <TouchableOpacity
              key={unit.value}
              style={[styles.modeBtn, search.sizeUnit === unit.value && styles.modeBtnActive]}
              onPress={() => setSearch((prev) => ({ ...prev, sizeUnit: unit.value }))}
            >
              <Text style={[styles.modeText, search.sizeUnit === unit.value && styles.modeTextActive]}>{unit.label}</Text>
            </TouchableOpacity>
          ))}
        </View>

        <Text style={styles.label}>Size Range</Text>
        <View style={styles.modeRow}>
          {search.sizeUnit === "sqft" && [
            { label: "All", value: "" },
            { label: "500-1K", value: "sqft-500-1000" },
            { label: "1K-2K", value: "sqft-1000-2000" },
            { label: "2K-5K", value: "sqft-2000-5000" },
            { label: "5K+", value: "sqft-5000+" },
          ].map((range) => (
            <TouchableOpacity
              key={range.value}
              style={[styles.modeBtn, search.sizeRange === range.value && styles.modeBtnActive]}
              onPress={() => setSearch((prev) => ({ ...prev, sizeRange: range.value }))}
            >
              <Text style={[styles.modeText, search.sizeRange === range.value && styles.modeTextActive]}>{range.label}</Text>
            </TouchableOpacity>
          ))}
          {search.sizeUnit === "bigha" && [
            { label: "All", value: "" },
            { label: "1-2", value: "bigha-1-2" },
            { label: "2-5", value: "bigha-2-5" },
            { label: "5-10", value: "bigha-5-10" },
            { label: "10+", value: "bigha-10+" },
          ].map((range) => (
            <TouchableOpacity
              key={range.value}
              style={[styles.modeBtn, search.sizeRange === range.value && styles.modeBtnActive]}
              onPress={() => setSearch((prev) => ({ ...prev, sizeRange: range.value }))}
            >
              <Text style={[styles.modeText, search.sizeRange === range.value && styles.modeTextActive]}>{range.label}</Text>
            </TouchableOpacity>
          ))}
          {search.sizeUnit === "acre" && [
            { label: "All", value: "" },
            { label: "0.5-1", value: "acre-0.5-1" },
            { label: "1-2", value: "acre-1-2" },
            { label: "2-5", value: "acre-2-5" },
            { label: "5+", value: "acre-5+" },
          ].map((range) => (
            <TouchableOpacity
              key={range.value}
              style={[styles.modeBtn, search.sizeRange === range.value && styles.modeBtnActive]}
              onPress={() => setSearch((prev) => ({ ...prev, sizeRange: range.value }))}
            >
              <Text style={[styles.modeText, search.sizeRange === range.value && styles.modeTextActive]}>{range.label}</Text>
            </TouchableOpacity>
          ))}
        </View>

        <Text style={styles.label}>Asset Type</Text>
        <View style={styles.modeRow}>
          {propertySectionButtons.map((section) => (
            <TouchableOpacity
              key={section.value || "all"}
              style={[styles.modeBtn, search.propertyType === section.value && styles.modeBtnActive]}
              onPress={() => setSearch((prev) => ({ ...prev, propertyType: section.value }))}
            >
              <Text style={[styles.modeText, search.propertyType === section.value && styles.modeTextActive]}>{section.label}</Text>
            </TouchableOpacity>
          ))}
        </View>
        <TextInput style={styles.input} placeholder="Location" value={search.location} onChangeText={(location) => setSearch((prev) => ({ ...prev, location }))} />

        <View style={styles.buttonRow}>
          <TouchableOpacity style={styles.primaryBtnSmall} onPress={() => loadBuyerListings()}>
            <Text style={styles.primaryBtnText}>Search</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.secondaryBtnSmall}
            onPress={() => {
              const next = { ...search, onlyVerified: !search.onlyVerified };
              setSearch(next);
            }}
          >
            <Text style={styles.secondaryBtnText}>{search.onlyVerified ? "Verified: ON" : "Verified: OFF"}</Text>
          </TouchableOpacity>
        </View>

        <TextInput style={styles.input} placeholder="Save search as..." value={searchName} onChangeText={setSearchName} />
        <View style={styles.buttonRow}>
          <TouchableOpacity style={styles.primaryBtnSmall} onPress={saveCurrentSearch}>
            <Text style={styles.primaryBtnText}>Save Search</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.secondaryBtnSmall} onPress={checkAlerts}>
            <Text style={styles.secondaryBtnText}>Check Alerts</Text>
          </TouchableOpacity>
        </View>
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Saved Searches</Text>
        {savedSearches.length === 0 ? <Text style={styles.note}>No saved searches.</Text> : null}
        {savedSearches.map((item) => (
          <View key={item.id} style={cardStyles}>
            <Text style={styles.itemTitle}>{item.name}</Text>
            <Text style={styles.note}>Alerts: {item.alertsEnabled ? "Enabled" : "Disabled"}</Text>
            <View style={styles.buttonRow}>
              <TouchableOpacity style={styles.secondaryBtnSmall} onPress={() => runSavedSearch(item)}>
                <Text style={styles.secondaryBtnText}>Run</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.secondaryBtnSmall} onPress={() => toggleAlert(item)}>
                <Text style={styles.secondaryBtnText}>{item.alertsEnabled ? "Disable Alert" : "Enable Alert"}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.secondaryBtnSmall} onPress={() => deleteSavedSearch(item)}>
                <Text style={styles.secondaryBtnText}>Delete</Text>
              </TouchableOpacity>
            </View>
          </View>
        ))}
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Alerts</Text>
        {alerts.filter((x) => x.newMatches > 0).length === 0 ? <Text style={styles.note}>No new matches.</Text> : null}
        {alerts
          .filter((x) => x.newMatches > 0)
          .map((alertItem) => (
            <View key={alertItem.searchId} style={cardStyles}>
              <Text style={styles.itemTitle}>{alertItem.searchName}</Text>
              <Text style={styles.note}>New matches: {alertItem.newMatches}</Text>
              {alertItem.matches.map((property) => (
                <Text key={property.id} style={styles.note}>• {property.title} - {property.locationRange?.displayText || "Approximate area"} - ₹{Number(property.price).toLocaleString()}</Text>
              ))}
            </View>
          ))}
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Listings</Text>
        {listings.map((item) => (
          <View key={item.id} style={cardStyles}>
            <Text style={styles.itemTitle}>{item.title}</Text>
            <Text style={styles.note}>Section: {String(item.propertyType || item.property_type || "house").toUpperCase()}</Text>
            <Text style={styles.note}>{item.locationRange?.displayText || "Approximate area"} ({Number(item.locationRange?.radiusKm || 0).toFixed(1)} km) | ₹{Number(item.price).toLocaleString()}</Text>
            <Text style={styles.note}>ROI 5Y: {Number(item.analytics?.projectedRoiPercent5Years || 0).toFixed(2)}%</Text>
            <View style={styles.buttonRow}>
              <TouchableOpacity style={styles.secondaryBtnSmall} onPress={() => loadSimilar(item.id)}>
                <Text style={styles.secondaryBtnText}>Find Similar</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.secondaryBtnSmall} onPress={() => openRangeMap(item)}>
                <Text style={styles.secondaryBtnText}>Open Map Range</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.primaryBtnSmall} onPress={() => submitInterest(item.id, item.title)}>
                <Text style={styles.primaryBtnText}>Interested</Text>
              </TouchableOpacity>
            </View>
          </View>
        ))}
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Similar Properties</Text>
        {similarListings.length === 0 ? <Text style={styles.note}>No similar properties loaded.</Text> : null}
        {similarListings.map((item) => (
          <View key={item.id} style={cardStyles}>
            <Text style={styles.itemTitle}>{item.title}</Text>
            <Text style={styles.note}>Section: {String(item.propertyType || item.property_type || "house").toUpperCase()}</Text>
            <Text style={styles.note}>{item.locationRange?.displayText || "Approximate area"} ({Number(item.locationRange?.radiusKm || 0).toFixed(1)} km) | ₹{Number(item.price).toLocaleString()}</Text>
            <TouchableOpacity style={styles.secondaryBtnSmall} onPress={() => openRangeMap(item)}>
              <Text style={styles.secondaryBtnText}>Open Map Range</Text>
            </TouchableOpacity>
          </View>
        ))}
      </View>
    </ScrollView>
  );

  const renderSeller = () => (
    <ScrollView>
      <View style={styles.card}>
        <Text style={styles.title}>Seller Dashboard</Text>
        <Text style={styles.note}>Listing upload with files stays on web currently. Mobile view shows your listing/review status.</Text>
        <TouchableOpacity style={styles.primaryBtn} onPress={loadSellerListings}>
          <Text style={styles.primaryBtnText}>Refresh My Listings</Text>
        </TouchableOpacity>
      </View>
      <View style={styles.card}>
        {sellerListings.length === 0 ? <Text style={styles.note}>No listings yet.</Text> : null}
        {sellerListings.map((item) => (
          <View key={item.id} style={cardStyles}>
            <Text style={styles.itemTitle}>{item.title}</Text>
            <Text style={styles.note}>Section: {String(item.property_type || item.propertyType || "house").toUpperCase()}</Text>
            <Text style={styles.note}>Price: ₹{Number(item.price).toLocaleString()} | Size: {item.size_sqft} sq ft</Text>
            <Text style={styles.note}>Verification: {item.verification_status} ({Number(item.verification_score || 0).toFixed(1)})</Text>
            {item.reviewed_at ? (
              <>
                <Text style={styles.note}>Reviewed by: {item.reviewer_name || "Admin"}</Text>
                <Text style={styles.note}>Notes: {item.review_notes || "No notes"}</Text>
              </>
            ) : null}
          </View>
        ))}
      </View>
    </ScrollView>
  );

  const renderAdmin = () => (
    <ScrollView>
      <View style={styles.card}>
        <Text style={styles.title}>Admin Review Dashboard</Text>
        <TextInput style={styles.input} placeholder="Status (needs_review/verified/rejected/pending)" value={adminStatus} onChangeText={setAdminStatus} autoCapitalize="none" />
        <TouchableOpacity style={styles.primaryBtn} onPress={() => loadAdminListings(adminStatus)}>
          <Text style={styles.primaryBtnText}>Load Listings</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.secondaryBtnSmall} onPress={() => loadAdminInquiries("new")}>
          <Text style={styles.secondaryBtnText}>Load Buyer Inquiries</Text>
        </TouchableOpacity>
      </View>
      <View style={styles.card}>
        {adminListings.length === 0 ? <Text style={styles.note}>No listings found.</Text> : null}
        {adminListings.map((item) => (
          <View key={item.id} style={cardStyles}>
            <Text style={styles.itemTitle}>{item.title}</Text>
            <Text style={styles.note}>Seller: {item.seller_name}</Text>
            <Text style={styles.note}>Status: {item.verification_status} | Score: {Number(item.verification_score || 0).toFixed(1)}</Text>
            <TextInput
              style={styles.input}
              placeholder="Review notes"
              value={adminNotes[item.id] || ""}
              onChangeText={(value) => setAdminNotes((prev) => ({ ...prev, [item.id]: value }))}
            />
            <View style={styles.buttonRow}>
              <TouchableOpacity style={styles.primaryBtnSmall} onPress={() => reviewListing(item.id, "approve")}>
                <Text style={styles.primaryBtnText}>Approve</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.secondaryBtnSmall} onPress={() => reviewListing(item.id, "reject")}>
                <Text style={styles.secondaryBtnText}>Reject</Text>
              </TouchableOpacity>
            </View>
          </View>
        ))}
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Buyer Inquiries</Text>
        {adminInquiries.length === 0 ? <Text style={styles.note}>No new buyer inquiries.</Text> : null}
        {adminInquiries.map((item) => (
          <View key={item.id} style={cardStyles}>
            <Text style={styles.itemTitle}>{item.listing_title}</Text>
            <Text style={styles.note}>Buyer: {item.buyer_name}</Text>
            <Text style={styles.note}>Contact: {item.buyer_mobile || "N/A"} | {item.buyer_email}</Text>
            <Text style={styles.note}>Area: {[item.city, item.district, item.state].filter(Boolean).join(", ") || "N/A"}</Text>
            <Text style={styles.note}>Status: {item.status}</Text>
            <Text style={styles.note}>Message: {item.message || "No message"}</Text>
            <TextInput
              style={styles.input}
              placeholder="Admin notes"
              value={adminNotes[`inquiry-${item.id}`] || ""}
              onChangeText={(value) => setAdminNotes((prev) => ({ ...prev, [`inquiry-${item.id}`]: value }))}
            />
            <View style={styles.buttonRow}>
              <TouchableOpacity style={styles.primaryBtnSmall} onPress={() => updateInquiryStatus(item.id, "contacted")}>
                <Text style={styles.primaryBtnText}>Mark Contacted</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.secondaryBtnSmall} onPress={() => updateInquiryStatus(item.id, "closed")}>
                <Text style={styles.secondaryBtnText}>Mark Closed</Text>
              </TouchableOpacity>
            </View>
          </View>
        ))}
      </View>
    </ScrollView>
  );

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar style="dark" />
      <View style={styles.topBar}>
        <Text style={styles.topBarText}>{user ? `${user.full_name} (${user.role})` : "Not logged in"}</Text>
        {user ? (
          <TouchableOpacity onPress={logout} style={styles.logoutBtn}>
            <Text style={styles.logoutText}>Logout</Text>
          </TouchableOpacity>
        ) : null}
      </View>

      {loading ? <ActivityIndicator size="large" color="#111827" /> : null}

      {user ? (
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Referral</Text>
          <Text style={styles.note}>Your code: {referralInfo.referralCode || user.referral_code || "Loading..."}</Text>
          <Text style={styles.note}>Total referrals: {Number(referralInfo.referralCount || 0)}</Text>
          <Text style={styles.note}>
            {referralInfo.referredByUserId ? `Referred by user #${referralInfo.referredByUserId}` : "No referral code applied"}
          </Text>
          <TextInput
            style={styles.input}
            placeholder="Apply referral code"
            value={applyReferralInput}
            onChangeText={setApplyReferralInput}
            autoCapitalize="characters"
          />
          <TouchableOpacity style={styles.secondaryBtnSmall} onPress={applyReferralCode}>
            <Text style={styles.secondaryBtnText}>Apply Referral Code</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {!user ? renderAuth() : null}
      {user?.role === "buyer" ? renderBuyer() : null}
      {user?.role === "seller" ? renderSeller() : null}
      {user?.role === "admin" ? renderAdmin() : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#f4f6f8",
    paddingHorizontal: 12,
    paddingTop: 8,
  },
  topBar: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 8,
  },
  topBarText: {
    fontWeight: "600",
    color: "#0f172a",
  },
  logoutBtn: {
    backgroundColor: "#111827",
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  logoutText: {
    color: "#fff",
    fontWeight: "600",
  },
  card: {
    backgroundColor: "#fff",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#dbe3ec",
    padding: 12,
    marginBottom: 10,
  },
  title: {
    fontSize: 20,
    fontWeight: "700",
    marginBottom: 10,
    color: "#0f172a",
  },
  sectionTitle: {
    fontSize: 17,
    fontWeight: "700",
    marginBottom: 8,
    color: "#0f172a",
  },
  label: {
    fontSize: 13,
    color: "#334155",
    marginBottom: 5,
    fontWeight: "600",
  },
  note: {
    color: "#475569",
    marginBottom: 5,
  },
  input: {
    borderWidth: 1,
    borderColor: "#cfd6de",
    borderRadius: 9,
    paddingHorizontal: 10,
    paddingVertical: 10,
    marginBottom: 8,
    backgroundColor: "#fff",
  },
  modeRow: {
    flexDirection: "row",
    gap: 8,
    marginBottom: 10,
  },
  modeBtn: {
    flex: 1,
    borderWidth: 1,
    borderColor: "#cbd5e1",
    borderRadius: 8,
    paddingVertical: 10,
    alignItems: "center",
    backgroundColor: "#fff",
  },
  modeBtnActive: {
    backgroundColor: "#111827",
    borderColor: "#111827",
  },
  modeText: {
    color: "#111827",
    fontWeight: "600",
  },
  modeTextActive: {
    color: "#fff",
  },
  primaryBtn: {
    backgroundColor: "#111827",
    borderRadius: 8,
    paddingVertical: 11,
    alignItems: "center",
  },
  primaryBtnSmall: {
    backgroundColor: "#111827",
    borderRadius: 8,
    paddingVertical: 9,
    paddingHorizontal: 12,
    alignItems: "center",
  },
  primaryBtnText: {
    color: "#fff",
    fontWeight: "600",
  },
  secondaryBtnSmall: {
    borderWidth: 1,
    borderColor: "#94a3b8",
    borderRadius: 8,
    paddingVertical: 9,
    paddingHorizontal: 12,
    alignItems: "center",
    backgroundColor: "#fff",
  },
  secondaryBtnText: {
    color: "#111827",
    fontWeight: "600",
  },
  buttonRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginBottom: 6,
  },
  itemTitle: {
    fontSize: 16,
    fontWeight: "700",
    marginBottom: 4,
    color: "#0f172a",
  },
});
