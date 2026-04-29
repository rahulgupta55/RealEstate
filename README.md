# Real Estate Platform (Buyer + Seller + Admin Review)

This project is a full-stack MVP for a real estate platform with:

- Separate buyer and seller account roles
- Seller listing uploads with property images and legal documents
- Automated AI-style document verification for compliance checks
- Buyer search by price, location, and radius
- Listing analytics including price per unit area and projected profit potential
- Admin manual review workflow for flagged listings
- Compliance-oriented legal, tax, and data protection controls

## Features

### Account management
- Role-based registration: `buyer` and `seller`
- Login with JWT authentication
- Auto-seeded admin account via environment variables
- Mandatory terms + privacy consent at registration
- Password hashing with bcrypt
- Unique referral code auto-generated for every user
- Referral option: apply referral code during registration or later

### Seller workflow
- Upload listings with:
  - Legal details (`registrationNumber`, `propertyTaxId`, `stampDutyPaid`)
  - Geolocation (`latitude`, `longitude`)
  - Property details (`sizeSqFt`, `price`, `expectedAnnualAppreciation`)
  - Images and legal documents
- AI verification checks:
  - Required docs (filename keyword checks): `sale-deed`, `tax-receipt`, `owner-id`
  - Registration and tax ID format validity
  - Stamp duty declaration
  - Coordinate validity
- Verification result stored as `verified` or `needs_review`
- Seller review history panel showing manual decisions, reviewer, timestamp, and notes

### Buyer workflow
- View all listings
- Exact address and exact map pin are hidden from buyers
- Buyers get approximate location range with map popup link
- Search and filter by:
  - Min/max price
  - Min/max size
  - Min projected 5-year ROI
  - Location text
  - Radius from a center coordinate (`latitude`, `longitude`, `radiusKm`)
  - Verified-only listings
  - Sort options (`createdAt`, `price`, `size`, `score`) and pagination (`page`, `limit`)
- Discovery tools:
  - Similar properties endpoint (`GET /api/listings/:id/similar`)
  - Saved searches (create/list/delete + rerun from UI)
  - In-app saved-search alerts with enable/disable controls and new-match check action
- Profit analytics per listing:
  - Price per unit area
  - Projected 5-year property value
  - Projected 5-year profit and ROI
- Buyer interest pipeline:
  - Buyer can submit "I am interested" inquiry on any listing
  - Inquiry is routed to admin first
  - Admin marks inquiry lifecycle (`new` -> `contacted` -> `closed`)

### Compliance and governance
- Basic legal/tax rules enforced at listing stage
- Automatic flagging (`needs_review`) when verification fails
- Admin can manually approve/reject flagged listings with review notes
- Audit logs for account creation and listing actions
- Consent capture for terms/privacy acceptance
- Buyer location privacy by design (range-only disclosure)

## Buyer inquiry APIs
- `POST /api/listings/:id/inquiries` (buyer submits interest)
- `GET /api/admin/inquiries?status=new` (admin inquiry inbox)
- `PATCH /api/admin/inquiries/:id` (admin updates inquiry status and notes)

## Discovery alert APIs
- `GET /api/saved-searches` (includes `alertsEnabled`, `lastCheckedAt`)
- `POST /api/saved-searches` (supports optional `alertsEnabled`)
- `PATCH /api/saved-searches/:id/alerts` (toggle alerts)
- `GET /api/saved-searches/alerts` (returns newly matching listings since last check)

## Referral APIs
- `GET /api/referral/me` (returns your referral code, referrer, and referral count)
- `POST /api/referral/apply` (apply a referral code once)

## Tech stack
- Node.js + Express
- SQLite
- Multer for file uploads
- Vanilla HTML/CSS/JS frontend
- React Native (Expo) mobile app in `mobile-app/`

## Setup

1. Install dependencies:
   ```bash
   npm install
   ```
2. Create env file:
   ```bash
   copy .env.example .env
   ```
3. Set a strong `JWT_SECRET` in `.env`
4. Set admin credentials in `.env` (`ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NAME`)
5. Run:
   ```bash
   npm start
   ```
6. Open:
   - `http://localhost:4000`

## Mobile app (Android/iOS)
1. Keep backend running from project root:
  ```bash
  npm start
  ```
2. Open new terminal:
  ```bash
  cd mobile-app
  npm install
  npm start
  ```
3. Launch on device/emulator with Expo:
  - Press `a` for Android emulator
  - Press `i` for iOS simulator (macOS)
  - Or scan QR in Expo Go
4. In app login screen, set backend URL:
  - Android emulator: `http://10.0.2.2:4000`
  - Physical phone: `http://<YOUR_PC_LAN_IP>:4000`

### Mobile capabilities
- Login/register for buyer and seller
- Buyer search/discovery, similar listings, saved searches, and alert checks
- Seller listing/review status view
- Admin manual review approvals/rejections

## Admin review
- Login using the seeded admin account from `.env`
- Open the **Admin Manual Review** section
- Load listings by status (`needs_review`, `verified`, `rejected`, `pending`)
- Approve or reject each listing and store review notes

## Important legal note
This MVP includes automated and rule-based verification support, but it is **not a substitute for licensed legal/tax professionals or local authority compliance filings**. For production use, integrate jurisdiction-specific legal workflows, identity verification, digital signatures, official registry APIs, and certified tax/legal review.
