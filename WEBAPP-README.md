# Discord Account Manager - Web App

Versi web app yang ringan dari Discord Account Manager. Bisa dijalankan di RDP Windows sebagai server.

## ✨ Keunggulan

- ✅ **Sangat Ringan**: ~5-10 MB (vs Electron ~150-200 MB)
- ✅ **Auto-Import**: Otomatis import data dari Electron version
- ✅ **Portable**: Tinggal copy folder dan jalankan
- ✅ **Multi-Access**: Bisa diakses dari browser mana saja
- ✅ **All Features**: Semua fitur Electron tetap ada

## 🚀 Quick Start

### 1. Install Dependencies
```bash
npm install express body-parser cors open
```

### 2. Jalankan Server
```bash
node webapp-server.js
```

### 3. Buka di Browser
```
http://localhost:3001
```

## 📁 Struktur File

```
discord/
├── webapp-server.js          # Backend Express server
├── webapp-package.json        # Dependencies
├── webapp-accounts.json       # Data storage (auto-created)
└── webapp-public/             # Frontend files
    ├── index.html
    ├── app.js
    └── styles.css
```

## 🔧 Fitur

### Account Management
- ✅ Add/Delete accounts
- ✅ Switch account (open Discord in browser)
- ✅ Auto-import dari Electron data

### Token Validation
- ✅ Validate single token
- ✅ Validate all tokens
- ✅ Status badge (Valid/Expired)

### Auto Reset Password
- ✅ Request forgot password
- ✅ Auto reset expired tokens
- ✅ Email notification

## 🌐 Deploy di RDP Windows

### Option 1: Run Manual
```bash
node webapp-server.js
```

### Option 2: Run as Background Service (PM2)
```bash
# Install PM2
npm install -g pm2

# Start server
pm2 start webapp-server.js --name discord-manager

# Save configuration
pm2 save

# Auto-start on boot
pm2 startup
```

### Option 3: Run with Forever
```bash
# Install Forever
npm install -g forever

# Start server
forever start webapp-server.js

# Stop server
forever stop webapp-server.js
```

## 🔒 Security

### Port Configuration
Default port: **3001**

Ubah port di `webapp-server.js`:
```javascript
const PORT = process.env.PORT || 3001;
```

### Firewall Rules
Jika ingin akses dari luar RDP:
```bash
# Windows Firewall
netsh advfirewall firewall add rule name="Discord Manager" dir=in action=allow protocol=TCP localport=3001
```

### Basic Authentication (Optional)
Tambahkan middleware di `webapp-server.js`:
```javascript
app.use((req, res, next) => {
    const auth = req.headers.authorization;
    if (!auth || auth !== 'Bearer YOUR_SECRET_TOKEN') {
        return res.status(401).json({ error: 'Unauthorized' });
    }
    next();
});
```

## 📊 API Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/` | Serve frontend |
| GET | `/api/accounts` | Get all accounts |
| POST | `/api/accounts` | Add account |
| DELETE | `/api/accounts/:id` | Delete account |
| POST | `/api/accounts/:id/switch` | Switch account |
| POST | `/api/accounts/:id/validate` | Validate token |
| POST | `/api/accounts/validate-all` | Validate all |
| POST | `/api/accounts/:id/forgot-password` | Reset password |
| POST | `/api/accounts/auto-reset` | Auto reset expired |

## 🔄 Auto-Import dari Electron

Server akan otomatis mencari data Electron di:
```
C:\Users\<USERNAME>\AppData\Roaming\discord-account-manager\config.json
```

Jika ditemukan, semua akun akan di-import otomatis saat pertama kali run.

## 💡 Tips

1. **Backup Data**: File `webapp-accounts.json` berisi semua data
2. **Port Conflict**: Jika port 3001 sudah dipakai, ubah di server.js
3. **Access from Network**: Gunakan IP RDP untuk akses dari komputer lain
4. **Token Injection**: Switch account akan buka Discord di tab baru

## 🐛 Troubleshooting

### Server tidak start
```bash
# Check port availability
netstat -ano | findstr :3001

# Kill process if needed
taskkill /PID <PID> /F
```

### Cannot access from browser
- Check firewall rules
- Pastikan server running
- Coba akses dengan `http://localhost:3001`

### Auto-import tidak jalan
- Pastikan Electron version pernah dijalankan
- Check path: `%APPDATA%\discord-account-manager\config.json`

## 📝 Changelog

### v1.0.0
- Initial release
- Auto-import dari Electron
- All features working
- Lightweight (~5-10 MB)

## 📄 License

MIT
