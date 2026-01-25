# cPanel Deployment Guide

## Step 1: Firebase Setup

1. Go to [Firebase Console](https://console.firebase.google.com/)
2. Create a new project or use an existing one
3. Go to **Project Settings** > **Service Accounts**
4. Click **Generate New Private Key**
5. Download the JSON file

## Step 2: Configure config.js

Open `config.js` and fill in your credentials:

```javascript
// Telegram Bot Configuration
TELEGRAM_BOT_TOKEN: 'your-telegram-bot-token',
TELEGRAM_CHAT_ID: 'your-telegram-chat-id',

// OpenRouter API Key
OPENROUTER_API_KEY: 'your-openrouter-api-key',

// Firebase Configuration (copy from the downloaded JSON file)
FIREBASE_CONFIG: {
    type: 'service_account',
    project_id: 'your-project-id',
    private_key_id: 'your-key-id',
    private_key: '-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----\n',
    client_email: 'firebase-adminsdk-xxxxx@your-project.iam.gserviceaccount.com',
    client_id: '123456789',
    // ... rest of the config
},

// Firebase Database URL
FIREBASE_DATABASE_URL: 'https://your-project-id.firebaseio.com',
```

## Step 3: Upload to cPanel

1. Zip all project files
2. Upload to your cPanel File Manager (usually `public_html` or a subdomain folder)
3. Extract the zip file

## Step 4: Set Up Node.js in cPanel

1. Go to cPanel > **Setup Node.js App**
2. Click **Create Application**
3. Configure:
   - Node.js version: 18.x or higher
   - Application mode: Production
   - Application root: Your folder path
   - Application URL: Your domain
   - Application startup file: `server.js`
4. Click **Create**

## Step 5: Install Dependencies

1. In the Node.js app settings, click **Run NPM Install**
2. Or use SSH: `cd /path/to/app && npm install`

## Step 6: Start the Application

1. Click **Start App** in cPanel Node.js settings
2. Or restart via SSH if needed

## Step 7: Enable Firestore in Firebase

1. Go to Firebase Console > **Firestore Database**
2. Click **Create Database**
3. Choose your region
4. Start in **test mode** for development (update rules for production)

## Troubleshooting

- If the app doesn't start, check the error logs in cPanel
- Ensure all Firebase credentials are correct
- Make sure Node.js version 18+ is selected
- Check that all files are uploaded correctly

## Getting Your API Keys

### Telegram Bot Token
1. Message @BotFather on Telegram
2. Send `/newbot` and follow instructions
3. Copy the token provided

### Telegram Chat ID
1. Add your bot to a group or start a chat
2. Send a message
3. Visit: `https://api.telegram.org/bot<YOUR_TOKEN>/getUpdates`
4. Find the `chat.id` in the response

### OpenRouter API Key
1. Go to [OpenRouter](https://openrouter.ai/)
2. Sign up and go to API Keys
3. Create a new key
