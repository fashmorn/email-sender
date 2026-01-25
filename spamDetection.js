const natural = require('natural');
const dns = require('dns').promises;
const axios = require('axios');

let pLimit = null;
async function getPLimit() {
    if (!pLimit) {
        const module = await import('p-limit');
        pLimit = module.default;
    }
    return pLimit;
}

const DNSBL_LOOKUP = [
    "all.s5h.net", "b.barracudacentral.org", "bl.spamcop.net", "blacklist.woody.ch",
    "bogons.cymru.com", "cbl.abuseat.org", "cdl.anti-spam.org.cn", "combined.abuse.ch",
    "db.wpbl.info", "dnsbl-1.uceprotect.net", "dnsbl-2.uceprotect.net", "dnsbl-3.uceprotect.net",
    "dnsbl.anticaptcha.net", "dnsbl.dronebl.org", "dnsbl.inps.de", "dnsbl.sorbs.net",
    "drone.abuse.ch", "duinv.aupads.org", "dul.dnsbl.sorbs.net", "dyna.spamrats.com",
    "dynip.rothen.com", "http.dnsbl.sorbs.net", "ips.backscatterer.org", "ix.dnsbl.manitu.net",
    "korea.services.net", "misc.dnsbl.sorbs.net", "noptr.spamrats.com", "orvedb.aupads.org",
    "pbl.spamhaus.org", "proxy.bl.gweep.ca", "psbl.surriel.com", "relays.bl.gweep.ca",
    "relays.nether.net", "sbl.spamhaus.org", "short.rbl.jp", "singular.ttk.pte.hu",
    "smtp.dnsbl.sorbs.net", "socks.dnsbl.sorbs.net", "spam.abuse.ch", "spam.dnsbl.anonmails.de",
    "spam.dnsbl.sorbs.net", "spam.spamrats.com", "spambot.bls.digibase.ca", "spamrbl.imp.ch",
    "spamsources.fabel.dk", "ubl.lashback.com", "ubl.unsubscore.com", "virus.rbl.jp",
    "web.dnsbl.sorbs.net", "wormrbl.imp.ch", "xbl.spamhaus.org", "z.mailspike.net",
    "zen.spamhaus.org", "zombie.dnsbl.sorbs.net"
];

const SCAM_SUBJECT_KEYWORDS = [
    "win", "free", "urgent", "act now", "limited time", "exclusive", "deal", "discount", "save now",
    "last chance", "cash prize", "bonus", "instant", "hurry", "offer expires", "million dollars",
    "guaranteed", "100% free", "no risk", "you're a winner", "congratulations", "jackpot",
    "claim your prize", "verify your account", "account suspended", "account limited", "update required",
    "login now", "security alert", "password reset", "unauthorized access", "payment on hold",
    "confirm your account", "resolve now", "authenticate", "verification", "verify",
    "action required", "suspicious activity", "account issue", "immediate action", "secure your account",
    "payment issue", "login attempt", "update your details", "alert", "locked account", "confirm",
    "suspicious sign-in", "account verification", "office 365", "onedrive", "azure", "microsoft account",
    "sign-in attempt", "account locked", "storage full", "review activity", "your account needs to be verified"
];

const SCAM_BODY_KEYWORDS = [
    "click here", "login now", "verify your account", "update your info", "payment required",
    "urgent action", "account locked", "security alert", "unclaimed funds", "password reset",
    "click this link", "bank account", "social security", "personal info", "free gift", "win cash",
    "no cost", "million dollars", "lottery", "cheap meds", "viagra", "cialis", "pharmacy",
    "weight loss", "earn money", "work from home", "get rich", "amazing offer", "buy now",
    "order today", "special promotion", "unsubscribe", "http://", "https://", "bit.ly", "tinyurl",
    "call now", "text back", "credit card", "invoice", "overdue", "debt", "mortgage", "insurance",
    "loan", "casino", "gambling", "adult", "xxx", "miracle", "cure", "risk-free",
    "paypal account", "account verification", "secure your account", "account suspension",
    "unauthorized transaction", "update payment", "confirm details",
    "microsoft account", "office 365", "outlook", "onedrive", "azure", "sign-in attempt",
    "verify your identity", "secure login", "microsoft security", "your account needs to be verified", "your account need to be verified"
];

const SUSPICIOUS_SENDER_NAMES = [
    "admin", "support", "no-reply", "noreply", "service", "team", "info", "do-not-reply", "system",
    "webmaster", "customer service", "helpdesk", "winner", "promo", "deal", "alert", "security",
    "urgent", "notification", "prize", "survey", "marketing", "sales", "offers", "rewards",
    "account verify", "verification team", "paypal security", "account support", "secure team",
    "microsoft account team", "office 365 support", "outlook security", "onedrive team",
    "azure admin", "microsoft security team", "account verification", "office365", "office 365"
];

const SUSPICIOUS_EMAIL_PATTERNS = [
    /\d{5,}/,
    /[^@]+@[^@]+\.[^@]+[^a-zA-Z]/,
    /(support|admin|service|no-reply|noreply|verify|security)@.*\d/,
    /[^@]{20,}@.*/,
    /noreply@.*paypal\.com/i,
    /(verify|security|account)@.*(paypal|bank|finance).*\..*/i,
    /(noreply|verify|security|account|support)@.*(chase|bankofamerica|wellsfargo|citibank|citi|usbank|pnc|tdbank|td|capitalone|53|truist|regions|key|huntington|ally|discover)\..*/i,
    /(noreply|verify|security|account|support)@.*(navyfederal|ncsecu|penfed|schoolsfirstfcu|becu|americafirst|alliantcreditunion|macu|suncoastcreditunion|rbfcu|firsttechfed|golden1|onpointcu|esl|unfcu|patelco|wingsfinancial|pffcu|aacreditunion|broadviewfcu)\..*/i,
    /(noreply|verify|security|account|support)@.*(microsoft|office365|outlook|onedrive|azure|m365|account\.microsoft|login\.microsoftonline)\..*/i
];

const TRUSTED_DOMAINS = new Set([
    "microsoft.com", "outlook.com", "office365.com", "onedrive.com", "azure.com",
    "paypal.com", "chase.com", "bankofamerica.com", "wellsfargo.com", "citibank.com",
    "citi.com", "usbank.com", "pnc.com", "tdbank.com", "td.com", "capitalone.com",
    "53.com", "truist.com", "regions.com", "key.com", "huntington.com", "ally.com",
    "discover.com", "navyfederal.org", "ncsecu.org", "penfed.org", "schoolsfirstfcu.org",
    "becu.org", "americafirst.com", "alliantcreditunion.org", "alliantcreditunion.com",
    "macu.com", "suncoastcreditunion.com", "rbfcu.org", "firsttechfed.com", "golden1.com",
    "onpointcu.com", "esl.org", "unfcu.org", "patelco.org", "wingsfinancial.com",
    "pffcu.org", "aacreditunion.org", "broadviewfcu.com"
]);

const SCAM_FEED_URL = "https://raw.githubusercontent.com/mitchellkrogza/Phishing.Database/master/phishing-domains-ACTIVE.txt";

const SAMPLE_DATA = [
    { label: "ham", text: "Hi John, our meeting is scheduled for tomorrow at 10 AM. Please review the attached agenda. Regards, Sarah" },
    { label: "ham", text: "Dear Emily, your invoice for $150 is due by April 30. View details at /invoice. Thanks, Mike" },
    { label: "ham", text: "Hello Tom, thanks for your order! Track your package at /track-order. Best, Lisa" },
    { label: "ham", text: "Hi Sarah, reminder: your subscription renews on May 1. Manage your plan at /account. Regards, Team" },
    { label: "ham", text: "Dear John, we've updated our privacy policy. Read more at /privacy. Contact us with questions. - Support" },
    { label: "ham", text: "Hello Emily, join us for our webinar on May 10 at 2 PM. Register at /webinar. Thanks, Mark" },
    { label: "ham", text: "Hi Tom, your appointment is confirmed for April 25 at 3 PM. Reschedule at /appointments. Best, Clinic Team" },
    { label: "ham", text: "Dear Sarah, your feedback helps us improve. Take our survey at /survey. Thank you! - Customer Service" },
    { label: "ham", text: "Hello John, your account statement is ready. Download it at /statement. Regards, Finance Team" },
    { label: "ham", text: "Hi Emily, welcome to our newsletter! Unsubscribe at /unsubscribe if you prefer. Best, Marketing Team" },
    { label: "ham", text: "Dear Tom, your recent purchase qualifies for a loyalty discount. Redeem at /rewards. Thanks, Rewards Team" },
    { label: "ham", text: "Hi Sarah, your support ticket has been resolved. View details at /support. Contact us if needed. - Helpdesk" },
    { label: "ham", text: "Hello John, our team meeting is rescheduled to April 28. Details at /calendar. Regards, Manager" },
    { label: "ham", text: "Dear Emily, your membership benefits are updated. Explore at /benefits. Best, Membership Team" },
    { label: "ham", text: "Hi Tom, thank you for your donation. Receipt available at /donation. Sincerely, Charity Team" },
    { label: "spam", text: "You've won $1,000,000! Click here to claim now!" },
    { label: "spam", text: "Cheap Viagra online, buy now and save 50%!!!" },
    { label: "spam", text: "Urgent: Your account is locked, login now to unlock: http://bit.ly/xyz" },
    { label: "spam", text: "Free iPhone giveaway, limited time only—act fast!" },
    { label: "spam", text: "Earn $5000/week from home, no experience needed! Click here." },
    { label: "spam", text: "Congratulations! You're our lucky winner, claim your prize now!" },
    { label: "spam", text: "Act fast: 90% off all items today only! Order here: https://tinyurl.com/sale" },
    { label: "spam", text: "Verify your PayPal account now or lose access! Urgent action required." },
    { label: "spam", text: "Get rich quick! Invest $100 and earn millions—guaranteed!" },
    { label: "spam", text: "Your invoice is overdue, pay now to avoid penalties: http://pay.me/123" },
    { label: "spam", text: "Lose 20 pounds in 2 days with this miracle cure! Buy now!" },
    { label: "spam", text: "Credit card offer: 0% interest, apply today!!!" },
    { label: "spam", text: "Unclaimed funds waiting for you—click to claim your $5000!" },
    { label: "spam", text: "Security alert: Update your password now at http://secure-login.com" },
    { label: "spam", text: "Work from home and make millions—no risk, start today!" },
    { label: "spam", text: "Your PayPal account has been limited. Verify now at https://paypal-verify.com" },
    { label: "spam", text: "Urgent: Confirm your PayPal account details to avoid suspension!" },
    { label: "spam", text: "PayPal security alert: Unauthorized access detected, click here to secure your account." },
    { label: "spam", text: "Your PayPal payment is on hold. Update your information now!" },
    { label: "spam", text: "PayPal: Your account needs verification. Click to resolve: http://bit.ly/paypal-secure" },
    { label: "spam", text: "Chase Security Alert: Your account has been limited. Verify now at /verify-account" },
    { label: "spam", text: "Bank of America: Unauthorized access detected. Secure your account: https://bofa-secure.com" },
    { label: "spam", text: "Wells Fargo: Your account is locked. Click to unlock: http://wellsfargo-login.net" },
    { label: "spam", text: "Citibank: Urgent action required! Verify your account at /citibank-verify" },
    { label: "spam", text: "Capital One: Payment on hold. Update details now: https://capitalone-verify.com" },
    { label: "spam", text: "Navy Federal: Your account is at risk. Verify now at /navyfederal-verify" },
    { label: "spam", text: "Alliant Credit Union: Security alert! Update your account: https://alliantcreditunion-secure.com" },
    { label: "spam", text: "PenFed: Account locked. Click to resolve: http://penfed-login.org" },
    { label: "spam", text: "Microsoft: Your account has been compromised. Verify now at /verify-account" },
    { label: "spam", text: "Urgent: Suspicious sign-in attempt detected. Secure your Microsoft account: https://microsoft-secure-login.com" },
    { label: "spam", text: "Office 365: Your account is locked. Click to unlock: http://office365-verify.net" },
    { label: "spam", text: "OneDrive: Your storage is full. Update your account now at /onedrive-secure" },
    { label: "spam", text: "Microsoft Security Alert: Unauthorized access detected. Verify your identity: https://account-microsoft.com" },
    { label: "spam", text: "Outlook: Action required! Confirm your account to avoid suspension: http://outlook-security.org" },
    { label: "spam", text: "Azure: Your account needs verification. Click here to resolve: /azure-verify" },
    { label: "spam", text: "Microsoft 365: Password reset required. Update now: https://m365-login.com" },
    { label: "spam", text: "Your Microsoft account will be deactivated. Verify now at http://bit.ly/microsoft-verify" },
    { label: "spam", text: "Office 365: Review recent activity to secure your account: https://office365-protect.com" }
];

let classifier = null;
let classifierInitialized = false;
let classifierInitPromise = null;
let scamDomains = new Set();
let lastFeedUpdate = 0;
const FEED_CACHE_DURATION = 6 * 60 * 60 * 1000;

function initClassifier() {
    if (classifierInitialized) return;
    classifier = new natural.BayesClassifier();
    SAMPLE_DATA.forEach(item => {
        classifier.addDocument(item.text.toLowerCase(), item.label);
    });
    classifier.train();
    classifierInitialized = true;
    console.log('Spam classifier trained with', SAMPLE_DATA.length, 'samples');
}

async function ensureInitialized() {
    if (classifierInitialized) return;
    if (classifierInitPromise) return classifierInitPromise;
    classifierInitPromise = new Promise(resolve => {
        initClassifier();
        fetchScamFeed().catch(console.error).finally(resolve);
    });
    return classifierInitPromise;
}

async function fetchScamFeed() {
    const now = Date.now();
    if (now - lastFeedUpdate < FEED_CACHE_DURATION && scamDomains.size > 0) {
        return scamDomains;
    }
    
    try {
        const response = await axios.get(SCAM_FEED_URL, { timeout: 10000 });
        const domains = new Set(
            response.data.split('\n')
                .map(line => line.trim().toLowerCase())
                .filter(line => line && !line.startsWith('#'))
        );
        scamDomains = domains;
        lastFeedUpdate = now;
        console.log('Phishing feed updated:', domains.size, 'domains loaded');
        return domains;
    } catch (error) {
        console.error('Failed to fetch scam feed:', error.message);
        return scamDomains;
    }
}

async function checkBlacklist(senderEmail) {
    const blacklistStatus = {};
    let reversedIp = null;
    
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!senderEmail || !emailRegex.test(senderEmail)) {
        blacklistStatus['dns_resolution'] = 'No valid sender domain';
        return { blacklistStatus, blacklistScore: 0, listedCount: 0 };
    }
    
    const senderDomain = senderEmail.split('@')[1];
    
    try {
        const addresses = await dns.resolve4(senderDomain);
        if (addresses && addresses.length > 0) {
            const ip = addresses[0];
            reversedIp = ip.split('.').reverse().join('.');
        }
    } catch (error) {
        blacklistStatus['dns_resolution'] = `Could not resolve: ${senderDomain}`;
        return { blacklistStatus, blacklistScore: 0, listedCount: 0 };
    }
    
    if (!reversedIp) {
        return { blacklistStatus, blacklistScore: 0, listedCount: 0 };
    }
    
    const limitFn = await getPLimit();
    const limit = limitFn(8);
    const checkPromises = DNSBL_LOOKUP.map(dnsbl => 
        limit(async () => {
            const query = `${reversedIp}.${dnsbl}`;
            try {
                await dns.resolve4(query);
                return { dnsbl, status: 'Listed' };
            } catch (e) {
                return { dnsbl, status: 'Clean' };
            }
        })
    );
    
    const results = await Promise.all(checkPromises);
    results.forEach(({ dnsbl, status }) => {
        blacklistStatus[dnsbl] = status;
    });
    
    const listedCount = Object.values(blacklistStatus).filter(s => s === 'Listed').length;
    const blacklistScore = Math.min(listedCount * 0.15, 1.5);
    
    return { blacklistStatus, blacklistScore, listedCount };
}

async function checkSpamScore(content, senderEmail = '', subject = '', senderName = '', settingsDict = {}) {
    await ensureInitialized();
    
    const scamDomainsSet = await fetchScamFeed();
    
    const contentLower = content.toLowerCase();
    const subjectLower = subject.toLowerCase();
    const senderEmailLower = senderEmail.toLowerCase();
    const senderNameLower = senderName.toLowerCase();
    
    const headerFlags = [];
    const subjectFlags = [];
    const emailFlags = [];
    const senderNameFlags = [];
    const bodyFlags = [];
    
    const mlResult = classifier.classify(contentLower);
    const mlClassifications = classifier.getClassifications(contentLower);
    const spamProb = mlClassifications.find(c => c.label === 'spam')?.value || 0;
    const hamProb = mlClassifications.find(c => c.label === 'ham')?.value || 0;
    const normalizedSpamProb = spamProb / (spamProb + hamProb);
    const contentMlScore = normalizedSpamProb * 3.0;
    
    let headerScore = 0;
    if (settingsDict.unsubscribeLink || settingsDict.unsubscribeEmail) {
        headerScore -= 1.5;
        headerFlags.push('List-Unsubscribe configured (GOOD: -1.5)');
    } else if (!contentLower.includes('unsubscribe')) {
        headerScore += 0.5;
        headerFlags.push('Missing List-Unsubscribe header (+0.5)');
    }
    headerScore = Math.max(-1.5, Math.min(headerScore, 2.5));
    
    let subjectScore = 0;
    for (const keyword of SCAM_SUBJECT_KEYWORDS) {
        if (subjectLower.includes(keyword)) {
            subjectScore += 0.6;
            subjectFlags.push(`Subject contains '${keyword}' (+0.6)`);
        }
    }
    if (/[!?]{2,}/.test(subject)) {
        subjectScore += 0.5;
        subjectFlags.push('Excessive punctuation in subject (+0.5)');
    }
    if (subject === subject.toUpperCase() && subject.length > 5) {
        subjectScore += 0.5;
        subjectFlags.push('Subject in all caps (+0.5)');
    }
    subjectScore = Math.min(subjectScore, 2.5);
    
    let emailScore = 0;
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (senderEmailLower && emailRegex.test(senderEmailLower)) {
        for (const pattern of SUSPICIOUS_EMAIL_PATTERNS) {
            if (pattern.test(senderEmailLower)) {
                emailScore += 1.0;
                emailFlags.push('Email matches suspicious pattern (+1.0)');
                break;
            }
        }
        
        const emailParts = senderEmailLower.split('@');
        if (emailParts.length === 2) {
            const localPart = emailParts[0];
            const domain = emailParts[1];
            
            const genericDomains = ['gmail.com', 'yahoo.com', 'hotmail.com', 'outlook.com'];
            if (genericDomains.includes(domain)) {
                if (localPart.length > 15 || /\d/.test(localPart)) {
                    emailScore += 0.8;
                    emailFlags.push('Generic domain with long/random local part (+0.8)');
                }
            }
            
            if (scamDomainsSet.has(domain) && !TRUSTED_DOMAINS.has(domain)) {
                emailScore += 2.0;
                emailFlags.push('Sender domain listed in phishing database (+2.0)');
            }
            
            if (TRUSTED_DOMAINS.has(domain)) {
                emailScore = Math.max(0, emailScore - 1.0);
                emailFlags.push('Sender domain is trusted (GOOD: -1.0)');
            }
        }
    } else {
        emailScore += 1.0;
        emailFlags.push('No valid sender email provided (+1.0)');
    }
    emailScore = Math.min(emailScore, 3.0);
    
    let senderNameScore = 0;
    for (const name of SUSPICIOUS_SENDER_NAMES) {
        if (senderNameLower.includes(name)) {
            senderNameScore += 0.6;
            senderNameFlags.push(`Sender name contains '${name}' (+0.6)`);
        }
    }
    if (/\d+/.test(senderName)) {
        senderNameScore += 0.5;
        senderNameFlags.push('Sender name contains numbers (+0.5)');
    }
    if (senderName && senderName === senderName.toUpperCase() && senderName.length > 3) {
        senderNameScore += 0.5;
        senderNameFlags.push('Sender name in all caps (+0.5)');
    }
    senderNameScore = Math.min(senderNameScore, 2.0);
    
    let bodyScore = 0;
    for (const keyword of SCAM_BODY_KEYWORDS) {
        if (contentLower.includes(keyword)) {
            bodyScore += 0.4;
            bodyFlags.push(`Body contains '${keyword}' (+0.4)`);
        }
    }
    
    const urlMatches = contentLower.match(/(https?:\/\/[^\s]+)/g) || [];
    if (urlMatches.length > 0 || /bit\.ly|tinyurl/i.test(contentLower)) {
        bodyScore += 0.8;
        bodyFlags.push('Body contains absolute URL (+0.8)');
        
        for (const url of urlMatches) {
            try {
                const urlDomain = new URL(url).hostname.toLowerCase();
                if (scamDomainsSet.has(urlDomain) && !TRUSTED_DOMAINS.has(urlDomain)) {
                    bodyScore += 1.5;
                    bodyFlags.push(`URL domain '${urlDomain}' listed in phishing database (+1.5)`);
                }
            } catch (e) {}
        }
    } else if (/\/[^\s]+/.test(contentLower)) {
        bodyScore = Math.max(0, bodyScore - 0.5);
        bodyFlags.push('Body uses relative URL (GOOD: -0.5)');
    }
    
    if (/[\$€£]\d+/.test(content)) {
        bodyScore += 0.5;
        bodyFlags.push('Body contains currency symbol with amount (+0.5)');
    }
    
    if ((content.match(/!/g) || []).length > 3) {
        bodyScore += 0.5;
        bodyFlags.push('Excessive exclamation marks in body (+0.5)');
    }
    
    if (/(dear|hello|hi)\s+[a-z]+/i.test(contentLower)) {
        bodyScore = Math.max(0, bodyScore - 0.5);
        bodyFlags.push('Body contains personalized greeting (GOOD: -0.5)');
    }
    bodyScore = Math.min(bodyScore, 3.0);
    
    const { blacklistStatus, blacklistScore, listedCount } = await checkBlacklist(senderEmailLower);
    
    let totalScore = contentMlScore + subjectScore + emailScore + senderNameScore + bodyScore + blacklistScore + headerScore;
    totalScore = Math.max(0, Math.min(totalScore, 10.0));
    
    const threshold = 5.0;
    const suspiciousThreshold = 3.5;
    
    let classification;
    if (totalScore >= threshold) {
        classification = 'Likely spam';
    } else if (totalScore >= suspiciousThreshold) {
        classification = 'Suspicious';
    } else {
        classification = 'Probably safe';
    }
    
    const report = 
        `Analysis:\n` +
        `- Machine Learning Prediction: ${mlResult} (Spam Probability: ${normalizedSpamProb.toFixed(2)})\n` +
        `- Header Flags: ${headerFlags.length > 0 ? headerFlags.join(', ') : 'None'}\n` +
        `- Subject Flags: ${subjectFlags.length > 0 ? subjectFlags.join(', ') : 'None'}\n` +
        `- Sender Email Flags: ${emailFlags.length > 0 ? emailFlags.join(', ') : 'None'}\n` +
        `- Sender Name Flags: ${senderNameFlags.length > 0 ? senderNameFlags.join(', ') : 'None'}\n` +
        `- Message Body Flags: ${bodyFlags.length > 0 ? bodyFlags.join(', ') : 'None'}\n` +
        `- Blacklist Listings: ${listedCount}/${DNSBL_LOOKUP.length}\n` +
        `- Scores: ML=${contentMlScore.toFixed(1)}, Header=${headerScore.toFixed(1)}, Subject=${subjectScore.toFixed(1)}, Email=${emailScore.toFixed(1)}, Name=${senderNameScore.toFixed(1)}, Body=${bodyScore.toFixed(1)}, Blacklist=${blacklistScore.toFixed(1)}\n` +
        `Total Score: ${totalScore.toFixed(1)}/${threshold} - ${classification}`;
    
    return {
        success: true,
        score: parseFloat(totalScore.toFixed(1)),
        threshold: threshold,
        content_result: classification,
        ml_result: mlResult,
        spam_probability: parseFloat(normalizedSpamProb.toFixed(2)),
        blacklist_count: listedCount,
        blacklist_total: DNSBL_LOOKUP.length,
        blacklist_status: blacklistStatus,
        report: report,
        scores: {
            ml: parseFloat(contentMlScore.toFixed(1)),
            header: parseFloat(headerScore.toFixed(1)),
            subject: parseFloat(subjectScore.toFixed(1)),
            email: parseFloat(emailScore.toFixed(1)),
            senderName: parseFloat(senderNameScore.toFixed(1)),
            body: parseFloat(bodyScore.toFixed(1)),
            blacklist: parseFloat(blacklistScore.toFixed(1))
        },
        flags: {
            header: headerFlags,
            subject: subjectFlags,
            email: emailFlags,
            senderName: senderNameFlags,
            body: bodyFlags
        }
    };
}

module.exports = {
    checkSpamScore,
    checkBlacklist,
    fetchScamFeed,
    DNSBL_LOOKUP,
    TRUSTED_DOMAINS
};
