const mongoose = require('mongoose');

const compressionSchema = new mongoose.Schema({
    fileType: {
        type: String,
        required: true,
        enum: ['image/jpeg', 'image/png', 'image/webp',
               'image/gif', 'image/svg+xml']
    },
    originalSize: {
        type: Number,
        required: true,
        min: 1
    },
    compressedSize: {
        type: Number,
        required: true,
        min: 1
    },
    quality: {
        type: Number,
        required: true,
        min: 10,
        max: 100
    },
    savedPercentage: {
        type: Number,
        required: true,
        min: 0,
        max: 100
    },
    createdAt: {
        type: Date,
        default: Date.now
    }
});

module.exports = mongoose.model('Compression', compressionSchema);