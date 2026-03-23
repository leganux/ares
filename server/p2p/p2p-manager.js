const crypto = require('crypto-js');
const NodeCache = require('node-cache');
const path = require('path');
const fs = require('fs');

let WebTorrent;
let WebTorrentInitialized = false;
let initializationPromise = null;

const initializeWebTorrent = async () => {
    if (initializationPromise) {
        return initializationPromise;
    }

    initializationPromise = new Promise(async (resolve, reject) => {
        try {
            console.log('Initializing WebTorrent module...');
            const { default: WebTorrentModule } = await import('webtorrent');
            WebTorrent = WebTorrentModule;
            WebTorrentInitialized = true;
            console.log('WebTorrent module loaded successfully');
            resolve(WebTorrent);
        } catch (error) {
            console.error('Error loading WebTorrent:', error);
            reject(error);
        }
    });

    return initializationPromise;
};

// Start initialization immediately
initializeWebTorrent();

class P2PManager {
    constructor() {
        this.cache = new NodeCache({ stdTTL: 600 }); // 10 minutes cache
        this.peers = new Map();
        this.sharedFiles = new Map();
        this.downloads = new Map();
        this.client = null;
        this.initializeClient();

        // Create downloads directory if it doesn't exist
        const downloadsPath = path.join(__dirname, '../../downloads');
        if (!fs.existsSync(downloadsPath)) {
            fs.mkdirSync(downloadsPath, { recursive: true });
        }
    }

    // Initialize WebTorrent client
    async initializeClient() {
        try {
            if (!WebTorrentInitialized) {
                console.log('Waiting for WebTorrent to initialize...');
                await initializeWebTorrent();
            }

            if (!this.client) {
                console.log('Creating new WebTorrent client...');
                this.client = new WebTorrent();

                // Add global error handler
                this.client.on('error', (error) => {
                    console.error('WebTorrent client error:', error);
                });

                // Add warning handler
                this.client.on('warning', (warning) => {
                    console.warn('WebTorrent client warning:', warning);
                });

                console.log('WebTorrent client created successfully');
            }

            if (!this.client) {
                throw new Error('Failed to create WebTorrent client');
            }

            return this.client;
        } catch (error) {
            console.error('Error initializing WebTorrent client:', error);
            throw error;
        }
    }

    // Add a file to be shared
    async shareFile(filePath) {
        try {
            console.log('P2P Manager: Attempting to share file:', filePath);

            if (!fs.existsSync(filePath)) {
                console.error('P2P Manager: File does not exist:', filePath);
                throw new Error('File does not exist: ' + filePath);
            }

            console.log('P2P Manager: Initializing client...');
            await this.initializeClient();

            if (!this.client) {
                console.error('P2P Manager: WebTorrent client not initialized');
                throw new Error('WebTorrent client not initialized');
            }

            console.log('P2P Manager: Reading file stats...');
            const fileStats = fs.statSync(filePath);
            console.log('P2P Manager: File stats:', {
                size: fileStats.size,
                mode: fileStats.mode,
                mtime: fileStats.mtime
            });

            const fileId = crypto.SHA256(filePath + Date.now()).toString();
            console.log('P2P Manager: Generated file ID:', fileId);

            // Create torrent
            console.log('P2P Manager: Creating torrent...');
            const torrent = await new Promise((resolve, reject) => {
                const opts = {
                    name: path.basename(filePath),
                    comment: 'Shared via ARES-NG',
                    private: false,
                    announceList: [
                        ['udp://tracker.opentrackr.org:1337/announce'],
                        ['udp://tracker.openbittorrent.com:6969/announce']
                    ]
                };
                console.log('P2P Manager: Torrent options:', opts);

                this.client.seed(filePath, opts, (torrent) => {
                    console.log('P2P Manager: Torrent created:', {
                        infoHash: torrent.infoHash,
                        magnetURI: torrent.magnetURI,
                        files: torrent.files.map(f => f.name)
                    });
                    resolve(torrent);
                });

                // Add error handler
                this.client.on('error', (err) => {
                    console.error('P2P Manager: WebTorrent client error:', err);
                    reject(err);
                });
            });

            console.log('P2P Manager: Waiting for torrent to be ready...');
            // Wait for the torrent to be ready
            await new Promise((resolve, reject) => {
                const timeout = setTimeout(() => {
                    reject(new Error('Torrent ready timeout'));
                }, 10000); // 10 second timeout

                if (torrent.ready) {
                    clearTimeout(timeout);
                    resolve();
                } else {
                    torrent.on('ready', () => {
                        clearTimeout(timeout);
                        resolve();
                    });
                    torrent.on('error', (err) => {
                        clearTimeout(timeout);
                        reject(err);
                    });
                }
            });

            console.log('P2P Manager: Creating file info object...');
            // Create a sanitized version of the torrent info
            const torrentInfo = {
                infoHash: torrent.infoHash,
                magnetURI: torrent.magnetURI,
                name: torrent.name,
                length: torrent.length,
                downloaded: torrent.downloaded,
                uploaded: torrent.uploaded,
                progress: torrent.progress,
                downloadSpeed: torrent.downloadSpeed,
                uploadSpeed: torrent.uploadSpeed,
                numPeers: torrent.numPeers,
                ready: torrent.ready,
                paused: torrent.paused
            };

            const fileInfo = {
                id: fileId,
                name: path.basename(filePath),
                size: fileStats.size,
                type: path.extname(filePath).slice(1),
                magnetURI: torrent.magnetURI,
                path: filePath,
                torrentInfo: torrentInfo
            };

            // Store the full torrent object in memory
            this.sharedFiles.set(fileId, {
                ...fileInfo,
                torrent: torrent // Keep the full torrent object for internal use
            });

            console.log('P2P Manager: Adding to shared files...');
            console.log('P2P Manager: File shared successfully:', {
                ...fileInfo,
                torrentInfo: {
                    infoHash: torrentInfo.infoHash,
                    magnetURI: torrentInfo.magnetURI,
                    numPeers: torrentInfo.numPeers
                }
            });
            return fileInfo;
        } catch (error) {
            console.error('P2P Manager: Error sharing file:', error);
            console.error('P2P Manager: Error stack:', error.stack);
            throw error;
        }
    }

    // Start downloading a file
    async downloadFile(magnetURI, fileName) {
        try {
            if (!this.client) {
                await this.initializeClient();
            }

            // Create downloads directory if it doesn't exist
            const downloadsPath = path.join(__dirname, '../../downloads');
            if (!fs.existsSync(downloadsPath)) {
                fs.mkdirSync(downloadsPath, { recursive: true });
            }

            const downloadId = crypto.SHA256(magnetURI + Date.now()).toString();
            // Asegurarse de que el archivo se guarde directamente en la carpeta de descargas
            const downloadPath = downloadsPath;

            console.log('Starting download:', {
                magnetURI,
                fileName,
                downloadPath
            });
            
            // Check if we already have this torrent
            let existingTorrent = null;
            for (const torrent of this.client.torrents) {
                if (torrent.magnetURI === magnetURI) {
                    console.log('Found existing torrent with the same magnet URI');
                    existingTorrent = torrent;
                    break;
                }
            }

            let torrent;
            if (existingTorrent) {
                console.log('Using existing torrent');
                torrent = existingTorrent;
            } else {
                try {
                    console.log('Adding new torrent to client');
                    torrent = await new Promise((resolve, reject) => {
                        const downloadsPath = path.join(__dirname, '../../downloads');
                        console.log('Download path set to:', downloadsPath);
                        
                        const t = this.client.add(magnetURI, {
                            path: downloadsPath,
                            // Ensure file is saved directly in downloads folder with correct name
                            name: fileName
                        }, (torrent) => {
                            console.log('Torrent added successfully');
                            resolve(torrent);
                        });

                        t.on('error', (err) => {
                            console.error('Torrent error:', err);
                            reject(err);
                        });

                        t.on('ready', () => {
                            console.log('Torrent ready');
                            resolve(t);
                        });
                    });
                } catch (error) {
                    if (error.message && error.message.includes('duplicate')) {
                        console.log('Duplicate torrent detected, trying to find existing one');
                        // Try to find the torrent again (it might have been added between our check and add)
                        for (const t of this.client.torrents) {
                            if (t.magnetURI === magnetURI) {
                                torrent = t;
                                break;
                            }
                        }
                        
                        if (!torrent) {
                            throw new Error('Could not find duplicate torrent');
                        }
                    } else {
                        throw error;
                    }
                }
            }

            // Crear un objeto downloadInfo sin referencias circulares para serialización JSON
            const downloadInfo = {
                id: downloadId,
                name: fileName,
                size: torrent.length,
                progress: torrent.progress || 0,
                path: downloadPath,
                magnetURI: torrent.magnetURI,
                infoHash: torrent.infoHash,
                speed: torrent.downloadSpeed || 0,
                peers: torrent.numPeers || 0,
                status: torrent.progress === 1 ? 'completed' : 'downloading'
            };
            
            // Mantener una referencia interna al torrent para uso del P2P manager
            const internalDownloadInfo = {
                ...downloadInfo,
                torrent: torrent
            };

            this.downloads.set(downloadId, internalDownloadInfo);

            // Update progress and stats
            const updateStats = () => {
                if (!torrent || torrent.destroyed) return;
                internalDownloadInfo.progress = torrent.progress;
                internalDownloadInfo.speed = torrent.downloadSpeed;
                internalDownloadInfo.peers = torrent.numPeers;
                internalDownloadInfo.status = torrent.progress === 1 ? 'completed' : 'downloading';
                // Actualizar también el objeto downloadInfo para mantener sincronizados
                downloadInfo.progress = torrent.progress;
                downloadInfo.speed = torrent.downloadSpeed;
                downloadInfo.peers = torrent.numPeers;
                downloadInfo.status = torrent.progress === 1 ? 'completed' : 'downloading';
            };

            torrent.on('download', () => {
                updateStats();
            });

            torrent.on('wire', () => {
                updateStats();
            });

            // Handle completion
            torrent.on('done', () => {
                downloadInfo.progress = 1;
                downloadInfo.status = 'completed';
                console.log('Download completed:', fileName);
                
                // Verify the downloaded file
                const filePath = path.join(downloadsPath, fileName);
                if (fs.existsSync(filePath)) {
                    const stats = fs.statSync(filePath);
                    if (stats.size === torrent.length) {
                        console.log('File verified:', fileName);
                    } else {
                        console.error('File size mismatch:', fileName);
                    }
                } else {
                    console.error('Downloaded file not found at expected path:', filePath);
                    // Check if file exists in torrent's path
                    for (const file of torrent.files) {
                        console.log('Torrent file:', file.path);
                    }
                }
            });

            // Start progress updates
            const statsInterval = setInterval(updateStats, 1000);
            torrent.on('done', () => clearInterval(statsInterval));

            return downloadInfo;
        } catch (error) {
            console.error('Error downloading file:', error.message);
            console.error('Error stack:', error.stack);
            throw error;
        }
    }

    // Get all active downloads
    getActiveDownloads() {
        const downloads = [];
        for (const [id, download] of this.downloads) {
            if (!download) continue;
            
            // Crear un objeto serializable sin referencias circulares
            downloads.push({
                id,
                name: download.name,
                progress: download.progress || 0,
                downloadSpeed: download.speed || 0,
                peers: download.peers || 0,
                size: download.size || 0,
                downloaded: download.torrent ? download.torrent.downloaded || 0 : 0,
                timeRemaining: download.torrent ? download.torrent.timeRemaining : null,
                status: download.status || 'unknown',
                magnetURI: download.magnetURI,
                infoHash: download.infoHash
            });
        }
        return downloads;
    }

    // Get download progress
    getDownloadProgress(downloadId) {
        const download = this.downloads.get(downloadId);
        if (!download) return null;

        // Crear un objeto serializable sin referencias circulares
        return {
            id: downloadId,
            name: download.name,
            progress: download.progress || 0,
            downloadSpeed: download.speed || 0,
            peers: download.peers || 0,
            size: download.size || 0,
            downloaded: download.torrent ? download.torrent.downloaded || 0 : 0,
            timeRemaining: download.torrent ? download.torrent.timeRemaining : null,
            status: download.status || 'unknown',
            magnetURI: download.magnetURI,
            infoHash: download.infoHash
        };
    }

    // Get shared files list
    getSharedFiles() {
        return Array.from(this.sharedFiles.values()).map(file => ({
            id: file.id,
            name: file.name,
            size: file.size,
            type: file.type,
            magnetURI: file.magnetURI,
            torrentInfo: file.torrentInfo ? {
                infoHash: file.torrentInfo.infoHash,
                numPeers: file.torrentInfo.numPeers || 0,
                uploaded: file.torrentInfo.uploaded || 0,
                uploadSpeed: file.torrentInfo.uploadSpeed || 0
            } : null
        }));
    }

    // Search for files across the network
    searchFiles(query) {
        const results = [];
        for (const [_, fileInfo] of this.sharedFiles) {
            if (fileInfo.name.toLowerCase().includes(query.toLowerCase())) {
                results.push({
                    id: fileInfo.id,
                    name: fileInfo.name,
                    size: fileInfo.size,
                    type: fileInfo.type,
                    magnetURI: fileInfo.magnetURI
                });
            }
        }
        return results;
    }
    
    // Clean up resources when shutting down
    destroy() {
        console.log('P2P Manager: Destroying WebTorrent client...');
        if (this.client) {
            // Remove all torrents
            this.client.torrents.forEach(torrent => {
                console.log(`P2P Manager: Removing torrent ${torrent.infoHash}`);
                torrent.destroy();
            });
            
            // Destroy client
            this.client.destroy(err => {
                if (err) {
                    console.error('P2P Manager: Error destroying client:', err);
                } else {
                    console.log('P2P Manager: Client destroyed successfully');
                }
            });
            this.client = null;
        }
        
        // Clear maps
        this.sharedFiles.clear();
        this.downloads.clear();
        console.log('P2P Manager: Resources cleaned up');
    }
}

module.exports = new P2PManager();
