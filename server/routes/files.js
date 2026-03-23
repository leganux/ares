const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const p2pManager = require('../p2p/p2p-manager');

// Ensure directories exist
const ensureDirectories = () => {
    const dirs = [
        path.join(__dirname, '../../shared'),
        path.join(__dirname, '../../downloads')
    ];
    
    dirs.forEach(dir => {
        if (!fs.existsSync(dir)) {
            fs.mkdirSync(dir, { recursive: true });
        }
    });
};

// Create directories on startup
ensureDirectories();

// Configure multer for file uploads
const storage = multer.diskStorage({
    destination: function (req, file, cb) {
        const sharedPath = path.join(__dirname, '../../shared');
        cb(null, sharedPath);
    },
    filename: function (req, file, cb) {
        // Sanitize filename
        const sanitizedName = file.originalname.replace(/[^a-zA-Z0-9.-]/g, '_');
        cb(null, sanitizedName);
    }
});

const upload = multer({ 
    storage: storage,
    limits: {
        fileSize: 1024 * 1024 * 1024 // 1GB limit
    }
});

// Share a file
router.post('/share', upload.single('file'), async (req, res) => {
    try {
        console.log('Received file upload request');
        console.log('Request headers:', req.headers);
        console.log('Request body:', req.body);
        console.log('Request file:', req.file);

        if (!req.file) {
            console.error('No file in request');
            return res.status(400).json({ error: 'No file uploaded' });
        }

        // Validate file type
        const allowedTypes = ['audio/mpeg', 'audio/mp4', 'audio/wav', 'audio/ogg'];
        if (!allowedTypes.includes(req.file.mimetype)) {
            console.error('Invalid file type:', req.file.mimetype);
            fs.unlinkSync(req.file.path); // Clean up invalid file
            return res.status(400).json({ 
                error: 'Invalid file type',
                details: `Only audio files are allowed. Received: ${req.file.mimetype}`
            });
        }

        // Ensure shared directory exists
        const sharedPath = path.join(__dirname, '../../shared');
        if (!fs.existsSync(sharedPath)) {
            console.log('Creating shared directory:', sharedPath);
            try {
                fs.mkdirSync(sharedPath, { recursive: true, mode: 0o755 });
            } catch (error) {
                console.error('Failed to create shared directory:', error);
                fs.unlinkSync(req.file.path); // Clean up on error
                return res.status(500).json({
                    error: 'Server configuration error',
                    details: 'Failed to create shared directory'
                });
            }
        }

        console.log('File details:', {
            originalname: req.file.originalname,
            mimetype: req.file.mimetype,
            size: req.file.size,
            path: req.file.path
        });

        const filePath = path.resolve(req.file.path);
        console.log('Resolved absolute path:', filePath);

        // Verify file was saved
        if (!fs.existsSync(filePath)) {
            console.error('File not found at path:', filePath);
            return res.status(500).json({ 
                error: 'File upload failed',
                details: 'File was not saved correctly to disk'
            });
        }

        // Verify file size and get stats
        let stats;
        try {
            stats = fs.statSync(filePath);
            if (stats.size === 0) {
                fs.unlinkSync(filePath); // Clean up empty file
                return res.status(400).json({
                    error: 'Invalid file',
                    details: 'File is empty'
                });
            }
        } catch (error) {
            console.error('Error checking file stats:', error);
            return res.status(500).json({
                error: 'File verification failed',
                details: error.message || 'Could not verify file integrity'
            });
        }

        // Share file via P2P
        console.log('Attempting to share file via P2P manager...');
        try {
            const fileInfo = await p2pManager.shareFile(filePath);
            console.log('File shared successfully:', fileInfo);
            res.json(fileInfo);
        } catch (error) {
            console.error('P2P sharing failed:', error);
            // Clean up the uploaded file
            try {
                fs.unlinkSync(filePath);
            } catch (unlinkError) {
                console.error('Failed to clean up file after P2P error:', unlinkError);
            }
            throw error; // Re-throw to be caught by outer catch
        }
    } catch (error) {
        console.error('Error in /share route:', error);
        console.error('Error stack:', error.stack);
        res.status(500).json({ 
            error: 'Failed to share file',
            details: error.message,
            stack: process.env.NODE_ENV === 'development' ? error.stack : undefined
        });
    }
});

// Get shared files list
router.get('/shared', (req, res) => {
    try {
        const files = p2pManager.getSharedFiles();
        res.json(files);
    } catch (error) {
        console.error('Error getting shared files:', error);
        res.status(500).json({ error: 'Failed to get shared files' });
    }
});

// Search files
router.get('/search', (req, res) => {
    try {
        const query = req.query.q || '';
        const results = p2pManager.searchFiles(query);
        res.json(results);
    } catch (error) {
        console.error('Error searching files:', error);
        res.status(500).json({ error: 'Failed to search files' });
    }
});

// Start download
router.post('/download', async (req, res) => {
    try {
        const { magnetURI, fileName } = req.body;
        console.log('Download request:', { magnetURI, fileName });

        if (!magnetURI || !fileName) {
            return res.status(400).json({ 
                error: 'Missing required parameters',
                received: { magnetURI, fileName }
            });
        }

        // Sanitize filename
        const sanitizedFileName = fileName.replace(/[^a-zA-Z0-9.-]/g, '_');
        const downloadInfo = await p2pManager.downloadFile(magnetURI, sanitizedFileName);
        console.log('Download started:', downloadInfo);
        res.json(downloadInfo);
    } catch (error) {
        console.error('Error starting download:', error);
        res.status(500).json({ 
            error: 'Failed to start download',
            details: error.message
        });
    }
});

// Get download progress
router.get('/download/:id/progress', (req, res) => {
    try {
        const progress = p2pManager.getDownloadProgress(req.params.id);
        if (!progress) {
            return res.status(404).json({ error: 'Download not found' });
        }
        res.json(progress);
    } catch (error) {
        console.error('Error getting download progress:', error);
        res.status(500).json({ error: 'Failed to get download progress' });
    }
});

// Get active downloads
router.get('/downloads', (req, res) => {
    try {
        const downloads = p2pManager.getActiveDownloads();
        res.json(downloads);
    } catch (error) {
        console.error('Error getting downloads:', error);
        res.status(500).json({ error: 'Failed to get downloads' });
    }
});

module.exports = router;
