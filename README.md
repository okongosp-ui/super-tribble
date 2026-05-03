# NyumbaLink Tororo
### Property Marketplace — Eastern Uganda

A working, testable property marketplace for Tororo District. Run it on your laptop, share listings via WhatsApp and email, manage agents and buyers from the admin panel.

---

## ⚡ Quick start (5 minutes)

### 1. Requirements
- Node.js installed on your laptop  
  Download: https://nodejs.org (choose LTS version)
- Any browser (Chrome recommended)

### 2. Install and run
```bash
# Open terminal / command prompt in this folder, then:
npm install
node server.js
```

Open your browser at: **http://localhost:3000**

---

## 🔑 Test logins (ready to use)

| Role  | Email                       | Password    |
|-------|-----------------------------|-------------|
| Admin | admin@nyumbalink.ug         | tororo2026  |
| Agent | moses.wandera@gmail.com     | agent123    |
| Agent | grace.akello@gmail.com      | agent123    |
| Buyer | peter.opio@gmail.com        | buyer123    |

---

## 📱 How to test with real Agents and Buyers

### For your Agents:
1. Open http://localhost:3000 on your laptop
2. Share your laptop screen OR connect to your phone's hotspot  
   (then open http://YOUR-LAPTOP-IP:3000 on any phone)
3. Agent logs in → clicks **My Listings** → **Add listing**
4. Fills in property details, uploads photos
5. Clicks **WhatsApp** button → message opens in WhatsApp ready to send to groups

### For your Buyers:
1. Buyer opens the site and browses listings (no login needed)
2. Clicks on a property → **Send inquiry**
3. Fills name + phone + message → submits
4. Agent receives email notification immediately
5. Buyer gets confirmation email
6. WhatsApp link opens so buyer can contact agent directly

### Make it accessible on your phone (same WiFi):
```bash
# Find your laptop's IP address:
# Windows: ipconfig  (look for IPv4 Address)
# Mac/Linux: ifconfig (look for inet address)

# Then open on any phone on same WiFi:
http://192.168.X.X:3000
```

---

## 📧 Enable real emails (Gmail)

Edit the `.env` file:

```
EMAIL_USER=your.real.gmail@gmail.com
EMAIL_PASS=your_app_password
```

**How to get Gmail App Password:**
1. Go to myaccount.google.com
2. Security → 2-Step Verification → App passwords
3. Create one for "Mail" → copy the 16-character code
4. Paste it as EMAIL_PASS in .env
5. Restart: `node server.js`

After this, every inquiry and offer sends a real email automatically.

---

## 💬 WhatsApp integration

No API key needed. WhatsApp works via clickable links:

- **Share listing**: Click "Share on WhatsApp" on any property page
- **Contact buyer**: Click "WA" button next to any inquiry in admin panel
- **Broadcast all listings**: Admin → Broadcast → "Open WhatsApp with message"

The message opens in WhatsApp Web (or your phone) pre-filled and ready to send to any group or contact.

---

## 🖥️ What each panel does

### Public (anyone)
- Browse all listings in Tororo
- Search by area, type, price
- View property details + photos
- Send inquiry (email + WhatsApp notification to agent)
- Make offer (email notification to agent)
- Share on WhatsApp

### Agent panel (log in as agent)
- Add new property listings with photos
- See all my listings + view counts
- See all inquiries with buyer phone numbers
- WhatsApp reply button for every inquiry

### Admin panel (log in as admin)
- **Dashboard** — live stats (properties, inquiries, offers, users)
- **All Listings** — view and delete any listing
- **Inquiries** — all buyer inquiries with WhatsApp reply buttons
- **Offers** — accept or reject offers, auto-notifies buyer by email
- **Users & KYC** — approve/reject KYC for agents
- **Broadcast** — send all listings to WhatsApp or email
- **Export CSV** — download all inquiries as spreadsheet

### Live feed
The admin dashboard updates in real-time (WebSocket). When a buyer submits an inquiry, you see it appear instantly without refreshing.

---

## 🗂️ File structure

```
nyumbalink-tororo/
├── server.js          ← Backend (Node.js + Express)
├── .env               ← Config (email, WhatsApp number, admin password)
├── data/
│   └── db.json        ← Database (JSON file — all data stored here)
├── uploads/           ← Property photos uploaded by agents
├── public/
│   └── index.html     ← Complete frontend (all screens)
└── README.md          ← This file
```

---

## 📊 Data storage

All data is stored in `data/db.json` — a plain JSON file.
- No external database needed
- Back it up by copying the file
- Open it in any text editor to see all users, listings, inquiries, and offers

---

## 🚀 Share with others (beyond your local network)

To share with people outside your WiFi, use a free tunnel:

```bash
# Install ngrok (free): https://ngrok.com
ngrok http 3000

# You get a URL like: https://abc123.ngrok.io
# Share this URL — anyone in Tororo can open it on their phone
```

---

## 🌍 Deploy permanently (optional, free tier)

1. Push to GitHub
2. Sign up at railway.app
3. Connect your repo → deploy
4. Set environment variables from .env
5. Get a permanent URL like nyumbalink-tororo.railway.app

---

## 📞 Areas covered (Tororo District)
- Tororo Town
- Osukuru
- Malaba
- Nagongera
- Kirewa
- Mella
- Kisoko
- Petta

Add more areas by editing the dropdown in `public/index.html`

---

*NyumbaLink Tororo — Property Marketplace for Eastern Uganda*
