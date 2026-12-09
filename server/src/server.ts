import 'dotenv/config';
import app from "./app.js";
import { ensureDatabaseReady } from "./db/ensureDatabaseReady.js";

const PORT = Number(process.env.PORT) || 3000;

ensureDatabaseReady()
  .then(() => {
    app.listen(PORT, () => {
      console.log(`Server is running on port ${PORT}`);
    });
  })
  .catch((error) => {
    console.error('Failed to prepare database on startup:', error);
    process.exitCode = 1;
  });
