const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

// Encryption setup
const ENCRYPTION_KEY = crypto.scryptSync('discord-dam-encryption', 'salt', 32);
const IV_LENGTH = 16;

function encrypt(text) {
    const iv = crypto.randomBytes(IV_LENGTH);
    const cipher = crypto.createCipheriv('aes-256-cbc', ENCRYPTION_KEY, iv);
    let encrypted = cipher.update(text, 'utf8', 'hex');
    encrypted += cipher.final('hex');
    return iv.toString('hex') + ':' + encrypted;
}

// Tokens to import
// Tokens to import (Example)
const tokens = [
    // Paste your tokens here
    // 'TOKEN_1',
    // 'TOKEN_2'
];

const WEBAPP_DB_PATH = path.join(__dirname, 'webapp-accounts.json');

console.log('🚀 Bulk Import Tokens to Web App Database\n');
console.log(`📊 Total tokens to import: ${tokens.length}\n`);

async function fetchUserInfo(token) {
    try {
        const response = await fetch('https://discord.com/api/v9/users/@me', {
            headers: { 'Authorization': token }
        });

        if (!response.ok) {
            return null;
        }

        const userData = await response.json();
        return {
            username: userData.username,
            email: userData.email,
            avatar: userData.avatar ? `https://cdn.discordapp.com/avatars/${userData.id}/${userData.avatar}.png` : null,
            id: userData.id
        };
    } catch (error) {
        return null;
    }
}

async function importTokens() {
    const accounts = [];
    let successCount = 0;
    let failCount = 0;
    const addedUsernames = new Set();

    for (let i = 0; i < tokens.length; i++) {
        const token = tokens[i];
        console.log(`[${i + 1}/${tokens.length}] Fetching user info...`);

        const userInfo = await fetchUserInfo(token);

        if (!userInfo) {
            console.log(`❌ Failed - Invalid or expired token\n`);
            failCount++;
            continue;
        }

        // Check duplicate
        if (addedUsernames.has(userInfo.username)) {
            console.log(`⚠️ Skipped - ${userInfo.username} (duplicate)\n`);
            continue;
        }

        const account = {
            id: Date.now().toString() + Math.random().toString(36).substr(2, 9),
            username: userInfo.username,
            email: userInfo.email || null,
            token: encrypt(token),
            avatar: userInfo.avatar,
            addedDate: new Date().toISOString()
        };

        accounts.push(account);
        addedUsernames.add(userInfo.username);
        successCount++;

        console.log(`✅ Added - ${userInfo.username}`);
        console.log(`   Email: ${userInfo.email || 'N/A'}`);
        console.log(`   Avatar: ${userInfo.avatar ? 'Yes' : 'No'}\n`);

        // Delay 2 detik untuk avoid rate limit
        if (i < tokens.length - 1) {
            await new Promise(resolve => setTimeout(resolve, 2000));
        }
    }

    // Save to database
    fs.writeFileSync(WEBAPP_DB_PATH, JSON.stringify({ accounts }, null, 2));

    console.log('='.repeat(60));
    console.log('📊 Import Summary:');
    console.log(`✅ Successfully imported: ${successCount}`);
    console.log(`❌ Failed: ${failCount}`);
    console.log(`📁 Database: ${WEBAPP_DB_PATH}`);
    console.log('='.repeat(60));
    console.log('\n✅ Import complete!');
    console.log('\n💡 Restart webapp-server.js to load the new accounts');
    console.log('   Or just refresh the browser if server is already running');
}

importTokens().catch(error => {
    console.error('❌ Error:', error.message);
});
