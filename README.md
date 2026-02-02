# 🚀 Anonymous Chat App - Setup Guide

## What's Included

### ✅ Real-Time Chat Engine (server.js)

The heart of everything - a WebSocket-based matchmaking system:

**1️⃣ User Pool (In-Memory)**
- Tracks all connected users
- Stores user ID, socket connection, partner ID, username
- No database needed - everything in RAM

**2️⃣ Matchmaking Logic**
- Users join a waiting queue
- First two users waiting get matched instantly
- Pair management system

**3️⃣ Core Functions**
- `connectUser()` - Register user on connection
- `addToQueue()` - Put user in waiting queue
- `attemptMatch()` - Match two strangers
- `relayMessage()` - Send messages between partners
- `handleDisconnect()` - Clean up on disconnect
- `skipPartner()` - End chat and find new partner

**4️⃣ Real-Time Stats**
- Users Online
- Users Waiting
- Active Chat Pairs

### 🎨 Frontend (frontend.html)
- Age verification gate (18+)
- Terms & Conditions agreement
- Real-time chat UI
- Live stats display
- Skip/find partner buttons

---

## Installation & Setup

### Step 1: Install Node.js
Download and install from https://nodejs.org/ (v14 or higher)

### Step 2: Install Dependencies
```bash
cd c:\Users\zen\Desktop\Project
npm install
```

### Step 3: Run the Server
```bash
npm start
```

You should see:
```
╔════════════════════════════════════════╗
║   🚀 Anonymous Chat Server Running     ║
║   Server: http://localhost:3000        ║
║   Engine: Real-time WebSocket Chat     ║
╚════════════════════════════════════════╝
```

### Step 4: Open Frontend
1. Open `frontend.html` in your browser
2. Or navigate to `http://localhost:3000` if served by the server
3. Complete age verification & terms
4. Click "Find Partner" to start chatting!

---

## How It Works

### User Journey
1. **Age Check** ✓ Must be 18+
2. **Terms Agreement** ✓ Must accept privacy policy
3. **Connect to Server** → Assigns unique user ID
4. **Find Partner** → Joins waiting queue
5. **Match** → Paired with first available user
6. **Chat** → Real-time message relay
7. **Skip or Disconnect** → Returns to queue or leaves

### Behind the Scenes

**Connection Flow:**
```
User → Frontend → Socket.IO → Server → Chat Engine → User Pool
```

**Message Flow:**
```
User A → send_message → Server → relayMessage() → Partner Socket → User B
```

**Matchmaking Flow:**
```
User A joins queue → User B joins queue → attemptMatch() → Both notified → Chat begins
```

---

## Server Events (Socket.IO)

### Client → Server
- `user_join` - User connects with ID and username
- `find_partner` - User searches for chat partner
- `send_message` - User sends message to partner
- `skip_partner` - User ends current chat
- `get_stats` - Request current stats

### Server → Client
- `connected` - Confirmation user joined
- `searching` - User is in waiting queue
- `matched` - Found a partner (sends partner ID & name)
- `message` - New message from partner
- `partner_disconnected` - Partner left the chat
- `partner_skipped` - Partner ended the conversation
- `stats_update` - Live stats broadcast to all users

---

## Key Features

✅ **No Database** - Everything in-memory (RAM)  
✅ **Instant Matching** - Strangers paired in seconds  
✅ **Real-Time Messages** - WebSocket powered  
✅ **Auto-Cleanup** - Handles disconnects gracefully  
✅ **Live Stats** - See who's online and waiting  
✅ **Skip Feature** - End chat and find new partner  
✅ **Anonymous** - No personal data stored  
✅ **Age Gate** - 18+ verification  
✅ **Terms Consent** - Privacy policy acceptance  

---

## Future Enhancements

- Add typing indicators
- Message history (optional, not stored)
- User ratings/feedback
- Text moderation filters
- Rate limiting
- IP-based bans for abuse
- Dark mode
- Mobile app version

---

## Performance Notes

**In-Memory Storage:**
- ~1KB per user in pool
- 1,000 users = ~1MB RAM
- 10,000 users = ~10MB RAM

**Scalability:**
- Single server: handles ~500-1,000 concurrent users
- For larger scale: use Redis for user pool + multiple servers

---

## Troubleshooting

**Port 3000 already in use?**
```bash
Set PORT environment variable:
set PORT=3001
npm start
```

**Can't connect to server?**
- Check firewall settings
- Ensure server is running on `localhost:3000`
- Check browser console for errors

**Messages not sending?**
- Check Socket.IO connection in browser DevTools
- Ensure both users are matched (check UI status)

---

Created with ❤️ - Anonymous Chat App v1.0
