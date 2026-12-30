const express = require('express');
const Datastore = require('@seald-io/nedb');
const bcrypt = require('bcryptjs');
const path = require('path');
const os = require('os');

const app = express();
const PORT = process.env.PORT || 3000;

// 解析前端傳來的 JSON 資料，並設定 public 為靜態網頁資料夾
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// 初始化 NeDB 資料庫，資料會自動儲存在同目錄下的 users.db 與 leaderboard.db 檔案中
const db = new Datastore({ filename: 'users.db', autoload: true });
const leaderboardDb = new Datastore({ filename: 'leaderboard.db', autoload: true });

// 建立索引，確保帳號 (username) 不可重複
db.ensureIndex({ fieldName: 'username', unique: true });
leaderboardDb.ensureIndex({ fieldName: 'username', unique: true });

// 排行榜排序函式：
// default: 依通關次數由高至低，次數相同時依最快通關時間由短至長
// time:    依最快通關時間由短至長，時間相同時依通關次數由高至低
function sortLeaderboardEntries(entries, sortMode = 'default') {
    return entries.slice().sort((a, b) => {
        const countA = Number(a.clearCount) || 0;
        const countB = Number(b.clearCount) || 0;
        const timeA = Number.isFinite(a.bestTimeMs) ? a.bestTimeMs : Number.MAX_SAFE_INTEGER;
        const timeB = Number.isFinite(b.bestTimeMs) ? b.bestTimeMs : Number.MAX_SAFE_INTEGER;
        const dateA = a.lastClearedAt ? new Date(a.lastClearedAt).getTime() : 0;
        const dateB = b.lastClearedAt ? new Date(b.lastClearedAt).getTime() : 0;

        if (sortMode === 'time') {
            if (timeA !== timeB) return timeA - timeB;
            if (countB !== countA) return countB - countA;
            return dateA - dateB;
        }

        if (countB !== countA) return countB - countA;
        if (timeA !== timeB) return timeA - timeB;
        return dateA - dateB;
    });
}

function generateCertificateNo(nowDate) {
    const y = nowDate.getFullYear();
    const m = String(nowDate.getMonth() + 1).padStart(2, '0');
    const d = String(nowDate.getDate()).padStart(2, '0');
    const rand = String(Math.floor(1000 + Math.random() * 9000));
    return `AMG-${y}${m}${d}-${rand}`;
}

function formatLeaderboardRow(doc, rank) {
    return {
        rank,
        username: doc.username,
        clearCount: doc.clearCount,
        bestTimeMs: doc.bestTimeMs,
        lastClearTimeMs: doc.lastClearTimeMs,
        bestGraze: doc.bestGraze || 0,
        lastGraze: doc.lastGraze || 0,
        lastDodged: doc.lastDodged || 0,
        rankTitle: doc.rankTitle || '碎鏡奇蹟',
        certificateNo: doc.certificateNo || '',
        firstClearedAt: doc.firstClearedAt,
        lastClearedAt: doc.lastClearedAt
    };
}

// 【API 1】建立帳號 (註冊)
app.post('/api/register', async (req, res) => {
    const { username, password } = req.body;

    if (!username || !password) {
        return res.status(400).json({ success: false, message: '請輸入帳號與密碼' });
    }

    try {
        // 檢查帳號是否已存在
        const existingUser = await db.findOneAsync({ username });
        if (existingUser) {
            return res.status(409).json({ success: false, message: '此帳號已被註冊，請換一個試試' });
        }

        // 將密碼加密 (Salt rounds = 10)
        const hashedPassword = await bcrypt.hash(password, 10);

        // 寫入 NeDB 資料庫
        await db.insertAsync({
            username,
            password: hashedPassword,
            createdAt: new Date()
        });

        res.json({ success: true, message: '帳號建立成功！' });
    } catch (error) {
        console.error('註冊錯誤:', error);
        res.status(500).json({ success: false, message: '伺服器發生錯誤' });
    }
});

// 【API 2】用戶登入
app.post('/api/login', async (req, res) => {
    const { username, password } = req.body;

    if (!username || !password) {
        return res.status(400).json({ success: false, message: '請輸入帳號與密碼' });
    }

    try {
        // 從 NeDB 尋找該帳號
        const user = await db.findOneAsync({ username });
        if (!user) {
            return res.status(401).json({ success: false, message: '帳號或密碼錯誤' });
        }

        // 比對輸入的密碼與資料庫中的加密密碼
        const isMatch = await bcrypt.compare(password, user.password);
        if (!isMatch) {
            return res.status(401).json({ success: false, message: '帳號或密碼錯誤' });
        }

        res.json({ success: true, message: `歡迎回來，${user.username}！` });
    } catch (error) {
        console.error('登入錯誤:', error);
        res.status(500).json({ success: false, message: '伺服器發生錯誤' });
    }
});

// 【API 3】記錄玩家通關成績（更新通關次數與最快通關時間）
app.post('/api/clearances', async (req, res) => {
    if (req.body && req.body.devMode === true) {
        return res.status(403).json({ success: false, skipped: true, message: '開發者模式通關不寫入正式排行榜' });
    }

    const rawUsername = typeof req.body.username === 'string' ? req.body.username.trim() : '';
    const clearTimeMs = Math.round(Number(req.body.clearTimeMs));
    const grazeCount = Math.max(0, Math.round(Number(req.body.grazeCount) || 0));
    const dodgedCount = Math.max(0, Math.round(Number(req.body.dodgedCount) || 0));
    const rankTitle = typeof req.body.rankTitle === 'string' && req.body.rankTitle.trim()
        ? req.body.rankTitle.trim().slice(0, 30)
        : '碎鏡奇蹟';

    if (!rawUsername || rawUsername.length > 60) {
        return res.status(400).json({ success: false, message: '無效的玩家名稱' });
    }
    if (!Number.isFinite(clearTimeMs) || clearTimeMs < 1000 || clearTimeMs > 31536000000) {
        return res.status(400).json({ success: false, message: '無效的通關時間' });
    }

    try {
        const now = new Date();
        const certificateNo = generateCertificateNo(now);
        const existing = await leaderboardDb.findOneAsync({ username: rawUsername });

        let updatedDoc;
        let isNewBest = false;

        if (!existing) {
            isNewBest = true;
            updatedDoc = await leaderboardDb.insertAsync({
                username: rawUsername,
                clearCount: 1,
                bestTimeMs: clearTimeMs,
                lastClearTimeMs: clearTimeMs,
                bestGraze: grazeCount,
                lastGraze: grazeCount,
                lastDodged: dodgedCount,
                rankTitle,
                certificateNo,
                firstClearedAt: now,
                lastClearedAt: now
            });
        } else {
            const nextCount = (Number(existing.clearCount) || 0) + 1;
            const prevBest = Number.isFinite(existing.bestTimeMs) ? existing.bestTimeMs : Number.MAX_SAFE_INTEGER;
            isNewBest = clearTimeMs < prevBest;
            const nextBestTime = isNewBest ? clearTimeMs : prevBest;
            const nextBestGraze = Math.max(Number(existing.bestGraze) || 0, grazeCount);

            await leaderboardDb.updateAsync(
                { username: rawUsername },
                {
                    $set: {
                        clearCount: nextCount,
                        bestTimeMs: nextBestTime,
                        lastClearTimeMs: clearTimeMs,
                        bestGraze: nextBestGraze,
                        lastGraze: grazeCount,
                        lastDodged: dodgedCount,
                        rankTitle,
                        certificateNo,
                        lastClearedAt: now
                    }
                }
            );
            updatedDoc = await leaderboardDb.findOneAsync({ username: rawUsername });
        }

        const allEntries = await leaderboardDb.findAsync({});
        const sorted = sortLeaderboardEntries(allEntries, 'default');
        const rankIndex = sorted.findIndex((item) => item.username === rawUsername);
        const rank = rankIndex >= 0 ? rankIndex + 1 : sorted.length;

        res.json({
            success: true,
            record: formatLeaderboardRow(updatedDoc, rank),
            isNewBest,
            rank,
            totalPlayers: sorted.length
        });
    } catch (error) {
        console.error('記錄通關成績錯誤:', error);
        res.status(500).json({ success: false, message: '無法儲存通關紀錄' });
    }
});

// 【API 4】取得玩家通關排行榜（預設按通關次數高→低、通關時間短→長排行）
app.get('/api/leaderboard', async (req, res) => {
    const sortMode = req.query.sort === 'time' ? 'time' : 'default';
    const queryUser = typeof req.query.username === 'string' ? req.query.username.trim() : '';

    try {
        const allEntries = await leaderboardDb.findAsync({});
        const sorted = sortLeaderboardEntries(allEntries, sortMode);
        const leaderboard = sorted.map((doc, idx) => formatLeaderboardRow(doc, idx + 1));

        const currentUser = queryUser
            ? leaderboard.find((row) => row.username === queryUser) || null
            : null;

        res.json({
            success: true,
            sort: sortMode,
            totalPlayers: leaderboard.length,
            leaderboard,
            currentUser
        });
    } catch (error) {
        console.error('讀取排行榜錯誤:', error);
        res.status(500).json({ success: false, message: '無法讀取排行榜資料' });
    }
});

// 啟動伺服器
app.listen(PORT, () => {
    console.log(`伺服器已啟動（電腦）：http://localhost:${PORT}`);
    const nets = os.networkInterfaces();
    for (const name of Object.keys(nets)) {
        for (const net of nets[name] || []) {
            if (net.family === 'IPv4' && !net.internal) {
                console.log(`同 Wi-Fi 手機連線：http://${net.address}:${PORT}`);
            }
        }
    }
});