const { MongoClient, ServerApiVersion } = require("mongodb");

const uri = `mongodb+srv://${process.env.DB_USER}:${process.env.DB_PASS}@spotrshub.nqrzaha.mongodb.net/?retryWrites=true&w=majority&appName=spotrsHub`;


const options = {
  serverApi: {
    version: ServerApiVersion.v1,
    strict: true,
    deprecationErrors: true,
  },
};

let cachedClient = null;

async function connectToDatabase() {
  if (cachedClient) {
    return cachedClient;
  }

  const client = new MongoClient(uri, options);
  await client.connect();
  cachedClient = client;
  return cachedClient;
}

module.exports = connectToDatabase;
