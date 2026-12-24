import express from 'express';
import cors from 'cors';
import path from 'path';
import fs from 'fs';
import { apiRouter } from './routes/api.js';
const app = express();
const PORT = Number(process.env.PORT || 3001);
app.use(cors());
app.use(express.json({ limit: '5mb' }));
app.use('/api', apiRouter);
const clientDist = path.resolve(process.cwd(), 'dist', 'client');
if (fs.existsSync(clientDist)) {
    app.use(express.static(clientDist));
    app.get('*', (_req, res) => {
        res.sendFile(path.join(clientDist, 'index.html'));
    });
}
app.listen(PORT, () => {
    console.log(`Rubik Ultimate server listening on http://localhost:${PORT}`);
});
export { app };
