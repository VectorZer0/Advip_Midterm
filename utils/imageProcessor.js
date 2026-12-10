const sharp = require('sharp');
const { optimize } = require('svgo');

async function compressImage(file, quality = 75) {

    let compressedBuffer;

    switch (file.mimetype) {

        case 'image/jpeg':
            compressedBuffer = await sharp(file.buffer)
                .jpeg({ quality: quality })
                .toBuffer();
            break;

        case 'image/png':
            compressedBuffer = await sharp(file.buffer)
                .png({ compressionLevel: 9 })
                .toBuffer();
            break;

        case 'image/webp':
            compressedBuffer = await sharp(file.buffer, {
                animated: true
            })
                .webp({ quality: quality })
                .toBuffer();
            break;

        case 'image/gif':
            compressedBuffer = await sharp(file.buffer, {
                animated: true
            })
                .gif()
                .toBuffer();
            break;

        case 'image/svg+xml':
            const result = optimize(file.buffer.toString());
            compressedBuffer = Buffer.from(result.data);
            break;

        default:
            throw new Error('Unsupported image format.');
    }

    if (compressedBuffer.length >= file.buffer.length) {
        return file.buffer;
    }

    return compressedBuffer;
}

module.exports = { compressImage };