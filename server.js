const express = require('express');
const Datastore = require('@seald-io/nedb');
const bcrypt = require('bcryptjs');
const path = require('path');

const app = express();
const PORT = 3000;

// 解析前端傳來的 JSON 資料，並設定 public 為靜態網頁資料夾
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// 初始化 NeDB 資料庫，資料會自動儲存在同目錄下的 users.db 檔案中
const db = new Datastore({ filename: 'users.db', autoload: true });

// 建立索引，確保帳號 (username) 不可重複
db.ensureIndex({ fieldName: 'username', unique: true });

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

// 啟動伺服器
app.listen(PORT, () => {
    console.log(`伺服器已啟動：http://localhost:${PORT}`);
});