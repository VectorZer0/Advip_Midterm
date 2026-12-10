const { rateLimit } = require('express-rate-limit');
const bcrypt = require('bcrypt');
const session = require('express-session');
const { MongoStore } = require('connect-mongo');
const User = require('./models/user');
const Feedback = require('./models/feedback');
const Compression = require('./models/compression');
require('dotenv').config();
const mongoose = require('mongoose');
const nunjucks = require('nunjucks');
const express = require('express');
const path = require('path');
const multer = require('multer');
const { compressImage } = require('./utils/imageProcessor');
const crypto = require('crypto');


const app = express();
nunjucks.configure(path.join(__dirname, 'views'), {
    autoescape: true,
    express: app,
    noCache: true
});
const compressedFiles = new Map();
const PORT = process.env.PORT || 3000;

app.use(express.urlencoded({ extended: true }));
app.set('trust proxy', 1);

app.use(session({
    secret: process.env.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,

    store: MongoStore.create({
        mongoUrl: process.env.MONGODB_URI,
        dbName: 'presscompress'
    }),

    cookie: {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'strict',
        maxAge: 60 * 60 * 1000
    }
}));

app.use(express.static(path.join(__dirname, 'public'), {
index: false
}));

const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
        fileSize: 5 * 1024 * 1024,
        files: 10
    }
});

app.get('/', (req, res) => {
    res.render('index.njk');
});

app.get('/about', (req, res) => {
    res.render('about.njk', {
        formats: ['JPG', 'JPEG', 'PNG', 'SVG', 'GIF', 'WEBP']
    });
});

app.get('/contact', (req, res) => {
    res.render('contact.njk', {
        success: req.query.success === 'true',
        error: req.query.error === 'true'
            ? 'Unable to submit feedback. Please check your details.'
            : null
    });
});

const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 5,
    skipSuccessfulRequests: true,
    message: 'Too many login attempts. Please try again later.'
});

function requireAdmin(req, res, next) {
    if (!req.session.userId || req.session.role !== 'admin') {
        return res.redirect('/admin/login');
    }
    next();
}

app.get('/admin/login', (req, res) => {
    res.render('login.njk');
});

app.post('/admin/login', loginLimiter, async (req, res) => {
    try {
        const username = req.body.username;
        const password = req.body.password;

        if (typeof username !== 'string' ||
            typeof password !== 'string') {
            return res.status(400).render('login.njk', {
                error: 'Invalid username or password.'
            });
        }

        const user = await User.findOne({
            username: username,
            role: 'admin'
        });

        if (!user) {
            return res.status(401).render('login.njk', {
                error: 'Invalid username or password.'
            });
        }

        const isMatch = await bcrypt.compare(
            password, user.passwordHash
        );

        if (!isMatch) {
            return res.status(401).render('login.njk', {
                error: 'Invalid username or password.'
            });
        }

        req.session.regenerate((error) => {
            if (error) {
                return res.status(500).send('Login failed.');
            }

            req.session.userId = user._id.toString();
            req.session.role = user.role;

            req.session.save((error) => {
                if (error) {
                    return res.status(500).send('Login failed.');
                }

                res.redirect(303, '/admin/dashboard');
            });
        });

    } catch (error) {
        console.error(error.message);
        res.status(500).send('Login failed.');
    }
});

app.get('/admin/dashboard', requireAdmin, async (req, res) => {
    res.set('Cache-Control', 'no-store');

    try {
        const feedbacks = await Feedback.find()
            .sort({ createdAt: -1 })
            .limit(20);

        const compressions = await Compression.find()
            .sort({ createdAt: -1 })
            .limit(20);
        
        const totalFeedbacks = await Feedback.countDocuments();
        const totalCompressions = await Compression.countDocuments();
        const stats = await Compression.aggregate([
            {
                $group: {
                    _id: null,
                    totalOriginalSize: { $sum: "$originalSize" },
                    totalCompressedSize: { $sum: "$compressedSize" },
                    averageSaved: { $avg: "$savedPercentage" }
                }
            }
        ]);
        const totalSaved = stats.length > 0
        ? stats[0].totalOriginalSize - stats[0].totalCompressedSize
        : 0;

        const averageSaved = stats.length > 0
        ? stats[0].averageSaved.toFixed(2)
        : 0;

        res.render('dashboard.njk', {
            feedbacks: feedbacks,
            compressions: compressions,
            totalFeedbacks: totalFeedbacks,
            totalCompressions: totalCompressions,
            totalSaved: (totalSaved / 1024).toFixed(2),
            averageSaved: averageSaved
    });     

    } catch (error) {
        console.error(error.message);
        res.status(500).send('Unable to load dashboard.');
    }
});

app.post('/admin/logout', requireAdmin, (req, res) => {
    req.session.destroy((error) => {
        if (error) {
            return res.status(500).send('Logout failed.');
        }

        res.clearCookie('connect.sid');
        res.redirect(303, '/admin/login');
    });
});

app.post('/contact', async (req, res) => {
    try {
        const feedback = new Feedback({
            name: req.body.name,
            email: req.body.email,
            subject: req.body.subject,
            message: req.body.message
        });

        await feedback.save();
        res.redirect(303, '/contact?success=true');
    } catch (error) {
        console.error(error.message);
        res.redirect(303, '/contact?error=true');
    }
});
app.get('/api/info', (req, res) => {
    const format = req.query.format || 'all';

    res.json({
        message: 'Press & Compress server is running.',
        requestedFormat: format
    });
});

app.get('/api/getName', (req, res) => {
    res.set('Access-Control-Allow-Origin', '*');
    res.json({
        name: 'Press & Compress'
    });
});

app.get('/api/getImage', (req, res) => {
    res.set('Access-Control-Allow-Origin', '*');

    res.sendFile(path.join(__dirname, 'public', 'webpage.png'));
});

app.post('/upload', upload.array('files', 10), async (req, res) => {

    if (!req.files || req.files.length === 0) {
        return res.status(400).json({
            error: 'Please select at least one file.'
        });
    }

    const quality = Number(req.body.quality ?? 75);

    if (!Number.isInteger(quality) || quality < 10 || quality > 100) {
        return res.status(400).json({
            error: 'Quality must be an integer between 10 and 100.'
        });
    }

    try {
        const files = [];

        for (const file of req.files) {

            const compressedBuffer = await compressImage(file, quality);

            const originalSize = file.size;
            const compressedSize = compressedBuffer.length;

            const savedPercentage =
                ((originalSize - compressedSize) / originalSize) * 100;
                const compression = new Compression({
                fileType: file.mimetype,
                originalSize: originalSize,
                compressedSize: compressedSize,
                quality: quality,
                savedPercentage: savedPercentage
                });

            await compression.save();

            const fileId = crypto.randomUUID();

            compressedFiles.set(fileId, {
                buffer: compressedBuffer,
                name: 'compressed-' + file.originalname
            });

            setTimeout(() => {
                compressedFiles.delete(fileId);
            }, 5 * 60 * 1000);

            files.push({
                name: file.originalname,
                originalSize: originalSize,
                compressedSize: compressedSize,
                savedPercentage: savedPercentage.toFixed(2),
                downloadUrl: '/download/' + fileId
            });
        }

        res.json({
            message: 'Files compressed successfully.',
            files: files
        });

    } catch (error) {
        console.error(error.message);

        res.status(500).json({
            error: 'File compression failed.'
        });
    }
});

app.get('/download/:id', (req, res) => {

    const fileId = req.params.id;

    const file = compressedFiles.get(fileId);

    if (!file) {
        return res.status(404).send(
            'File not found or download has expired.'
        );
    }

    res.attachment(file.name);
    res.setHeader('Content-Type', 'application/octet-stream');
    res.send(file.buffer);
});
app.get('/download-all', async (req, res) => {

    const ids = String(req.query.ids || '').split(',');

    if (ids.length > 50) {
        return res.status(400).send('Too many files.');
    }
    const files = [];

    for (const id of ids) {
        const file = compressedFiles.get(id);
        if (!file) {
            return res.status(404).send(
                'File not found or download has expired.'
            );
        }
        files.push(file);
    }

    const { ZipArchive } = await import('archiver');
    const archive = new ZipArchive({
        store: true
    });

    archive.on('error', (error) => {
        console.error(error.message);
        if (!res.headersSent) {
            res.status(500).send('ZIP creation failed.');
        } else {
            res.destroy(error);
        }
    });

    res.attachment('compressed-files.zip');
    archive.pipe(res);

    for (let i = 0; i < files.length; i++) {
        const safeName = files[i].name.replace(/[\\/]/g, '_');
        archive.append(files[i].buffer, {
            name: (i + 1) + '-' + safeName
        });
    }

    await archive.finalize();
});

app.use((req, res) => {
    res.status(404).send(`
        <h1>404 - Page Not Found</h1>
        <p>The page you requested does not exist.</p>
        <a href="/">Return Home</a>
    `);
});

app.use((err, req, res, next) => {
    console.error(err.message);

    if (res.headersSent) {
        return next(err);
    }

    if (err instanceof multer.MulterError) {
        return res.status(400).json({
            error: 'Upload failed. Check the file size and number of files.'
        });
    }

    res.status(500).send(`
        <h1>500 - Server Error</h1>
        <p>Something went wrong. Please try again.</p>
        <a href="/">Return Home</a>`);
});

async function startServer() {
    try {
        await mongoose.connect(process.env.MONGODB_URI, {
            dbName: 'presscompress'
        });

        console.log('Connected to MongoDB');

        app.listen(PORT, '0.0.0.0', () => {
            console.log('Press & Compress running on port ' + PORT);
        });

    } catch (error) {
        console.error('MongoDB connection failed:', error.message);
    }
}

startServer();