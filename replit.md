# Email Sender Application

## Overview
This is an email sender application with user authentication, AI-powered letter generation, spam detection, and Telegram bot integration. The app uses Firebase Firestore for database storage and is designed to run on cPanel hosting.

## Configuration
All configuration is done in the `config.js` file. You need to set:

1. **Telegram Bot Token** - Get from @BotFather on Telegram
2. **Telegram Chat ID** - The chat ID where notifications go
3. **OpenRouter API Key** - For AI letter generation
4. **Firebase Config** - Firebase service account credentials

## Project Structure
- `server.js` - Main Express server
- `config.js` - Configuration file (edit your API keys here)
- `firebase-db.js` - Firebase Firestore database helper
- `spamDetection.js` - Spam score detection
- `*.html` - Frontend pages (login, signup, home, admin)
- `style.css` - Styling
- `script.js` - Frontend JavaScript

## Dependencies
- Express.js - Web framework
- Firebase Admin SDK - Database
- Nodemailer - Email sending
- bcryptjs - Password hashing
- express-session with file store - Session management
- axios - HTTP requests
- multer - File uploads

## cPanel Deployment
See `README-CPANEL.md` for detailed deployment instructions.

## Key Features
- User registration and login with admin approval
- Email sending with SMTP configuration
- AI-powered letter/subject generation
- Email validation (Microsoft accounts)
- Spam score checking
- Telegram chat integration
- Multi-threading support for sending
- Email templates (Google, AOL, Yahoo, PayPal, Microsoft)

## Running Locally
```bash
npm install
node server.js
```

## Recent Changes
- Converted from PostgreSQL to Firebase Firestore
- Added config.js for easy API key configuration
- Session storage changed to file-based for cPanel compatibility
- Added comprehensive README for cPanel deployment

### December 2025 - Interface Redesign
- Completely redesigned sender.html with modern UI
- Replaced Bootstrap 3 with custom CSS using CSS variables
- New features:
  - Clean header with logo, theme toggle, and navigation
  - Two-column responsive layout
  - Modern card-based design with improved spacing
  - Custom modal system (no jQuery dependency)
  - Organized settings with sections for SMTP, Reply-To, Unsubscribe, Proxy, Performance, and AI
  - Improved filter/extract modal with copy-to-email-list feature
  - Modern chat widget for admin support
- All original functionality preserved and working:
  - Email sending with multi-threading
  - SMTP configuration
  - Spam score checking
  - AI letter/subject generation
  - Email filter/extract tools
  - Form data persistence
  - Session management
