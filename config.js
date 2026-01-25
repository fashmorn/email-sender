// ===========================================
// CONFIGURATION FILE
// ===========================================
// You can configure this app in two ways:
// 1. Set environment variables (recommended for security)
// 2. Edit the values below directly (convenient for development)
// Environment variables take priority over values set here.
// ===========================================

module.exports = {
    // Telegram Bot Configuration
    TELEGRAM_BOT_TOKEN: process.env.TELEGRAM_BOT_TOKEN || '8220324851:AAEh3kQW6Uzpc0HS8p2Zuvh6zUM8ahz3zHU',
    TELEGRAM_CHAT_ID: process.env.TELEGRAM_CHAT_ID || '1446701153',

    // OpenRouter API Key (for AI letter generation)
    OPENROUTER_API_KEY: process.env.OPENROUTER_API_KEY || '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',

    // Firebase Configuration
    // Get these values from Firebase Console > Project Settings > Service Accounts > Generate new private key
    // You can either set FIREBASE_SERVICE_ACCOUNT environment variable with the JSON string,
    // or edit the object below directly
    FIREBASE_CONFIG: process.env.FIREBASE_SERVICE_ACCOUNT 
        ? JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT) 
        : {
      "type": "service_account",
      "project_id": "sender-4271b",
      "private_key_id": "1ec20d584e3fe2b4ff6e22fa4e32ed79499c5b8e",
      "private_key": "-----BEGIN PRIVATE KEY-----\nMIIEvgIBADANBgkqhkiG9w0BAQEFAASCBKgwggSkAgEAAoIBAQDVO940xbYlR07v\nxw7GC6BG8i5n/Ws5n+4cPhInAP7SUJpVBzkQCgttAfbB65VNX+uH+FQ8dCPHavEZ\nmFULJRpwF8qzLxaaXp/tZ9E8No0XY/h9+SyAjfAVFG3vaSAyoGm5GcXCZPvwsDlu\nH0oa8itPPdl9l1RAlE8qC6CplA8J7IC+hXSPACI2+I/T7eP4J7JAklzpNIIn8jlf\nHlivjLkCgMQQHuF7NKrkEjlrqjZTZvG/8vzh+725J7ZpGZqmThelNAHfaTEQ1YcC\naZ3ELY75wtIjIBunxwAoDM6WHdZTqjU2wYjlFOVvAlEiQyE7dt7hitZ+5FYlZHjo\nflNx5cTZAgMBAAECggEAIrtFo5gwkDyKgZ5irE9oeSXT+TbbKDUB4QfF3SSEXQKp\nS1WJ2IWfps8TFN2ny+/mZUHwNoiUQKm366YBnsxu/022GR7VB6qHUhv+21fnU1AC\nluznGr6ubus3nNn6rJmu9BSxPstECMgrZ+HLfZLEYHvVLme1CW/JaofKUNS/k6tD\nLIftiF9Z0c1rToxk2weFGy3L5xGcr9KHGl9lN6oC1jBsMWrzUzFZJjLMpZ3vm4jU\n/yU+GJpdVo95X9DJ/QGFKb7tPjbueK8oYd1kPbrjo+bMLWedR71fg0s4axiNbzpe\nzxMmmI47VCzPQkK08n8+3iwq9vjMEbN89idJtBrbIQKBgQDy3HabG5GSAYwUXyQh\nf8zlBspsV9TWge3V+Z0N48dIGq+LKVqJpBlIaNEInUM459aIzrJM7I9FWrGCGLud\nsC8+i8X5ts4Fbly2Bq+WuWJuLkkj9uqL6+39rKhu4FY+8z4OZeBTCh90uVFm/n7n\n/tRn9rdWizBWADzYT4exrp+REwKBgQDgxRPJxoQww7w8XkjALoNYEJcaNjzavytM\nABz2FQPMWiY4qlpTJv+3nMx5UWDKCAtQISm7EvVgfiFnz/apjo/c/GznrPNgNmLK\nkEbU1DMEbdritFYMdKtdqV87jbju/wc366DuND93r83d0bub6v7HTY8r+LqkgYMc\nXomIe/x74wKBgCvnv2l7Km4C6ZglOxrzR89/0siTeF7vTlgIsGP6ceSPLn0yFLQd\nfpSgnmm4RJbdEuPYulM90QjwxHaIkiKH34KnMjta2RQSR6CAxO2yxiC1LXPbB7wU\nAwqBVFH3LKBkyStBL7TTd6xadGTyTW8TmsLQz4RN1Yc2s8lHV3i/4QkRAoGBANis\nIk84FuYLScHIAcmBDQwvsfmKn08fSdWRpllyGJ89p+qoDTprNccCV/n7AJrA9mbg\nESJNPE0wSXORfe4lh3k3vKP4jQQKaWFrg1xW0ndKjt5LiUeokClRxIPcMpHxNjwp\n4JC/vQ7bYlCahYfgGIp3sbRpqUI7tu/6EgqHuvSRAoGBAL/P2INfBUTIEGBnYhzF\nyGFdKUhqyFiqgWgeIBPstaHNsEHGt/1FoDt11wu4jIPeB6KZIC7x3uypl9wTrK7C\nk70e52DAwae5XcYuC3rujxny0cN8aLwOIZJ25cuKJ8o2eEKKGOh3tCa+mA4ged3z\nqilA6js5YDq4RqOiOtIXHGsM\n-----END PRIVATE KEY-----\n",
      "client_email": "firebase-adminsdk-fbsvc@sender-4271b.iam.gserviceaccount.com",
      "client_id": "113028750749145987481",
      "auth_uri": "https://accounts.google.com/o/oauth2/auth",
      "token_uri": "https://oauth2.googleapis.com/token",
      "auth_provider_x509_cert_url": "https://www.googleapis.com/oauth2/v1/certs",
      "client_x509_cert_url": "https://www.googleapis.com/robot/v1/metadata/x509/firebase-adminsdk-fbsvc%40sender-4271b.iam.gserviceaccount.com",
      "universe_domain": "googleapis.com"
    },

    // Firebase Database URL
    FIREBASE_DATABASE_URL: process.env.FIREBASE_DATABASE_URL || 'https://humansender-3c677.firebaseio.com',

    // Server Configuration
    PORT: process.env.PORT || 5000,

    // Session Secret (change this to a random string for production)
    SESSION_SECRET: process.env.SESSION_SECRET || 'change-this-to-a-random-secret-string-for-production',

    // ===========================================
    // END OF CONFIGURATION
    // ===========================================
};
