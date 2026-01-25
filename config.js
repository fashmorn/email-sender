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
      "project_id": "humansender-3c677",
      "private_key_id": "d94430bf25a99e0bb5c765d1cd8162453023b87c",
      "private_key": "-----BEGIN PRIVATE KEY-----\nMIIEvQIBADANBgkqhkiG9w0BAQEFAASCBKcwggSjAgEAAoIBAQDgRusZYJUuJWLO\nlDCuVE0+flYrDXLyXvltwIY5kgBUUwLxiHfJ+tk/sb6+rlRYlA7U2yDMqY6ZyMwb\nhrDQWXmTyO6fAwwdkQh9GmWHZ0mJHNCDzi2ZM4/WFIVLBiQXeMfO/urB0Kt4I5RZ\nJ7AQfCeyAarRlqwXyFd1ORmXd8ixHhbVLznKJMx/Cf2AS0HlFI977rgEoXeZW+x5\np9YH+ViJBrow0EdQgxBZzqZyCuOZIO5Vqv7WUFMBMWLa7q/udwbRfpwpEd61OjCs\nB8K5V4tUTt9SvHpl8Om5zUwKaxDtvQFBZFvXeEGuZctTiGy/WrTxsES2rgmf6LmE\nnjLa70H3AgMBAAECggEABtW+xBMH8rHOci8rvWYxxThyg3ARS/9Bq0h7kS3RUl4Z\nvF00ERAEDhOvZDSAHXnhpa1ndkyp8Ng+ZWZbtB0wanOxTV/SDeUUl1bTt9K3MvVW\ngGIhOO3qAGNBLDbORhVPknxCQfgWE4jhvikPg+kZCMCgo81hmhrebU8qhXUXMUAh\nYY8S/4tgfOnUorexpyvLN8WTIp92BLZ+nkTE2IZTtPiv+FIupounoluHKzpQIFpz\nwjXea9DM00bB5mZO4bwYV3D73Ogmo7nfRaMCGYcQpeBM3M/cJs606wkXx00iUCjx\nqTreYEpmp+WNCJAoQ9E26e8HjBxRU+mHTe1s1ZXpGQKBgQD6dqQXqvggE4hq+H1X\nkFPvOXbXoId6LfCsVw5un6mROrw6GVXTU4XyA4EsazpeY++z+4yVIP1/NJ08GjQ+\nkyYt6hkJeHkAzabDVREPhp3ekod2TERJfUDqizx6W990UFrENRIuwLmBB1sFYiUV\nRa/xQNnVGoazdoR2dEk6I76vCQKBgQDlPBcBHII55xmXbfHYeQ60KaiR/xynU+q4\n9ekCtofM/vqhU9CAaCSyVVNR7eWMxLz9CfQiABSTTC5eH8DUjH5dQTSrdNdWGWZj\nfSI+h5ctnWiVmdtl87G2iipA6/UTRaeI+rkDW3m6MNkcAzqu1vOWZr62FBLhfjKl\nL/n861mo/wKBgCP1Xo+rUx4/z6kT7eLhbLt+s4o3mNu4tsH3abIGKDEajqWEt6a0\nahmZ2TTIXEPq8yIS7lcGun5FzoEvfeqx85xJ7LhIXI7594Q5tU5WVFn9DYe1YWRv\noB9MSC2E/SrU0oMy315o+vkEVlQKiCpqq9zmI6ANw+MGE/Rxs4WuVhUJAoGAbn3h\nRLreFlTLJA9tg/8N1E9EHmMOB6VOPSrizlj26ht46OwCUvJfxcmU6Ke3fnuR8JGs\np/rL8BfHPb0mcAzsF70HSyF9bdW+YXP+Xo9ykh0OPRW1B9ZHsYm1Rie1sD1hvIfF\nR9X+vX0wGO2Biqa3MKaDhDX2x9PRS4ftgjhatjcCgYEA2fncYKmxml3p9qynvcBi\nQwJCjdkInW4tHo0VWIrpkUIEKhUJdlJ76HHcUG/1EL/G8OvkRzhHrV3gZ31Bfdew\nOFw5aAAvZZjGyOPADa19CrjU8oR4A1Q3TM2h5F8K0/Xy3f1twPt+Cb3VVgc757L7\nsfLANlBg4sPManlvijNlkXo=\n-----END PRIVATE KEY-----\n",
      "client_email": "firebase-adminsdk-fbsvc@humansender-3c677.iam.gserviceaccount.com",
      "client_id": "106163058137840051983",
      "auth_uri": "https://accounts.google.com/o/oauth2/auth",
      "token_uri": "https://oauth2.googleapis.com/token",
      "auth_provider_x509_cert_url": "https://www.googleapis.com/oauth2/v1/certs",
      "client_x509_cert_url": "https://www.googleapis.com/robot/v1/metadata/x509/firebase-adminsdk-fbsvc%40humansender-3c677.iam.gserviceaccount.com",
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
