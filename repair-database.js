const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

// Encryption setup (same as webapp-server.js)
const ENCRYPTION_KEY = crypto.scryptSync('discord-dam-encryption', 'salt', 32);
const IV_LENGTH = 16;

function decrypt(text) {
    const parts = text.split(':');
    const iv = Buffer.from(parts.shift(), 'hex');
    const encryptedText = parts.join(':');
    const decipher = crypto.createDecipheriv('aes-256-cbc', ENCRYPTION_KEY, iv);
    let decrypted = decipher.update(encryptedText, 'hex', 'utf8');
    decrypted += decipher.final('utf8');
    return decrypted;
}

// Paths
const ELECTRON_STORE_PATH = path.join(require('os').homedir(), 'AppData', 'Roaming', 'discord-account-manager', 'config.json');
const WEBAPP_DB_PATH = path.join(__dirname, 'webapp-accounts.json');

console.log('🔧 Discord Account Manager - Database Repair Tool\n');

// Check if Electron data exists
if (!fs.existsSync(ELECTRON_STORE_PATH)) {
    console.log('❌ Electron data not found at:', ELECTRON_STORE_PATH);
    console.log('\nCreating empty database...');
    fs.writeFileSync(WEBAPP_DB_PATH, JSON.stringify({ accounts: [] }, null, 2));
    console.log('✅ Empty database created:', WEBAPP_DB_PATH);
    process.exit(0);
}

console.log('📦 Found Electron data:', ELECTRON_STORE_PATH);

try {
    // Read Electron store (it's encrypted by electron-store)
    const rawData = fs.readFileSync(ELECTRON_STORE_PATH, 'utf-8');

    // Try to parse as JSON first
    let electronData;
    try {
        electronData = JSON.parse(rawData);
    } catch (parseError) {
        console.log('⚠️ Electron data is encrypted or corrupted');
        console.log('\nTrying alternative import method...');

        // Create empty database
        fs.writeFileSync(WEBAPP_DB_PATH, JSON.stringify({ accounts: [] }, null, 2));
        console.log('✅ Created empty database');
        console.log('\n💡 Please add accounts manually through the web interface');
        process.exit(0);
    }

    if (!electronData.accounts || electronData.accounts.length === 0) {
        console.log('⚠️ No accounts found in Electron data');
        fs.writeFileSync(WEBAPP_DB_PATH, JSON.stringify({ accounts: [] }, null, 2));
        console.log('✅ Created empty database');
        process.exit(0);
    }

    console.log(`\n📊 Found ${electronData.accounts.length} accounts in Electron data`);
    console.log('\n🔄 Importing accounts...\n');

    // Import accounts
    const importedAccounts = [];
    let successCount = 0;
    let failCount = 0;

    for (let i = 0; i < electronData.accounts.length; i++) {
        const acc = electronData.accounts[i];
        try {
            // Verify token can be decrypted
            const token = decrypt(acc.token);

            importedAccounts.push(acc);
            successCount++;
            console.log(`✅ [${i + 1}/${electronData.accounts.length}] ${acc.username}`);
        } catch (error) {
            failCount++;
            console.log(`❌ [${i + 1}/${electronData.accounts.length}] ${acc.username || 'Unknown'} - ${error.message}`);
        }
    }

    // Save to webapp database
    fs.writeFileSync(WEBAPP_DB_PATH, JSON.stringify({ accounts: importedAccounts }, null, 2));

    console.log('\n' + '='.repeat(50));
    console.log('📊 Import Summary:');
    console.log(`✅ Success: ${successCount}`);
    console.log(`❌ Failed: ${failCount}`);
    console.log(`📁 Database: ${WEBAPP_DB_PATH}`);
    console.log('='.repeat(50));
    console.log('\n✅ Database repair complete!');
    console.log('\n💡 Restart webapp-server.js to load the new database');

} catch (error) {
    console.error('❌ Error:', error.message);
    console.log('\nCreating empty database...');
    fs.writeFileSync(WEBAPP_DB_PATH, JSON.stringify({ accounts: [] }, null, 2));
    console.log('✅ Empty database created');
    console.log('\n💡 Please add accounts manually through the web interface');
}
