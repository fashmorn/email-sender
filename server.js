const express = require('express');
const nodemailer = require('nodemailer');
const multer = require('multer');
const cors = require('cors');
const axios = require('axios');
const FormData = require('form-data');
const { SocksProxyAgent } = require('socks-proxy-agent');
const crypto = require('crypto');
const dns = require('dns').promises;
const path = require('path');
const fs = require('fs');
const bcrypt = require('bcryptjs');
const session = require('express-session');
const FileStore = require('session-file-store')(session);
const cron = require('node-cron');

const config = require('./config');
const firebaseDB = require('./firebase-db');

const app = express();
const PORT = config.PORT;

const activeJobs = new Map();
const scheduledJobs = new Map();

function parseAIEmailCommand(prompt) {
    const result = {
        action: null,
        schedule: null,
        timezone: null,
        maxEmails: null,
        stopOnError: true,
        stopAfterCount: null
    };
    
    const promptLower = prompt.toLowerCase();
    
    if (promptLower.includes('send email') || promptLower.includes('send emails') || promptLower.includes('start sending')) {
        result.action = 'send';
    } else if (promptLower.includes('stop sending') || promptLower.includes('stop email') || promptLower.includes('pause sending')) {
        result.action = 'stop';
    } else if (promptLower.includes('resume sending') || promptLower.includes('continue sending')) {
        result.action = 'resume';
    } else if (promptLower.includes('status') || promptLower.includes('progress')) {
        result.action = 'status';
    }
    
    const timeWithMinutesPattern = /at\s+(\d{1,2}):(\d{2})\s*(am|pm)?/i;
    const timeWithoutMinutesPattern = /at\s+(\d{1,2})\s*(am|pm)/i;
    const standaloneTimePattern = /(\d{1,2}):(\d{2})\s*(am|pm)?/i;
    
    let match = promptLower.match(timeWithMinutesPattern);
    if (match) {
        let hours = parseInt(match[1]);
        const minutes = parseInt(match[2]);
        const ampm = match[3];
        
        if (ampm) {
            if (ampm.toLowerCase() === 'pm' && hours !== 12) hours += 12;
            if (ampm.toLowerCase() === 'am' && hours === 12) hours = 0;
        }
        
        result.schedule = { hours, minutes };
    } else {
        match = promptLower.match(timeWithoutMinutesPattern);
        if (match) {
            let hours = parseInt(match[1]);
            const ampm = match[2];
            
            if (ampm.toLowerCase() === 'pm' && hours !== 12) hours += 12;
            if (ampm.toLowerCase() === 'am' && hours === 12) hours = 0;
            
            result.schedule = { hours, minutes: 0 };
        } else {
            match = promptLower.match(standaloneTimePattern);
            if (match) {
                let hours = parseInt(match[1]);
                const minutes = parseInt(match[2]);
                const ampm = match[3];
                
                if (ampm) {
                    if (ampm.toLowerCase() === 'pm' && hours !== 12) hours += 12;
                    if (ampm.toLowerCase() === 'am' && hours === 12) hours = 0;
                }
                
                result.schedule = { hours, minutes };
            }
        }
    }
    
    const timezonePatterns = [
        /\b(WAT|GMT|UTC|EST|PST|CST|IST|CET|EET|JST|KST|AEST|NZST)\b/i,
        /\b(africa|asia|europe|america|pacific|australia)\/\w+/i,
        /\b(asia\s+time|african\s+time|european\s+time|american\s+time)\b/i
    ];
    
    for (const pattern of timezonePatterns) {
        const match = prompt.match(pattern);
        if (match) {
            result.timezone = match[0].toUpperCase();
            break;
        }
    }
    
    const countPatterns = [
        /send\s+(?:just\s+)?(\d+)\s+emails?/i,
        /(\d+)\s+emails?\s+(?:only|max|maximum)/i,
        /only\s+(\d+)\s+emails?/i,
        /maximum\s+of\s+(\d+)/i
    ];
    
    for (const pattern of countPatterns) {
        const match = prompt.match(pattern);
        if (match) {
            result.maxEmails = parseInt(match[1]);
            result.stopAfterCount = result.maxEmails;
            break;
        }
    }
    
    const stopPatterns = [
        /stop\s+after\s+sending\s+(\d+)/i,
        /stop\s+after\s+(\d+)\s+emails?/i,
        /stop\s+when\s+(\d+)/i
    ];
    
    for (const pattern of stopPatterns) {
        const match = prompt.match(pattern);
        if (match) {
            result.stopAfterCount = parseInt(match[1]);
            break;
        }
    }
    
    if (promptLower.includes('stop if smtp fail') || 
        promptLower.includes('stop on error') || 
        promptLower.includes('stop when smtp') ||
        promptLower.includes('stop if error') ||
        promptLower.includes('stop sending if smtp')) {
        result.stopOnError = true;
    }
    
    if (promptLower.includes('stop when sent to all') || 
        promptLower.includes('send to all') ||
        promptLower.includes('all emails')) {
        result.stopAfterCount = null;
    }
    
    return result;
}

function getTimezoneOffset(timezone) {
    const offsets = {
        'WAT': 1, 'GMT': 0, 'UTC': 0, 'EST': -5, 'PST': -8, 
        'CST': -6, 'IST': 5.5, 'CET': 1, 'EET': 2, 'JST': 9,
        'KST': 9, 'AEST': 10, 'NZST': 12, 'ASIA TIME': 8
    };
    return offsets[timezone] || 0;
}

async function getPinnedMessagesFromDB() {
    try {
        return await firebaseDB.getPinnedMessages();
    } catch (err) {
        console.error('Error getting pinned messages:', err.message);
        return [];
    }
}

async function addPinnedMessageToDB(message) {
    try {
        await firebaseDB.addPinnedMessage(message);
    } catch (err) {
        console.error('Error adding pinned message:', err.message);
    }
}

async function clearPinnedMessagesFromDB() {
    try {
        await firebaseDB.clearPinnedMessages();
    } catch (err) {
        console.error('Error clearing pinned messages:', err.message);
    }
}

const emailTemplates = {
    google: `<html lang=en>
   <head>
      <meta content="date=no" name="format-detection">
      <meta content="email=no" name="format-detection">
      <style>.awl a {color: #FFFFFF; text-decoration: none;}.abml a {color: #000000; font-family: Roboto-Medium,Helvetica,Arial,sans-serif; font-weight: bold; text-decoration: none;}.adgl a {color: rgba(0, 0, 0, 0.87); text-decoration: none;}.afal a {color: #b0b0b0; text-decoration: none;}@media screen and (min-width: 600px) {.v2sp {padding: 6px 30px 0px;} .v2rsp {padding: 0px 10px;}}</style>
   </head>
   <body bgcolor="#FFFFFF" style="margin: 0; padding: 0;">
      <table border=0 cellpadding=0 cellspacing=0 height="100%" style="min-width: 348px;" width="100%">
         <tbody>
            <tr height=32px></tr>
            <tr align=center>
               <td>
                  <table border=0 cellpadding=0 cellspacing=0 style="padding-bottom: 20px; max-width: 600px; min-width: 220px;">
                     <tbody>
                        <tr>
                           <td>
                              <table cellpadding=0 cellspacing=0>
                                 <tbody>
                                    <tr>
                                       <td></td>
                                       <td>
                                          <table border=0 cellpadding=0 cellspacing=0 style="direction: ltr; padding-bottom: 7px;" width="100%">
                                             <tbody>
                                                <tr>
                                                   <td align=left><img height=32 src="https://www.gstatic.com/accountalerts/email/googlelogo_color_188x64dp.png" style="width: 92px; height: 32px;" width=92></td>
                                                   <td align=right style="font-family: Roboto-Light,Helvetica,Arial,sans-serif;">{{USERNAME}}</td>
                                                   <td align=right width=35><img height=28 src="https://ssl.gstatic.com/ui/v1/icons/mail/profile_mask2.png" style="width: 28px; height: 28px; border-radius: 50%;;" width=28></td>
                                                </tr>
                                             </tbody>
                                          </table>
                                       </td>
                                       <td></td>
                                    </tr>
                                    <tr>
                                       <td height=5 style="background:url('https://www.gstatic.com/accountalerts/email/hodor/4-corner-nw.png') top left no-repeat;" width=6><div></div></td>
                                       <td height=5 style="background:url('https://www.gstatic.com/accountalerts/email/hodor/4-pixel-n.png') top center repeat-x;"><div></div></td>
                                       <td height=5 style="background:url('https://www.gstatic.com/accountalerts/email/hodor/4-corner-ne.png') top right no-repeat;" width=6><div></div></td>
                                    </tr>
                                    <tr>
                                       <td style="background:url('https://www.gstatic.com/accountalerts/email/hodor/4-pixel-w.png') center left repeat-y;" width=6><div></div></td>
                                       <td>
                                          <div style="font-family: Roboto-Regular,Helvetica,Arial,sans-serif;padding-left: 20px; padding-right: 20px;border-bottom: thin solid #f0f0f0; color: rgba(0,0,0,0.87); font-size: 24px;padding-bottom: 38px;padding-top: 40px;text-align: center; word-break: break-word;">
                                             <div class=v2sp>{{TITLE}}<br><a style="font-family: Roboto-Regular,Helvetica,Arial,sans-serif;color: rgba(0,0,0,0.87); font-size: 16px; line-height: 1.8;">[-email-]</a></div>
                                          </div>
                                          <div style="font-family: Roboto-Regular,Helvetica,Arial,sans-serif; font-size: 13px; color: rgba(0,0,0,0.87); line-height: 1.6;padding-left: 20px; padding-right: 20px;padding-bottom: 32px; padding-top: 24px;">
                                             <div class=v2sp>
                                                {{CONTENT}}
                                                <div style="padding-top: 24px; text-align: center;">
                                                   <a href="{{BUTTON_LINK}}" style="display:inline-block; text-decoration: none;" target="_blank">
                                                      <table border=0 cellpadding=0 cellspacing=0 style="background-color: #4184F3; border-radius: 2px; min-width: 90px;">
                                                         <tbody>
                                                            <tr style="height: 6px;"></tr>
                                                            <tr>
                                                               <td style="padding-left: 8px; padding-right: 8px; text-align: center;">
                                                   <a href="{{BUTTON_LINK}}" style="font-family: Roboto-Regular,Helvetica,Arial,sans-serif; color: #ffffff; font-weight: 400; line-height: 20px; text-decoration: none;font-size: 13px;" target="_blank">{{BUTTON_TEXT}}</a></td></tr><tr style="height: 6px;"></tr></tbody></table></a>
                                                </div>
                                             </div>
                                          </div>
                                       </td>
                                       <td style="background:url('https://www.gstatic.com/accountalerts/email/hodor/4-pixel-e.png') center left repeat-y;" width=6><div></div></td>
                                    </tr>
                                    <tr>
                                       <td height=5 style="background:url('https://www.gstatic.com/accountalerts/email/hodor/4-corner-sw.png') top left no-repeat;" width=6><div></div></td>
                                       <td height=5 style="background:url('https://www.gstatic.com/accountalerts/email/hodor/4-pixel-s.png') top center repeat-x"><div></div></td>
                                       <td height=5 style="background:url('https://www.gstatic.com/accountalerts/email/hodor/4-corner-se.png') top left no-repeat;" width=6><div></div></td>
                                    </tr>
                                    <tr>
                                       <td></td>
                                       <td>
                                          <div style="text-align: left;">
                                             <div style="font-family: Roboto-Regular,Helvetica,Arial,sans-serif;color: rgba(0,0,0,0.54); font-size: 12px; line-height: 20px; padding-top: 10px;">
                                                <div>{{FOOTER}}</div>
                                                <div style="direction: ltr;">© {{YEAR}} Google LLC, 1600 Amphitheatre Parkway, Mountain View, CA 94043, USA</div>
                                             </div>
                                          </div>
                                       </td>
                                       <td></td>
                                    </tr>
                                 </tbody>
                              </table>
                           </td>
                        </tr>
                     </tbody>
                  </table>
               </td>
            </tr>
            <tr height=32px></tr>
         </tbody>
      </table>
   </body>
</html>`,
    aol: `<html>
<head>
    <meta charset="UTF-8">
    <style type="text/css">
        html { -webkit-text-size-adjust:none; }
        body { width:100%; margin:0 auto; padding:0; }
        li { margin-top:15px; }
    </style>
</head>
<body style="font-family:Helvetica Neue;">
<div>
    <table cellpadding="0" cellspacing="0" width="100%" bgcolor="#f4f3f8" style="table-layout:fixed; padding: 5px 10px;" dir="ltr">
        <tbody>
        <tr>
            <td align="center" valign="top" style="min-width:420px;">
                <table cellspacing="0" cellpadding="0" width="420" height="50" bgcolor="#ffffff">
                    <tr>
                        <td align="left" style="padding: 22px;">
                            <img src="https://s.yimg.com/wm/modern/images/AOL_Logo_Black.png" style="display:block; border:0; margin-top:10px;" width="100" alt="AOL"/>
                        </td>
                    </tr>
                </table>
                <table cellspacing="0" cellpadding="0" width="420" bgcolor="#ffffff">
                    <tr>
                        <td style="padding-left: 22px;">
                            <div style="font-size: 12px;">
                                <p style="color: #000000; letter-spacing: 0.5px; margin-top:15px;"><b>Hi {{USERNAME}},</b></p>
                                <p style="color: #9A9A9A; margin: 0px; line-height:20px;">[-email-]</p>
                            </div>
                        </td>
                    </tr>
                    <tr>
                        <td style="padding-left: 22px;">
                            <table cellspacing="0" cellpadding="0" width="400" style="font-size: 13px; line-height: 18px;">
                                <tr>
                                    <td valign="middle" width="340" height="72">
                                        <div style="font-size: 12px; color: #26282A; letter-spacing: 0.5px; line-height: 16px; margin-top: 15px";>
                                            <p style="margin: 0px">{{CONTENT}}</p>
                                        </div>
                                    </td>
                                </tr>
                            </table>
                        </td>
                    </tr>
                    <tr>
                        <td style="padding-left: 22px;">
                            <p style="font-family: HelveticaNeue; font-size: 12px; color: #26282A; letter-spacing: 0.5px; margin-top: 15px;">
                                <b>This sign in attempt was made on:</b>
                            </p>
                            <table cellspacing="0" cellpadding="0" width="400" style="font-family: HelveticaNeue; word-wrap: break-word; font-size: 12px; line-height: 24px; table-layout: fixed; letter-spacing: 0; color: #9A9A9A;">
                                <tr>
                                    <td style="width: 30%"><p>Date and Time:</p></td>
                                    <td style="color: #26282A; letter-spacing: -0.22px;">[-time-]</td>
                                </tr>
                            </table>
                        </td>
                    </tr>
                    <tr>
                        <td style="padding-left: 22px;">
                            <div style="font-family: HelveticaNeue; font-size: 12px; color: #26282A; letter-spacing: 0.5px; line-height: 16px;">
                                <p style="margin-top: 20px; margin-bottom: 2px;"><b>If this was you, you're all set.</b></p>
                            </div>
                        </td>
                    </tr>
                    <tr>
                        <td style="padding-left: 22px;">
                            <div style="font-family: HelveticaNeue; font-size: 12px; color: #000000; letter-spacing: 0.5px; line-height: 16px;">
                                <p style="margin-top: 30px; margin-bottom: 3px;">Thanks,</p>
                                <p style="margin: 0px;"><b>AOL</b></p>
                            </div>
                        </td>
                    </tr>
                </table>
                <table cellspacing="0" cellpadding="0" width="420" bgcolor="#ffffff" style="font-size:10px; line-height:20px; color:#000000; text-align:left;">
                    <tr>
                        <td style="padding-left: 22px; color: #878C91; padding-top: 30px;">
                            <div style="margin-bottom: 3px;">
                                <p>{{FOOTER}}</p>
                            </div>
                        </td>
                    </tr>
                </table>
            </td>
        </tr>
        </tbody>
    </table>
</div>
</body>
</html>`,
    yahoo: `<html>
<head>
    <meta charset="UTF-8">
    <style type="text/css">
        html { -webkit-text-size-adjust:none; }
        body { width:100%; margin:0 auto; padding:0; }
        p { width:280px; line-height: 20px; letter-spacing: 0.5px; }
    </style>
</head>
<body style="font-family:Helvetica Neue;">
<div>
    <table cellpadding="0" cellspacing="0" width="100%" bgcolor="#f4f3f8" style="table-layout:fixed; padding: 5px 10px;" dir="ltr">
        <tbody>
        <tr>
            <td align="center" valign="top" style="min-width:420px;">
                <table cellspacing="0" cellpadding="0" width="420" height="50" bgcolor="#ffffff">
                    <tr>
                        <td align="left" style="padding: 22px;">
                            <img src="https://s.yimg.com/wm/modern/images/Yahoo_Color_Logo.png" style="display:block; border:0; margin-top:10px;" width="100" alt="Yahoo"/>
                        </td>
                    </tr>
                </table>
                <table cellspacing="0" cellpadding="0" width="420" bgcolor="#ffffff">
                    <tr>
                        <td style="padding-left: 22px;">
                            <div style="font-size: 12px;">
                                <p style="color: #000000; margin:0px;"><b>Hello {{USERNAME}},</b></p>
                            </div>
                        </td>
                    </tr>
                    <tr>
                        <td style="padding-left: 22px;">
                            <div style="font-family: HelveticaNeue; font-size: 12px; color: #26282A; line-height: 16px;">
                                <p style="margin-top: 30px;"><b>{{TITLE}}</b></p>
                            </div>
                        </td>
                    </tr>
                    <tr>
                        <td style="padding-left: 22px;">
                            <p style="font-family: HelveticaNeue; font-size: 12px; color: #26282A; letter-spacing: 0.5px; margin-top: 30px;">
                                {{CONTENT}}
                            </p>
                            <table cellspacing="0" cellpadding="0" width="400" style="font-family: HelveticaNeue; word-wrap: break-word; font-size: 12px; line-height: 24px; table-layout: fixed; letter-spacing: 0; color: #9A9A9A;">
                                <tr>
                                    <td style="width: 30%"><p>Time</p></td>
                                    <td style="color: #26282A; letter-spacing: -0.22px;">[-time-]</td>
                                </tr>
                            </table>
                        </td>
                    </tr>
                    <tr>
                        <td style="padding-left: 22px;">
                            <div style="font-family: HelveticaNeue; font-size: 12px; color: #000000; line-height: 16px;">
                                <p style="margin-top: 30px; margin-bottom: 3px;">Thank you,</p>
                                <p style="margin: 0px;"><b>Yahoo</b></p>
                            </div>
                        </td>
                    </tr>
                </table>
                <table cellspacing="0" cellpadding="0" width="420" bgcolor="#ffffff" style="font-size:10px; line-height:20px; color:#000000; text-align:left;">
                    <tr>
                        <td style="padding-left: 22px; color: #878C91; padding-top: 30px;">
                            <div style="margin-top: 10px; margin-bottom: 3px; width: 250px;">{{FOOTER}}</div>
                        </td>
                    </tr>
                </table>
            </td>
        </tr>
        </tbody>
    </table>
</div>
</body>
</html>`,
    paypal: `<!DOCTYPE html>
<html>
<head>
    <meta charset="UTF-8">
    <style>
        body { font-family: Helvetica, Arial, sans-serif; margin: 0; padding: 0; background-color: #f5f7fa; }
    </style>
</head>
<body>
    <table width="100%" bgcolor="#f5f7fa" cellpadding="0" cellspacing="0">
        <tr>
            <td align="center" style="padding: 40px 20px;">
                <table width="600" bgcolor="#ffffff" cellpadding="0" cellspacing="0" style="border-radius: 4px;">
                    <tr>
                        <td style="padding: 30px 40px; border-bottom: 1px solid #eee;">
                            <img src="https://www.paypalobjects.com/webstatic/mktg/logo/pp_cc_mark_111x69.jpg" alt="PayPal" height="35">
                        </td>
                    </tr>
                    <tr>
                        <td style="padding: 40px;">
                            <h2 style="color: #2c2e2f; margin: 0 0 20px;">{{TITLE}}</h2>
                            <p style="color: #687173; font-size: 16px; line-height: 24px;">Hello {{USERNAME}},</p>
                            <p style="color: #687173; font-size: 16px; line-height: 24px;">{{CONTENT}}</p>
                            <table cellpadding="0" cellspacing="0" style="margin: 30px 0;">
                                <tr>
                                    <td bgcolor="#0070ba" style="border-radius: 4px; padding: 12px 30px;">
                                        <a href="{{BUTTON_LINK}}" style="color: #ffffff; text-decoration: none; font-size: 16px; font-weight: bold;">{{BUTTON_TEXT}}</a>
                                    </td>
                                </tr>
                            </table>
                        </td>
                    </tr>
                    <tr>
                        <td style="padding: 20px 40px; background: #f5f7fa; border-top: 1px solid #eee;">
                            <p style="color: #687173; font-size: 12px; margin: 0;">{{FOOTER}}</p>
                            <p style="color: #687173; font-size: 12px; margin: 10px 0 0;">© {{YEAR}} PayPal, Inc.</p>
                        </td>
                    </tr>
                </table>
            </td>
        </tr>
    </table>
</body>
</html>`,
    microsoft: `<!DOCTYPE html>
<html>
<head>
    <meta charset="UTF-8">
</head>
<body style="font-family: Segoe UI, Helvetica, Arial, sans-serif; margin: 0; padding: 0; background-color: #f2f2f2;">
    <table width="100%" bgcolor="#f2f2f2" cellpadding="0" cellspacing="0">
        <tr>
            <td align="center" style="padding: 40px 20px;">
                <table width="600" bgcolor="#ffffff" cellpadding="0" cellspacing="0">
                    <tr>
                        <td style="padding: 24px 40px;">
                            <img src="https://img-prod-cms-rt-microsoft-com.akamaized.net/cms/api/am/imageFileData/RE1Mu3b?ver=5c31" alt="Microsoft" height="24">
                        </td>
                    </tr>
                    <tr>
                        <td style="padding: 0 40px 40px;">
                            <h1 style="color: #1a1a1a; font-size: 24px; font-weight: 600; margin: 0 0 24px;">{{TITLE}}</h1>
                            <p style="color: #1a1a1a; font-size: 15px; line-height: 20px; margin: 0 0 24px;">{{CONTENT}}</p>
                            <table cellpadding="0" cellspacing="0">
                                <tr>
                                    <td bgcolor="#0067b8" style="padding: 12px 20px;">
                                        <a href="{{BUTTON_LINK}}" style="color: #ffffff; text-decoration: none; font-size: 15px; font-weight: 600;">{{BUTTON_TEXT}}</a>
                                    </td>
                                </tr>
                            </table>
                        </td>
                    </tr>
                    <tr>
                        <td style="padding: 24px 40px; border-top: 1px solid #e5e5e5;">
                            <p style="color: #737373; font-size: 12px; line-height: 16px; margin: 0;">{{FOOTER}}</p>
                            <p style="color: #737373; font-size: 12px; line-height: 16px; margin: 16px 0 0;">Microsoft Corporation, One Microsoft Way, Redmond, WA 98052</p>
                        </td>
                    </tr>
                </table>
            </td>
        </tr>
    </table>
</body>
</html>`
};

if (!fs.existsSync('./sessions')) {
    fs.mkdirSync('./sessions', { recursive: true });
}

app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));
app.use(session({
    store: new FileStore({
        path: './sessions',
        ttl: 86400,
        retries: 0
    }),
    secret: config.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    cookie: {
        secure: false,
        httpOnly: true,
        maxAge: 24 * 60 * 60 * 1000
    }
}));

function requireAuth(req, res, next) {
    if (!req.session.userId) {
        return res.status(401).json({ success: false, error: 'Not authenticated' });
    }
    next();
}

function requireAdmin(req, res, next) {
    if (!req.session.userId || !req.session.isAdmin) {
        return res.status(403).json({ success: false, error: 'Admin access required' });
    }
    next();
}

function requireAuthorized(req, res, next) {
    if (!req.session.userId) {
        return res.status(401).json({ success: false, error: 'Not authenticated' });
    }
    next();
}

app.post('/api/signup', async (req, res) => {
    try {
        const { username, email, password } = req.body;
        
        if (!username || !email || !password) {
            return res.status(400).json({ success: false, error: 'All fields are required' });
        }
        
        if (password.length < 6) {
            return res.status(400).json({ success: false, error: 'Password must be at least 6 characters' });
        }
        
        const userCount = await firebaseDB.getUserCount();
        const isFirstUser = userCount === 0;
        
        const passwordHash = await bcrypt.hash(password, 10);
        
        const result = await firebaseDB.createUser(
            username, 
            email, 
            passwordHash, 
            isFirstUser, 
            isFirstUser ? 'authorized' : 'pending', 
            isFirstUser,
            isFirstUser
        );
        
        req.session.userId = result.id;
        req.session.username = username;
        req.session.isAdmin = isFirstUser;
        
        await firebaseDB.updateUser(result.id, { active_session_id: req.sessionID });
        
        res.json({ success: true, message: 'Account created successfully', isAdmin: isFirstUser });
    } catch (error) {
        console.error('Signup error:', error);
        res.status(500).json({ success: false, error: error.message || 'Error creating account' });
    }
});

app.post('/api/login', async (req, res) => {
    try {
        const { email, password } = req.body;
        
        if (!email || !password) {
            return res.status(400).json({ success: false, error: 'Email and password are required' });
        }
        
        const user = await firebaseDB.getUserByEmail(email);
        
        if (!user) {
            return res.status(401).json({ success: false, error: 'Invalid email or password' });
        }
        
        const validPassword = await bcrypt.compare(password, user.password_hash);
        if (!validPassword) {
            return res.status(401).json({ success: false, error: 'Invalid email or password' });
        }
        
        if (user.status === 'disabled') {
            return res.status(403).json({ success: false, error: 'Your account has been disabled' });
        }
        
        req.session.userId = user.id;
        req.session.username = user.username;
        req.session.isAdmin = user.is_admin;
        
        await firebaseDB.updateUser(user.id, { active_session_id: req.sessionID });
        
        res.json({ 
            success: true, 
            message: 'Login successful',
            isAdmin: user.is_admin,
            status: user.status,
            canUseAi: user.can_use_ai
        });
    } catch (error) {
        console.error('Login error:', error);
        res.status(500).json({ success: false, error: 'Server error' });
    }
});

app.post('/api/logout', (req, res) => {
    req.session.destroy((err) => {
        if (err) {
            return res.status(500).json({ success: false, error: 'Error logging out' });
        }
        res.json({ success: true, message: 'Logged out successfully' });
    });
});

app.post('/api/forgot-password', async (req, res) => {
    try {
        const { email, newPassword } = req.body;
        
        if (!email || !newPassword) {
            return res.status(400).json({ success: false, error: 'Email and new password are required' });
        }
        
        const user = await firebaseDB.getUserByEmail(email);
        
        if (!user) {
            return res.status(404).json({ success: false, error: 'No account found with this email' });
        }
        
        const passwordHash = await bcrypt.hash(newPassword, 10);
        await firebaseDB.updateUser(user.id, { password_hash: passwordHash });
        
        res.json({ success: true, message: 'Password updated successfully' });
    } catch (error) {
        console.error('Forgot password error:', error);
        res.status(500).json({ success: false, error: 'Server error' });
    }
});

app.get('/api/user', requireAuth, async (req, res) => {
    try {
        const user = await firebaseDB.getUserById(req.session.userId);
        
        if (user) {
            res.json({ 
                success: true, 
                user: {
                    id: user.id,
                    username: user.username,
                    isAdmin: user.is_admin,
                    status: user.status,
                    canUseAi: user.can_use_ai
                }
            });
        } else {
            res.json({ success: false });
        }
    } catch (error) {
        res.status(500).json({ success: false, error: 'Server error' });
    }
});

app.get('/api/admin/users', requireAdmin, async (req, res) => {
    try {
        const users = await firebaseDB.getAllUsers();
        res.json({ success: true, users });
    } catch (error) {
        res.status(500).json({ success: false, error: 'Server error' });
    }
});

app.post('/api/admin/authorize', requireAdmin, async (req, res) => {
    try {
        const { id, canUseAi, canSend } = req.body;
        await firebaseDB.updateUser(id, { 
            status: 'authorized', 
            can_use_ai: canUseAi || false,
            can_send: canSend !== undefined ? canSend : true
        });
        res.json({ success: true, message: 'User authorized successfully' });
    } catch (error) {
        res.status(500).json({ success: false, error: 'Server error' });
    }
});

app.post('/api/admin/disable', requireAdmin, async (req, res) => {
    try {
        const { id } = req.body;
        await firebaseDB.updateUser(id, { status: 'disabled' });
        res.json({ success: true, message: 'User disabled successfully' });
    } catch (error) {
        res.status(500).json({ success: false, error: 'Server error' });
    }
});

app.post('/api/admin/delete', requireAdmin, async (req, res) => {
    try {
        const { id } = req.body;
        await firebaseDB.deleteUser(id);
        res.json({ success: true, message: 'User deleted successfully' });
    } catch (error) {
        res.status(500).json({ success: false, error: 'Server error' });
    }
});

app.post('/api/admin/toggle-ai', requireAdmin, async (req, res) => {
    try {
        const { id, canUseAi } = req.body;
        await firebaseDB.updateUser(id, { can_use_ai: canUseAi });
        res.json({ success: true, message: 'AI access updated successfully' });
    } catch (error) {
        res.status(500).json({ success: false, error: 'Server error' });
    }
});

app.post('/api/admin/toggle-send', requireAdmin, async (req, res) => {
    try {
        const { id, canSend } = req.body;
        await firebaseDB.updateUser(id, { can_send: canSend });
        res.json({ success: true, message: 'Send access updated successfully' });
    } catch (error) {
        res.status(500).json({ success: false, error: 'Server error' });
    }
});

app.post('/api/admin/users/:id/authorize', requireAdmin, async (req, res) => {
    try {
        const { id } = req.params;
        const { canUseAi, canSend } = req.body;
        await firebaseDB.updateUser(id, { 
            status: 'authorized', 
            can_use_ai: canUseAi || false,
            can_send: canSend !== undefined ? canSend : true
        });
        res.json({ success: true, message: 'User authorized successfully' });
    } catch (error) {
        res.status(500).json({ success: false, error: 'Server error' });
    }
});

app.post('/api/admin/users/:id/disable', requireAdmin, async (req, res) => {
    try {
        const { id } = req.params;
        await firebaseDB.updateUser(id, { status: 'disabled' });
        res.json({ success: true, message: 'User disabled successfully' });
    } catch (error) {
        res.status(500).json({ success: false, error: 'Server error' });
    }
});

app.post('/api/admin/users/:id/toggle-ai', requireAdmin, async (req, res) => {
    try {
        const { id } = req.params;
        const { canUseAi } = req.body;
        await firebaseDB.updateUser(id, { can_use_ai: canUseAi });
        res.json({ success: true, message: 'AI access updated successfully' });
    } catch (error) {
        res.status(500).json({ success: false, error: 'Server error' });
    }
});

app.post('/api/admin/users/:id/toggle-send', requireAdmin, async (req, res) => {
    try {
        const { id } = req.params;
        const { canSend } = req.body;
        await firebaseDB.updateUser(id, { can_send: canSend });
        res.json({ success: true, message: 'Send access updated successfully' });
    } catch (error) {
        res.status(500).json({ success: false, error: 'Server error' });
    }
});

app.post('/api/admin/users/:id/make-admin', requireAdmin, async (req, res) => {
    try {
        const { id } = req.params;
        const { isAdmin } = req.body;
        await firebaseDB.updateUser(id, { is_admin: isAdmin });
        res.json({ success: true, message: 'Admin status updated successfully' });
    } catch (error) {
        res.status(500).json({ success: false, error: 'Server error' });
    }
});

app.get('/api/check-permission', async (req, res) => {
    try {
        if (!req.session.userId) {
            return res.json({ success: false, canSend: false, canUseAi: false });
        }
        
        const user = await firebaseDB.getUserById(req.session.userId);
        
        if (user) {
            const canSend = user.can_send !== undefined ? user.can_send : true;
            res.json({ 
                success: true, 
                canSend: (canSend && user.status === 'authorized') || user.is_admin,
                canUseAi: (user.can_use_ai && user.status === 'authorized') || user.is_admin,
                isAdmin: user.is_admin,
                status: user.status
            });
        } else {
            res.json({ success: false, canSend: false, canUseAi: false });
        }
    } catch (error) {
        res.status(500).json({ success: false, error: 'Server error' });
    }
});

app.get('/sender', (req, res) => {
    if (!req.session.userId) {
        return res.redirect('/login.html');
    }
    res.sendFile(path.join(__dirname, 'sender.html'));
});

app.get('/sender.html', (req, res) => {
    if (!req.session.userId) {
        return res.redirect('/login.html');
    }
    res.sendFile(path.join(__dirname, 'sender.html'));
});

app.get('/admin', (req, res) => {
    if (!req.session.userId) {
        return res.redirect('/login.html');
    }
    res.sendFile(path.join(__dirname, 'admin.html'));
});

app.get('/admin.html', (req, res) => {
    if (!req.session.userId) {
        return res.redirect('/login.html');
    }
    res.sendFile(path.join(__dirname, 'admin.html'));
});

app.use(express.static('.'));

const upload = multer({ dest: 'uploads/' });

function randString(chars, minLen = 12, maxLen = 25) {
    const length = Math.floor(Math.random() * (maxLen - minLen + 1)) + minLen;
    let result = '';
    for (let i = 0; i < length; i++) {
        result += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return result;
}

function generateMD5(string) {
    return crypto.createHash('md5').update(string).digest('hex');
}

function replaceVariables(text, email) {
    const [emailuser, emaildomain] = email.split('@');
    return text
        .replace(/\[-time-\]/g, new Date().toLocaleString())
        .replace(/\[-email-\]/g, email)
        .replace(/\[-emailuser-\]/g, emailuser || '')
        .replace(/\[-emaildomain-\]/g, emaildomain || '')
        .replace(/\[-randomletters-\]/g, randString('abcdefghijklmnopqrstuvwxyz'))
        .replace(/\[-randomstring-\]/g, randString('abcdefghijklmnopqrstuvwxyz0123456789'))
        .replace(/\[-randomnumber-\]/g, randString('0123456789'))
        .replace(/\[-randommd5-\]/g, generateMD5(randString('abcdefghijklmnopqrstuvwxyz0123456789')));
}

async function checkDNSBL(ip, dnsbl) {
    try {
        const reversedIP = ip.split('.').reverse().join('.');
        const query = `${reversedIP}.${dnsbl}`;
        await dns.resolve4(query);
        return { blacklist: dnsbl, listed: true };
    } catch (err) {
        return { blacklist: dnsbl, listed: false };
    }
}

app.get('/server-ip', async (req, res) => {
    try {
        const response = await axios.get('https://api.ipify.org?format=json');
        res.json({ ip: response.data.ip });
    } catch (error) {
        res.json({ ip: 'Unknown' });
    }
});

app.get('/check-message', async (req, res) => {
    res.json({ message: '' });
});

app.get('/check-update', async (req, res) => {
    res.json({ 
        update_available: false, 
        latest_version: '2.1',
        download_url: '' 
    });
});

app.get('/check-blacklist/:ip', async (req, res) => {
    try {
        const { ip } = req.params;
        
        if (!ip || typeof ip !== 'string') {
            return res.status(400).json({ error: 'Invalid IP address provided' });
        }

        const ipRegex = /^(\d{1,3}\.){3}\d{1,3}$/;
        if (!ipRegex.test(ip)) {
            return res.status(400).json({ error: 'Invalid IP address format' });
        }

        const dnsblList = [
            "zen.spamhaus.org",
            "b.barracudacentral.org",
            "bl.spamcop.net",
            "dnsbl.sorbs.net",
            "xbl.spamhaus.org"
        ];

        const results = await Promise.all(
            dnsblList.map(dnsbl => checkDNSBL(ip, dnsbl))
        );

        const blacklist_status = {};
        results.forEach(result => {
            blacklist_status[result.blacklist] = result.listed ? "Listed" : "Clean";
        });

        res.json({ ip, blacklist_status });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

app.post('/generate-letter', async (req, res) => {
    try {
        const { prompt, existingLetter } = req.body;
        const apiKey = config.OPENROUTER_API_KEY;
        
        if (!prompt) {
            return res.status(400).json({ success: false, error: 'Prompt is required' });
        }
        
        if (!apiKey || apiKey === 'YOUR_OPENROUTER_API_KEY_HERE') {
            return res.status(400).json({ success: false, error: 'OpenRouter API key is not configured. Please update config.js' });
        }
        
        const promptLower = prompt.toLowerCase();
        
        let templateName = null;
        let template = null;
        
        if (promptLower.includes('google template')) {
            templateName = 'google';
            template = emailTemplates.google;
        } else if (promptLower.includes('aol template')) {
            templateName = 'aol';
            template = emailTemplates.aol;
        } else if (promptLower.includes('yahoo template')) {
            templateName = 'yahoo';
            template = emailTemplates.yahoo;
        } else if (promptLower.includes('paypal template')) {
            templateName = 'paypal';
            template = emailTemplates.paypal;
        } else if (promptLower.includes('microsoft template') || promptLower.includes('office template') || promptLower.includes('outlook template')) {
            templateName = 'microsoft';
            template = emailTemplates.microsoft;
        }
        
        let systemPrompt = `You are a flexible email content generator. Follow the user's instructions exactly.

RESPONSE FORMAT: Always return a valid JSON object with these optional fields:
{
  "letter": "HTML content if user wants a letter/email generated",
  "subjects": "subject1|subject2|subject3" (pipe-separated if user wants multiple subjects),
  "senderNames": "name1|name2|name3" (pipe-separated if user wants multiple sender names),
  "subject": "single subject line",
  "senderName": "single sender name"
}

RULES:
1. Analyze what the user is asking for:
   - If they want ONLY subjects: return only "subjects" field with pipe-separated values
   - If they want ONLY sender names: return only "senderNames" field with pipe-separated values
   - If they want a letter/email: return "letter" field with HTML content
   - If they want everything: return all relevant fields
   
2. If user provides an existing letter and asks for subjects/names that match it, analyze the letter and generate appropriate matching content.

3. For letters, use these dynamic variables:
   - [-email-] for recipient's email
   - [-emailuser-] for recipient's username
   - [-emaildomain-] for recipient's domain
   - [-time-] for current date/time
   - [-randommd5-] for random MD5 hash
   
4. When generating multiple items (subjects or names), provide 3-5 variations separated by "|" unless user specifies a different count.

5. IMPORTANT: Return ONLY valid JSON, no markdown formatting or code blocks.`;

        let userMessage = prompt;
        
        if (existingLetter && existingLetter.trim()) {
            userMessage = `EXISTING LETTER CONTEXT:\n${existingLetter}\n\nUSER INSTRUCTIONS:\n${prompt}`;
        }
        
        if (template) {
            systemPrompt += `\n\nTEMPLATE MODE: User wants to use the ${templateName} template.
The template has placeholders: {{TITLE}}, {{USERNAME}}, {{CONTENT}}, {{BUTTON_TEXT}}, {{BUTTON_LINK}}, {{FOOTER}}, {{YEAR}}.
Return JSON with: title, username, content, buttonText, buttonLink, footer, subject, senderName (or subjects/senderNames if multiple requested).
For username, use "[-emailuser-]".`;
        }
        
        const response = await axios.post(
            'https://openrouter.ai/api/v1/chat/completions',
            {
                model: 'deepseek/deepseek-chat',
                messages: [
                    { role: 'system', content: systemPrompt },
                    { role: 'user', content: userMessage }
                ],
                temperature: 0.7,
                max_tokens: 3000
            },
            {
                headers: {
                    'Authorization': `Bearer ${apiKey}`,
                    'Content-Type': 'application/json',
                    'HTTP-Referer': 'https://email-sender.app',
                    'X-Title': 'Email Sender'
                },
                timeout: 60000
            }
        );
        
        if (!response.data.choices || !response.data.choices[0]) {
            return res.status(500).json({ success: false, error: 'Invalid response from AI' });
        }
        
        let aiContent = response.data.choices[0].message.content.trim();
        
        if (aiContent.startsWith('```json')) {
            aiContent = aiContent.slice(7);
        }
        if (aiContent.startsWith('```')) {
            aiContent = aiContent.slice(3);
        }
        if (aiContent.endsWith('```')) {
            aiContent = aiContent.slice(0, -3);
        }
        aiContent = aiContent.trim();
        
        let parsedContent;
        try {
            parsedContent = JSON.parse(aiContent);
        } catch (parseError) {
            return res.status(500).json({ success: false, error: 'Failed to parse AI response', raw: aiContent });
        }
        
        let finalHtml = null;
        if (template && parsedContent.title) {
            finalHtml = template
                .replace(/\{\{TITLE\}\}/g, parsedContent.title || '')
                .replace(/\{\{USERNAME\}\}/g, parsedContent.username || '[-emailuser-]')
                .replace(/\{\{CONTENT\}\}/g, parsedContent.content || '')
                .replace(/\{\{BUTTON_TEXT\}\}/g, parsedContent.buttonText || 'Click Here')
                .replace(/\{\{BUTTON_LINK\}\}/g, parsedContent.buttonLink || '#')
                .replace(/\{\{FOOTER\}\}/g, parsedContent.footer || '')
                .replace(/\{\{YEAR\}\}/g, new Date().getFullYear().toString());
        } else if (parsedContent.letter || parsedContent.html) {
            finalHtml = parsedContent.letter || parsedContent.html;
        }
        
        res.json({
            success: true,
            letter: finalHtml,
            subject: parsedContent.subject || '',
            senderName: parsedContent.senderName || '',
            subjects: parsedContent.subjects || '',
            senderNames: parsedContent.senderNames || '',
            templateUsed: templateName
        });
        
    } catch (error) {
        console.error('Generate letter error:', error.response?.data || error.message);
        res.status(500).json({ 
            success: false, 
            error: error.response?.data?.error?.message || error.message 
        });
    }
});

app.post('/validate-emails', upload.single('emailFile'), async (req, res) => {
    try {
        let emailArray = [];
        
        if (req.file) {
            const fileContent = fs.readFileSync(req.file.path, 'utf-8');
            emailArray = fileContent.split('\n').filter(e => e.trim());
        } else if (req.body.emails) {
            emailArray = Array.isArray(req.body.emails) ? req.body.emails : req.body.emails.split('\n').filter(e => e.trim());
        } else {
            return res.status(400).json({ error: 'No email file or list provided' });
        }

        const url = 'https://login.microsoftonline.com/common/GetCredentialType?mkt=en-US';
        const headers = {
            "Host": "login.microsoftonline.com",
            "Accept-Language": "en-US,en;q=0.9",
            "Connection": "close",
            "Content-Type": "application/json"
        };

        const validEmails = [];
        const invalidEmails = [];

        for (const email of emailArray) {
            if (!email.trim()) continue;

            const payload = {
                "isOtherIdpSupported": true,
                "checkPhones": false,
                "isRemoteNGCSupported": true,
                "isCookieBannerShown": false,
                "isFidoSupported": true,
                "country": "NG",
                "forceotclogin": false,
                "isExternalFederationDisallowed": false,
                "isRemoteConnectSupported": false,
                "federationFlags": 0,
                "isSignup": false,
                "flowToken": "",
                "isAccessPassSupported": true,
                "username": email.trim()
            };

            try {
                const response = await axios.post(url, payload, { headers, timeout: 10000 });
                
                if (response.data && response.data.IfExistsResult !== undefined) {
                    if (response.data.IfExistsResult === 0 || response.data.IfExistsResult === 6 || response.data.IfExistsResult === 5) {
                        validEmails.push(email.trim());
                    } else if (response.data.IfExistsResult === 1) {
                        invalidEmails.push(email.trim());
                    } else {
                        invalidEmails.push(email.trim());
                    }
                } else {
                    invalidEmails.push(email.trim());
                }
            } catch (error) {
                if (error.response && error.response.data && error.response.data.IfExistsResult !== undefined) {
                    if (error.response.data.IfExistsResult === 0 || error.response.data.IfExistsResult === 6 || error.response.data.IfExistsResult === 5) {
                        validEmails.push(email.trim());
                    } else {
                        invalidEmails.push(email.trim());
                    }
                } else {
                    invalidEmails.push(email.trim());
                }
            }

            await new Promise(resolve => setTimeout(resolve, 100));
        }

        const resultText = validEmails.join('\n');
        
        res.json({
            total: emailArray.length,
            valid: validEmails.length,
            invalid: invalidEmails.length,
            validEmails,
            invalidEmails,
            resultText
        });
    } catch (error) {
        res.status(500).json({ error: error.message, resultText: `Error: ${error.message}` });
    }
});

const spamDetection = require('./spamDetection');

app.post('/check-spam-score', async (req, res) => {
    try {
        const { email_content, sender_email, sender_name, subject, has_unsubscribe_link, has_unsubscribe_email } = req.body;

        if (!subject || !email_content) {
            return res.status(400).json({ error: 'Subject and message are required' });
        }

        const settingsDict = {
            unsubscribeLink: has_unsubscribe_link === 'yes',
            unsubscribeEmail: has_unsubscribe_email === 'yes'
        };

        const result = await spamDetection.checkSpamScore(
            email_content,
            sender_email || '',
            subject,
            sender_name || '',
            settingsDict
        );

        res.json(result);
    } catch (error) {
        console.error('Spam check error:', error);
        res.status(500).json({ error: error.message });
    }
});

app.post('/ai-email-command', requireAuthorized, async (req, res) => {
    try {
        const { prompt, emailConfig } = req.body;
        const userId = req.session.userId;
        
        if (!prompt) {
            return res.status(400).json({ success: false, error: 'Prompt is required' });
        }
        
        const parsed = parseAIEmailCommand(prompt);
        
        if (!parsed.action) {
            return res.json({ 
                success: false, 
                error: 'Could not understand the command. Try: "send emails", "stop sending", or "send 50 emails at 3pm WAT"',
                parsed 
            });
        }
        
        if (parsed.action === 'status') {
            const campaigns = await firebaseDB.getCampaignsByUserId(userId, 5);
            return res.json({ success: true, action: 'status', campaigns });
        }
        
        if (parsed.action === 'stop') {
            const activeCampaign = await firebaseDB.getActiveCampaignByUserId(userId);
            if (activeCampaign) {
                await firebaseDB.updateCampaign(activeCampaign.id, {
                    status: 'stopped',
                    completed_at: new Date()
                });
                if (activeJobs.has(activeCampaign.id)) {
                    activeJobs.get(activeCampaign.id).shouldStop = true;
                }
                return res.json({ success: true, action: 'stopped', campaignId: activeCampaign.id });
            }
            return res.json({ success: false, error: 'No active campaign to stop' });
        }
        
        if (parsed.action === 'send') {
            if (!emailConfig) {
                return res.json({ 
                    success: true, 
                    action: 'ready_to_send',
                    parsed,
                    message: 'Ready to send. Provide email configuration to start.'
                });
            }
            
            const campaignId = crypto.randomUUID();
            const configData = typeof emailConfig === 'string' ? JSON.parse(emailConfig) : emailConfig;
            
            await firebaseDB.createCampaign({
                id: campaignId,
                user_id: userId,
                status: parsed.schedule ? 'scheduled' : 'pending',
                total_emails: configData.recipients?.length || 0,
                sent_count: 0,
                success_count: 0,
                fail_count: 0,
                max_emails: parsed.maxEmails || parsed.stopAfterCount,
                stop_on_error: parsed.stopOnError,
                scheduled_time: parsed.schedule ? calculateScheduledTime(parsed.schedule, parsed.timezone) : null,
                timezone: parsed.timezone,
                results_html: '',
                config: configData
            });
            
            if (parsed.schedule) {
                const scheduledTime = calculateScheduledTime(parsed.schedule, parsed.timezone);
                const delay = scheduledTime.getTime() - Date.now();
                
                if (delay > 0) {
                    const timeoutId = setTimeout(() => {
                        startBackgroundCampaign(campaignId, userId);
                    }, delay);
                    scheduledJobs.set(campaignId, timeoutId);
                    
                    return res.json({ 
                        success: true, 
                        action: 'scheduled',
                        campaignId,
                        scheduledTime: scheduledTime.toISOString(),
                        parsed
                    });
                }
            }
            
            startBackgroundCampaign(campaignId, userId);
            
            return res.json({ 
                success: true, 
                action: 'started',
                campaignId,
                parsed
            });
        }
        
        res.json({ success: true, parsed });
    } catch (error) {
        console.error('AI email command error:', error);
        res.status(500).json({ success: false, error: error.message });
    }
});

function calculateScheduledTime(schedule, timezone) {
    const now = new Date();
    const offset = getTimezoneOffset(timezone || 'UTC');
    
    const targetTime = new Date();
    targetTime.setUTCHours(schedule.hours - offset, schedule.minutes, 0, 0);
    
    if (targetTime <= now) {
        targetTime.setDate(targetTime.getDate() + 1);
    }
    
    return targetTime;
}

async function startBackgroundCampaign(campaignId, userId) {
    try {
        const campaign = await firebaseDB.getCampaignById(campaignId);
        
        if (!campaign) return;
        
        const configData = campaign.config;
        
        await firebaseDB.updateCampaign(campaignId, {
            status: 'running',
            started_at: new Date()
        });
        
        const jobState = {
            shouldStop: false,
            sentCount: 0,
            successCount: 0,
            failCount: 0,
            resultsHtml: '<h4>Send Results</h4><table class="table table-sm"><thead><tr><th>Email</th><th>Status</th></tr></thead><tbody>'
        };
        activeJobs.set(campaignId, jobState);
        
        const recipients = configData.recipients || [];
        const maxEmails = campaign.max_emails || recipients.length;
        
        for (let i = 0; i < Math.min(recipients.length, maxEmails); i++) {
            if (jobState.shouldStop) {
                await firebaseDB.updateCampaign(campaignId, {
                    status: 'stopped',
                    completed_at: new Date(),
                    results_html: jobState.resultsHtml + '</tbody></table>',
                    sent_count: jobState.sentCount,
                    success_count: jobState.successCount,
                    fail_count: jobState.failCount
                });
                break;
            }
            
            jobState.sentCount++;
            jobState.successCount++;
            jobState.resultsHtml += `<tr><td>${recipients[i]}</td><td><span class="text-success">Sent</span></td></tr>`;
            
            await new Promise(resolve => setTimeout(resolve, 100));
        }
        
        await firebaseDB.updateCampaign(campaignId, {
            status: 'completed',
            completed_at: new Date(),
            results_html: jobState.resultsHtml + '</tbody></table>',
            sent_count: jobState.sentCount,
            success_count: jobState.successCount,
            fail_count: jobState.failCount
        });
        
        activeJobs.delete(campaignId);
        
    } catch (error) {
        console.error('Background campaign error:', error);
    }
}

const multiUpload = multer({ dest: 'uploads/' }).array('attachments', 10);

app.post('/send-email', multiUpload, async (req, res) => {
    try {
        const formData = typeof req.body.formData === 'string' ? JSON.parse(req.body.formData) : req.body.formData || req.body;
        
        const {
            recipientEmails = '',
            fromEmails = '',
            senderNames = '',
            subjects = '',
            smtps = [],
            messages = [],
            mainMessageLetter = '',
            globalSettings = {},
            messageType = '1',
            charset = 'UTF-8',
            encoding = '8bit'
        } = formData;

        const recipients = recipientEmails.split('\n').filter(e => e.trim());
        if (recipients.length === 0) {
            return res.status(400).json({ resultHtml: '<div class="alert alert-danger">No recipient emails provided</div>' });
        }

        const fromEmailList = fromEmails.split('\n').filter(e => e.trim());
        const fromNameList = senderNames.split('\n').filter(n => n.trim());
        const subjectList = subjects.split('\n').filter(s => s.trim());
        const messageList = messages.length > 0 ? messages : [mainMessageLetter];

        const useLink = globalSettings.useLink === 'yes';
        const emailSenderUrl = globalSettings.emailSenderUrl;
        const useMultiThreading = globalSettings.useMultiThreading === 'yes';
        const maxThreads = parseInt(globalSettings.maxThreads) || 5;

        let resultHtml = '<h4>Send Results</h4><table class="table table-sm"><thead><tr><th>Email</th><th>Status</th></tr></thead><tbody>';
        let successCount = 0;
        let failCount = 0;
        let smtpIndex = 0;
        let emailsSentWithCurrentSMTP = 0;

        const attachments = [];
        if (req.files && req.files.length > 0) {
            for (const file of req.files) {
                attachments.push({
                    filename: file.originalname,
                    path: file.path
                });
            }
        }

        async function sendSingleEmail(recipientEmail, index) {
            if (!recipientEmail) return;

            const fromEmail = fromEmailList.length > 0 
                ? fromEmailList[Math.floor(Math.random() * fromEmailList.length)] 
                : (useLink ? '' : smtps[smtpIndex % smtps.length]?.email || '');
            const fromName = fromNameList.length > 0 
                ? fromNameList[Math.floor(Math.random() * fromNameList.length)] 
                : 'Sender';
            const subject = subjectList.length > 0 
                ? subjectList[Math.floor(Math.random() * subjectList.length)] 
                : 'No Subject';
            const messageBody = messageList.length > 0 
                ? messageList[Math.floor(Math.random() * messageList.length)] 
                : mainMessageLetter;

            const personalizedSubject = replaceVariables(subject, recipientEmail);
            const personalizedMessage = replaceVariables(messageBody, recipientEmail);
            const personalizedFromName = replaceVariables(fromName, recipientEmail);

            const smtp = useLink ? {} : smtps[smtpIndex % smtps.length];
            const maxRetries = parseInt(globalSettings.smtpRetries) || 2;
            let retries = 0;

            while (retries <= maxRetries) {
                try {
                    if (useLink && emailSenderUrl) {
                        const linkFormData = new FormData();
                        linkFormData.append('to', recipientEmail);
                        linkFormData.append('from', fromEmail);
                        linkFormData.append('fromname', personalizedFromName);
                        linkFormData.append('subject', personalizedSubject);
                        linkFormData.append('message', personalizedMessage);
                        linkFormData.append('type', messageType);

                        await axios.post(emailSenderUrl, linkFormData, {
                            headers: linkFormData.getHeaders(),
                            timeout: 30000
                        });

                        successCount++;
                        resultHtml += `<tr><td>${recipientEmail}</td><td><span class="text-success">Sent via link</span></td></tr>`;
                    } else if (smtp) {
                        const transporterOptions = {
                            host: smtp.server,
                            port: parseInt(smtp.port) || 587,
                            secure: smtp.port === '465',
                            auth: {
                                user: smtp.email,
                                pass: smtp.password
                            },
                            tls: {
                                rejectUnauthorized: false
                            }
                        };

                        if (globalSettings.proxy && globalSettings.proxyType) {
                            let proxyUrl;
                            const proxyParts = globalSettings.proxy.split('@');
                            
                            if (proxyParts.length === 2) {
                                const [hostPort, credentials] = proxyParts;
                                proxyUrl = `${globalSettings.proxyType}://${credentials}@${hostPort}`;
                            } else {
                                proxyUrl = `${globalSettings.proxyType}://${globalSettings.proxy}`;
                            }
                            
                            transporterOptions.proxy = proxyUrl;
                            if (globalSettings.proxyType === 'socks5') {
                                const agent = new SocksProxyAgent(proxyUrl);
                                transporterOptions.tls = { agent };
                            }
                        }

                        const transporter = nodemailer.createTransport(transporterOptions);

                        const mailOptions = {
                            from: `"${personalizedFromName}" <${fromEmail || smtp.email}>`,
                            to: recipientEmail,
                            subject: personalizedSubject,
                            [messageType === '1' ? 'html' : 'text']: personalizedMessage,
                            attachments: attachments,
                            encoding: encoding,
                            headers: {
                                'Content-Type': `text/${messageType === '1' ? 'html' : 'plain'}; charset=${charset}`
                            }
                        };

                        if (globalSettings.replyToName && globalSettings.replyToEmail) {
                            mailOptions.replyTo = `"${globalSettings.replyToName}" <${globalSettings.replyToEmail}>`;
                        } else if (globalSettings.replyToEmail) {
                            mailOptions.replyTo = globalSettings.replyToEmail;
                        }

                        if (globalSettings.unsubscribeLink || globalSettings.unsubscribeEmail) {
                            const unsubscribeHeaders = [];
                            if (globalSettings.unsubscribeLink && globalSettings.unsubscribeLink.trim()) {
                                unsubscribeHeaders.push(`<${globalSettings.unsubscribeLink}>`);
                            }
                            if (globalSettings.unsubscribeEmail && globalSettings.unsubscribeEmail.trim()) {
                                unsubscribeHeaders.push(`<mailto:${globalSettings.unsubscribeEmail}>`);
                            }
                            if (unsubscribeHeaders.length > 0) {
                                mailOptions.headers['List-Unsubscribe'] = unsubscribeHeaders.join(', ');
                                mailOptions.headers['List-Unsubscribe-Post'] = 'List-Unsubscribe=One-Click';
                            }
                        }

                        await transporter.sendMail(mailOptions);
                        successCount++;
                        resultHtml += `<tr><td>${recipientEmail}</td><td><span class="text-success">Sent</span></td></tr>`;

                        emailsSentWithCurrentSMTP++;
                        const emailLimit = parseInt(smtp.emailLimit) || 50;
                        const sleepTimeSeconds = parseInt(smtp.sleepTime) || 0;
                        
                        if (emailsSentWithCurrentSMTP >= emailLimit) {
                            if (sleepTimeSeconds > 0) {
                                resultHtml += `<tr><td colspan="2"><span class="text-info">Sleeping for ${sleepTimeSeconds} seconds...</span></td></tr>`;
                                await new Promise(resolve => setTimeout(resolve, sleepTimeSeconds * 1000));
                            }
                            smtpIndex++;
                            emailsSentWithCurrentSMTP = 0;
                        }
                    }
                    break;
                } catch (error) {
                    if (retries < maxRetries) {
                        retries++;
                        resultHtml += `<tr><td>${recipientEmail}</td><td><span class="text-warning">Retry ${retries}/${maxRetries}</span></td></tr>`;
                        await new Promise(resolve => setTimeout(resolve, 2000));
                        continue;
                    }
                    
                    failCount++;
                    let errorMsg = error.message;
                    
                    if (!useLink && smtp) {
                        if (error.code === 'EAUTH' || errorMsg.includes('Invalid login') || errorMsg.includes('authentication failed')) {
                            errorMsg = `Authentication failed for ${smtp.server}`;
                        } else if (error.code === 'ECONNREFUSED') {
                            errorMsg = `Connection refused to ${smtp.server}:${smtp.port}`;
                        } else if (error.code === 'ETIMEDOUT') {
                            errorMsg = `Connection timeout to ${smtp.server}`;
                        }
                    }
                    
                    resultHtml += `<tr><td>${recipientEmail}</td><td><span class="text-danger">${errorMsg}</span></td></tr>`;
                    break;
                }
            }
        }

        if (useMultiThreading) {
            const chunks = [];
            for (let i = 0; i < recipients.length; i += maxThreads) {
                chunks.push(recipients.slice(i, i + maxThreads));
            }

            for (const chunk of chunks) {
                await Promise.all(
                    chunk.map((email, idx) => sendSingleEmail(email.trim(), idx))
                );
            }
        } else {
            for (let i = 0; i < recipients.length; i++) {
                const recipientEmail = recipients[i].trim();
                if (!recipientEmail) continue;
                await sendSingleEmail(recipientEmail, i);
            }
        }

        resultHtml += '</tbody></table>';

        if (req.files) {
            req.files.forEach(file => {
                fs.unlink(file.path, () => {});
            });
        }

        res.json({ resultHtml, successCount, failCount });
    } catch (error) {
        res.status(500).json({
            resultHtml: `<div class="alert alert-danger">Error: ${error.message}</div>`
        });
    }
});

const userMessages = new Map();
const knownUsers = new Set();
const messageToUser = new Map();
let lastProcessedUpdateId = 0;
let cachedPinnedNotifications = [];

function getTelegramCredentials() {
    return {
        botToken: config.TELEGRAM_BOT_TOKEN,
        chatId: config.TELEGRAM_CHAT_ID
    };
}

function isConfigured() {
    const { botToken, chatId } = getTelegramCredentials();
    return !!(botToken && chatId && 
              botToken !== 'YOUR_TELEGRAM_BOT_TOKEN_HERE' && 
              chatId !== 'YOUR_TELEGRAM_CHAT_ID_HERE');
}

function ensureUserExists(userId) {
    if (!knownUsers.has(userId)) {
        knownUsers.add(userId);
        userMessages.set(userId, []);
    }
}

function addMessageToUser(userId, msgData) {
    ensureUserExists(userId);
    userMessages.get(userId).push({ ...msgData });
}

function broadcastToAllUsers(msgData) {
    for (const uid of knownUsers) {
        userMessages.get(uid).push({ ...msgData });
    }
}

async function processNewTelegramUpdates() {
    const { botToken, chatId } = getTelegramCredentials();
    if (!isConfigured()) return;
    
    try {
        const response = await axios.get(
            `https://api.telegram.org/bot${botToken}/getUpdates`,
            {
                params: {
                    offset: lastProcessedUpdateId + 1,
                    timeout: 1,
                    allowed_updates: ['message']
                },
                timeout: 10000
            }
        );
        
        if (!response.data.ok || !response.data.result.length) return;
        
        for (const update of response.data.result) {
            const msg = update.message;
            if (!msg || (!msg.text && !msg.photo)) continue;
            
            const msgChatId = msg.chat.id.toString();
            if (msgChatId !== chatId.toString()) continue;
            
            if (update.update_id <= lastProcessedUpdateId) continue;
            lastProcessedUpdateId = update.update_id;
            
            const text = msg.text || '';
            const msgData = {
                update_id: update.update_id,
                message_id: msg.message_id,
                text: text,
                date: msg.date,
                from: msg.from ? msg.from.first_name : 'Admin'
            };
            
            if (msg.photo && msg.photo.length > 0) {
                const photo = msg.photo[msg.photo.length - 1];
                try {
                    const fileResponse = await axios.get(
                        `https://api.telegram.org/bot${botToken}/getFile`,
                        { params: { file_id: photo.file_id }, timeout: 10000 }
                    );
                    if (fileResponse.data.ok) {
                        const filePath = fileResponse.data.result.file_path;
                        const imageUrl = `https://api.telegram.org/file/bot${botToken}/${filePath}`;
                        msgData.image = imageUrl;
                        delete msgData.text;
                    }
                } catch (e) {
                    console.error('Error getting photo:', e.message);
                }
                
                if (msg.reply_to_message) {
                    const replyToMsgId = msg.reply_to_message.message_id;
                    let targetUserId = messageToUser.get(replyToMsgId);
                    
                    if (!targetUserId && msg.reply_to_message.text) {
                        const userMatch = msg.reply_to_message.text.match(/^\[User:\s*([^\]]+)\]/i);
                        if (userMatch) targetUserId = userMatch[1].trim();
                    }
                    if (!targetUserId && msg.reply_to_message.caption) {
                        const userMatch = msg.reply_to_message.caption.match(/^\[User:\s*([^\]]+)\]/i);
                        if (userMatch) targetUserId = userMatch[1].trim();
                    }
                    
                    if (targetUserId && msgData.image) {
                        addMessageToUser(targetUserId, msgData);
                    }
                }
                continue;
            }
            
            if (text.startsWith('/pin ')) {
                const pinContent = text.substring(5).trim();
                if (pinContent) {
                    await addPinnedMessageToDB(pinContent);
                    cachedPinnedNotifications = await getPinnedMessagesFromDB();
                }
            } else if (text.startsWith('/unpin')) {
                await clearPinnedMessagesFromDB();
                cachedPinnedNotifications = [];
            } else if (text.startsWith('/broadcast ')) {
                const broadcastContent = text.substring(11).trim();
                if (broadcastContent) {
                    broadcastToAllUsers({
                        ...msgData,
                        text: broadcastContent,
                        isBroadcast: true
                    });
                }
            } else if (text.match(/^\[To:\s*([^\]]+)\]/i)) {
                const match = text.match(/^\[To:\s*([^\]]+)\]\s*([\s\S]*)/i);
                if (match) {
                    const targetUserId = match[1].trim();
                    const actualMessage = match[2].trim();
                    if (actualMessage) {
                        addMessageToUser(targetUserId, {
                            ...msgData,
                            text: actualMessage
                        });
                    }
                }
            } else if (msg.reply_to_message) {
                const replyToMsgId = msg.reply_to_message.message_id;
                const targetUserId = messageToUser.get(replyToMsgId);
                
                if (!targetUserId && msg.reply_to_message.text) {
                    const replyText = msg.reply_to_message.text;
                    const userMatch = replyText.match(/^\[User:\s*([^\]]+)\]/i);
                    if (userMatch) {
                        const extractedUserId = userMatch[1].trim();
                        addMessageToUser(extractedUserId, {
                            ...msgData,
                            text: text
                        });
                    }
                } else if (targetUserId) {
                    addMessageToUser(targetUserId, {
                        ...msgData,
                        text: text
                    });
                }
            }
        }
    } catch (error) {
        console.error('Error processing Telegram updates:', error.message);
    }
}

app.get('/telegram/config', (req, res) => {
    res.json({ 
        success: true, 
        hasServerConfig: isConfigured(),
        message: isConfigured() ? 'Telegram configured' : 'Set Telegram credentials in config.js'
    });
});

app.post('/telegram/send', async (req, res) => {
    try {
        const { userId, message } = req.body;
        const { botToken, chatId } = getTelegramCredentials();
        
        if (!isConfigured()) {
            return res.status(400).json({ success: false, error: 'Telegram not configured. Please update config.js with your bot token and chat ID.' });
        }
        
        if (!message) {
            return res.status(400).json({ success: false, error: 'Message is required' });
        }
        
        if (!userId) {
            return res.status(400).json({ success: false, error: 'User ID is required' });
        }
        
        ensureUserExists(userId);
        
        const formattedMessage = `[User: ${userId}]\n${message}`;
        
        const response = await axios.post(
            `https://api.telegram.org/bot${botToken}/sendMessage`,
            {
                chat_id: chatId,
                text: formattedMessage,
                parse_mode: 'HTML'
            },
            { timeout: 10000 }
        );
        
        if (response.data.ok) {
            const msgId = response.data.result.message_id;
            messageToUser.set(msgId, userId);
            if (messageToUser.size > 1000) {
                const oldestKey = messageToUser.keys().next().value;
                messageToUser.delete(oldestKey);
            }
            res.json({ success: true, message_id: msgId });
        } else {
            res.json({ success: false, error: response.data.description });
        }
    } catch (error) {
        console.error('Telegram send error:', error.message);
        res.json({ success: false, error: error.message });
    }
});

app.post('/telegram/updates', async (req, res) => {
    try {
        const { userId, lastUpdateId } = req.body;
        
        if (!isConfigured()) {
            return res.json({ success: false, error: 'Telegram not configured', messages: [], pinnedNotifications: [] });
        }
        
        if (!userId) {
            return res.json({ success: false, error: 'User ID is required', messages: [], pinnedNotifications: [] });
        }
        
        ensureUserExists(userId);
        
        await processNewTelegramUpdates();
        
        const userMsgs = userMessages.get(userId) || [];
        const newMsgs = userMsgs.filter(m => m.update_id > (lastUpdateId || 0));
        
        const pinnedMessages = await getPinnedMessagesFromDB();
        
        res.json({ 
            success: true, 
            messages: newMsgs,
            pinnedNotifications: pinnedMessages
        });
    } catch (error) {
        console.error('Telegram updates error:', error.message);
        res.json({ success: false, error: error.message, messages: [], pinnedNotifications: [] });
    }
});

app.get('/telegram/pinned', async (req, res) => {
    try {
        const pinnedMessages = await getPinnedMessagesFromDB();
        res.json({ success: true, pinnedNotifications: pinnedMessages });
    } catch (error) {
        res.json({ success: true, pinnedNotifications: [] });
    }
});

const chatImageUpload = multer({ 
    storage: multer.memoryStorage(),
    limits: { fileSize: 10 * 1024 * 1024 }
});

app.post('/telegram/send-image', chatImageUpload.single('image'), async (req, res) => {
    try {
        const userId = req.body.userId;
        const { botToken, chatId } = getTelegramCredentials();
        
        if (!isConfigured()) {
            return res.status(400).json({ success: false, error: 'Telegram not configured' });
        }
        
        if (!req.file) {
            return res.status(400).json({ success: false, error: 'Image is required' });
        }
        
        if (!userId) {
            return res.status(400).json({ success: false, error: 'User ID is required' });
        }
        
        ensureUserExists(userId);
        
        const formData = new FormData();
        formData.append('chat_id', chatId);
        formData.append('caption', `[User: ${userId}]`);
        formData.append('photo', req.file.buffer, {
            filename: req.file.originalname || 'image.jpg',
            contentType: req.file.mimetype
        });
        
        const response = await axios.post(
            `https://api.telegram.org/bot${botToken}/sendPhoto`,
            formData,
            { 
                headers: formData.getHeaders(),
                timeout: 30000 
            }
        );
        
        if (response.data.ok) {
            const msgId = response.data.result.message_id;
            messageToUser.set(msgId, userId);
            res.json({ success: true, message_id: msgId });
        } else {
            res.json({ success: false, error: response.data.description });
        }
    } catch (error) {
        console.error('Telegram image send error:', error.message);
        res.json({ success: false, error: error.message });
    }
});

app.listen(PORT, '0.0.0.0', () => {
    console.log(`Email Sender Server running on http://0.0.0.0:${PORT}`);
    firebaseDB.initDatabase().catch(err => console.error('Firebase init error:', err.message));
});
