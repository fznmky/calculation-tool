const express = require('express');
const cors    = require('cors');
const path    = require('path');

const app  = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Routes
const settingsRoutes = require('./routes/settings-routes');
app.use('/api/materials',     require('./routes/materials-routes'));
app.use('/api/settings',      settingsRoutes);
app.use('/api/quotations',    require('./routes/quotation-routes'));
app.use('/api/product-types', require('./routes/product-types-routes'));

// Fallback: serve index.html for any non-API route (SPA)
app.get('*', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
    console.log(`Astratech Pricing Tool running at http://localhost:${PORT}`);

    // Daily automated backup — runs every 24 hours
    const { createBackup } = settingsRoutes;
    if (typeof createBackup === 'function') {
        const runBackup = () => {
            try {
                const dest = createBackup();
                console.log(`[backup] Created: ${path.basename(dest)}`);
            } catch (err) {
                console.error('[backup] Failed:', err.message);
            }
        };
        // Run once 30s after startup (let DB initialise), then every 24h
        setTimeout(runBackup, 30_000);
        setInterval(runBackup, 24 * 60 * 60 * 1000);
    }
});
