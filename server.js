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
    res.render('contact.njk');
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

        res.render('contact.njk', {
            success: true
        });

    } catch (error) {
        console.error(error.message);

        res.render('contact.njk', {
            error: 'Unable to submit feedback. Please check your details.'
        });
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

app.get('/test-error', (req, res, next) => {
    next(new Error('Test server error'));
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