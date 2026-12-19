import { MongoClient, ServerApiVersion } from 'mongodb';

export const createMongoClient = () => {
  const uri = process.env.MONGODB_URI;
  const username = process.env.MONGODB_USERNAME;
  const password = process.env.MONGODB_PASSWORD;

  if (!uri) throw new Error('Missing MongoDB URI');
  if (username === undefined && password === undefined)
    return new MongoClient(uri, { serverApi: ServerApiVersion.v1 });
  if (!username || !password) throw new Error('Missing MongoDB credentials');

  return new MongoClient(uri, {
    auth: { password, username },
    serverApi: ServerApiVersion.v1,
  });
};
