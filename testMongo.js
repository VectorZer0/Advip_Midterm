
require("dotenv").config();
const { MongoClient } = require("mongodb");

const uri = process.env.MONGODB_URI;
const client = new MongoClient(uri);

async function testConnection() {
    try {
        await client.connect();
        console.log("Connected to MongoDB!");

        await client.db("admin").command({ ping: 1 });
        console.log("Ping successful!");
    } catch (error) {
        console.log("Connection failed:", error.message);
    } finally {
        await client.close();
    }
}

testConnection();
