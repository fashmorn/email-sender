const admin = require('firebase-admin');
const config = require('./config');

let db = null;
let isConfigured = false;

function checkFirebaseConfig() {
    const cfg = config.FIREBASE_CONFIG;
    return cfg && 
           cfg.project_id && 
           cfg.project_id !== 'YOUR_FIREBASE_PROJECT_ID' &&
           cfg.private_key && 
           cfg.private_key !== 'YOUR_PRIVATE_KEY_HERE' &&
           cfg.client_email && 
           cfg.client_email !== 'YOUR_CLIENT_EMAIL_HERE';
}

function initFirebase() {
    if (!checkFirebaseConfig()) {
        console.log('Firebase not configured. Please update config.js with your Firebase credentials.');
        isConfigured = false;
        return null;
    }
    
    if (!admin.apps.length) {
        try {
            admin.initializeApp({
                credential: admin.credential.cert(config.FIREBASE_CONFIG),
                databaseURL: config.FIREBASE_DATABASE_URL
            });
            db = admin.firestore();
            isConfigured = true;
            console.log('Firebase initialized successfully');
        } catch (error) {
            console.error('Firebase initialization error:', error.message);
            isConfigured = false;
            return null;
        }
    }
    return db;
}

function getDB() {
    if (!db && !isConfigured) {
        db = initFirebase();
    }
    if (!db) {
        throw new Error('Firebase not configured. Please update config.js with your Firebase credentials.');
    }
    return db;
}

async function initDatabase() {
    try {
        const database = initFirebase();
        if (database) {
            console.log('Firebase database ready');
        } else {
            console.log('Firebase database not configured - app will work without database features');
        }
    } catch (error) {
        console.log('Firebase database not configured:', error.message);
    }
}

async function createUser(username, email, passwordHash, isAdmin, status, canUseAi, canSend) {
    const database = getDB();
    const usersRef = database.collection('users');
    
    const existingUser = await usersRef.where('email', '==', email).get();
    if (!existingUser.empty) {
        throw new Error('User with this email already exists');
    }
    
    const existingUsername = await usersRef.where('username', '==', username).get();
    if (!existingUsername.empty) {
        throw new Error('Username already taken');
    }
    
    const docRef = await usersRef.add({
        username,
        email,
        password_hash: passwordHash,
        is_admin: isAdmin || false,
        status: status || 'pending',
        can_use_ai: canUseAi || false,
        can_send: canSend || false,
        active_session_id: null,
        created_at: admin.firestore.FieldValue.serverTimestamp()
    });
    
    return { id: docRef.id };
}

async function getUserByEmail(email) {
    const database = getDB();
    const snapshot = await database.collection('users').where('email', '==', email).get();
    if (snapshot.empty) return null;
    const doc = snapshot.docs[0];
    return { id: doc.id, ...doc.data() };
}

async function getUserById(id) {
    const database = getDB();
    const doc = await database.collection('users').doc(id).get();
    if (!doc.exists) return null;
    return { id: doc.id, ...doc.data() };
}

async function getAllUsers() {
    const database = getDB();
    const snapshot = await database.collection('users').orderBy('created_at', 'desc').get();
    return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
}

async function updateUser(id, updates) {
    const database = getDB();
    await database.collection('users').doc(id).update(updates);
}

async function deleteUser(id) {
    const database = getDB();
    await database.collection('users').doc(id).delete();
}

async function getUserCount() {
    try {
        const database = getDB();
        const snapshot = await database.collection('users').get();
        return snapshot.size;
    } catch (error) {
        return 0;
    }
}

async function getPinnedMessages() {
    try {
        const database = getDB();
        const snapshot = await database.collection('pinned_messages')
            .orderBy('created_at', 'desc')
            .limit(10)
            .get();
        return snapshot.docs.map(doc => ({
            text: doc.data().message,
            timestamp: doc.data().created_at?.toDate() || new Date()
        }));
    } catch (error) {
        return [];
    }
}

async function addPinnedMessage(message) {
    const database = getDB();
    await database.collection('pinned_messages').add({
        message,
        created_at: admin.firestore.FieldValue.serverTimestamp()
    });
}

async function clearPinnedMessages() {
    const database = getDB();
    const snapshot = await database.collection('pinned_messages').get();
    const batch = database.batch();
    snapshot.docs.forEach(doc => batch.delete(doc.ref));
    await batch.commit();
}

async function createCampaign(campaignData) {
    const database = getDB();
    const campaignId = campaignData.id;
    await database.collection('email_campaigns').doc(campaignId).set({
        ...campaignData,
        created_at: admin.firestore.FieldValue.serverTimestamp()
    });
    return { id: campaignId };
}

async function getCampaignById(id) {
    const database = getDB();
    const doc = await database.collection('email_campaigns').doc(id).get();
    if (!doc.exists) return null;
    return { id: doc.id, ...doc.data() };
}

async function getCampaignsByUserId(userId, limit = 5) {
    const database = getDB();
    const snapshot = await database.collection('email_campaigns')
        .where('user_id', '==', userId)
        .orderBy('created_at', 'desc')
        .limit(limit)
        .get();
    return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
}

async function getActiveCampaignByUserId(userId) {
    const database = getDB();
    const snapshot = await database.collection('email_campaigns')
        .where('user_id', '==', userId)
        .where('status', '==', 'running')
        .orderBy('created_at', 'desc')
        .limit(1)
        .get();
    if (snapshot.empty) return null;
    const doc = snapshot.docs[0];
    return { id: doc.id, ...doc.data() };
}

async function updateCampaign(id, updates) {
    const database = getDB();
    await database.collection('email_campaigns').doc(id).update(updates);
}

module.exports = {
    initFirebase,
    getDB,
    initDatabase,
    createUser,
    getUserByEmail,
    getUserById,
    getAllUsers,
    updateUser,
    deleteUser,
    getUserCount,
    getPinnedMessages,
    addPinnedMessage,
    clearPinnedMessages,
    createCampaign,
    getCampaignById,
    getCampaignsByUserId,
    getActiveCampaignByUserId,
    updateCampaign,
    isFirebaseConfigured: () => isConfigured
};
