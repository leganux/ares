const express = require('express');
const http = require('http');
const socketIo = require('socket.io');
const path = require('path');
const cors = require('cors');
const bodyParser = require('body-parser');
const Datastore = require('nedb');
const fileRoutes = require('./routes/files');
const p2pManager = require('./p2p/p2p-manager');

// Initialize Express app
const app = express();
const server = http.createServer(app);
const io = socketIo(server, {
    cors: {
        origin: "*",
        methods: ["GET", "POST"]
    }
});

// Database initialization
const db = new Datastore({
    filename: path.join(__dirname, '../data/nodes.db'),
    autoload: true
});

// Middleware
app.use(cors());
app.use(bodyParser.json());
app.use(express.static(path.join(__dirname, '../client')));
app.use('/api/files', fileRoutes);

// Serve downloads directory
app.use('/downloads', express.static(path.join(__dirname, '../downloads')));

// Serve shared directory
app.use('/shared', express.static(path.join(__dirname, '../shared')));

// Store active nodes and their information
const nodes = new Map();

// Create a new node when the server starts
const createNode = (socketId) => {
    return {
        id: require('uuid').v4(),
        socketId,
        name: `Node-${Math.floor(Math.random() * 1000)}`,
        sharedFiles: [],
        connected: true,
        lastSeen: Date.now()
    };
};

// Socket.IO connection handling
io.on('connection', (socket) => {
    console.log('New client connected:', socket.id);
    
    // Create new node for this connection
    const node = createNode(socket.id);
    nodes.set(socket.id, node);

    // Notify all clients about the new node
    io.emit('node-joined', {
        id: node.id,
        name: node.name
    });

    // Send current node list to the new connection
    socket.emit('node-list', Array.from(nodes.values()).map(n => ({
        id: n.id,
        name: n.name,
        connected: n.connected
    })));

    // Handle chat messages
    socket.on('chat-message', (msg) => {
        const node = nodes.get(socket.id);
        if (node) {
            io.emit('chat-message', {
                nodeId: node.id,
                nodeName: node.name,
                message: msg,
                timestamp: new Date()
            });
        }
    });

    // Handle file search
    socket.on('search-files', (query) => {
        const results = p2pManager.searchFiles(query);
        socket.emit('search-results', results);
    });

    // Handle file upload progress
    socket.on('upload-progress', (data) => {
        io.emit('file-upload-progress', {
            fileId: data.fileId,
            progress: data.progress
        });
    });

    // Handle file sharing
    socket.on('share-file', async (data) => {
        try {
            const fileInfo = await p2pManager.shareFile(data.filePath);
            io.emit('file-shared', fileInfo);
        } catch (error) {
            socket.emit('error', {
                type: 'share-file',
                message: error.message
            });
        }
    });

    // Handle file download
    socket.on('download-file', async (data) => {
        try {
            const downloadInfo = await p2pManager.downloadFile(data.magnetURI, data.fileName);
            socket.emit('download-started', downloadInfo);
        } catch (error) {
            socket.emit('error', {
                type: 'download-file',
                message: error.message
            });
        }
    });

    // Handle download progress updates
    socket.on('download-progress', (downloadId) => {
        const progress = p2pManager.getDownloadProgress(downloadId);
        if (progress) {
            socket.emit('download-progress', progress);
        }
    });

    // Handle shared files list request
    socket.on('get-shared-files', () => {
        const files = p2pManager.getSharedFiles();
        socket.emit('shared-files', files);
    });

    // Handle active downloads list request
    socket.on('get-active-downloads', () => {
        const downloads = p2pManager.getActiveDownloads();
        socket.emit('active-downloads', downloads);
    });

    // Handle disconnect
    socket.on('disconnect', () => {
        const node = nodes.get(socket.id);
        if (node) {
            nodes.delete(socket.id);
            io.emit('node-left', {
                id: node.id,
                name: node.name
            });
        }
        console.log('Client disconnected:', socket.id);
    });
});

// Cleanup on server shutdown
process.on('SIGINT', () => {
    p2pManager.destroy();
    process.exit();
});

// Routes
app.get('/api/node-info', (req, res) => {
    const socketId = req.query.socketId;
    const node = nodes.get(socketId);
    if (!node) {
        return res.status(404).json({ error: 'Node not found' });
    }
    res.json({
        id: node.id,
        name: node.name,
        activeConnections: nodes.size,
        sharedFiles: node.sharedFiles
    });
});

// Start server
const PORT = process.env.PORT || 3030;
server.listen(PORT, () => {
    console.log(`ARES-NG server running on port ${PORT}`);
});
