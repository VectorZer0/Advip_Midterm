require('dotenv').config();

const mongoose = require('mongoose');
const bcrypt = require('bcrypt');
const User = require('./models/user');

async function createAdmin() {
    try {
        await mongoose.connect(process.env.MONGODB_URI, {
            dbName: 'presscompress'
        });

        const username = process.env.ADMIN_USERNAME;
        const password = process.env.ADMIN_PASSWORD;

        if (!username || !password) {
            throw new Error('Admin credentials are missing.');
        }

        const existingUser = await User.findOne({
            username: username
        });

        if (existingUser) {
            console.log('Admin account already exists.');
            return;
        }

        const passwordHash = await bcrypt.hash(password, 12);

        const admin = new User({
            username: username,
            passwordHash: passwordHash,
            role: 'admin'
        });

        await admin.save();

        console.log('Admin account created successfully.');

    } catch (error) {
        console.error(error.message);
    } finally {
        await mongoose.disconnect();
    }
}

createAdmin();