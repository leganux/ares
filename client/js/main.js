// Initialize socket connection and state
const socket = io();
let currentNodeId = null;
let connectedNodes = new Map();

// File upload handling
const uploadFile = async (file) => {
    const formData = new FormData();
    formData.append('file', file);

    try {
        console.log('Uploading file:', file.name);
        const response = await fetch('/api/files/share', {
            method: 'POST',
            body: formData
        });

        let errorData;
        const contentType = response.headers.get('content-type');
        if (contentType && contentType.includes('application/json')) {
            errorData = await response.json();
        } else {
            errorData = { error: await response.text() };
        }

        if (!response.ok) {
            console.error('Server error response:', errorData);
            throw new Error(errorData.error || errorData.details || 'Error uploading file');
        }

        console.log('File uploaded successfully:', errorData);
        return errorData;
    } catch (error) {
        console.error('Error uploading file:', {
            message: error.message,
            stack: error.stack,
            fileName: file.name,
            fileSize: file.size,
            fileType: file.type
        });
        alert(`Error uploading file: ${error.message}`);
        throw error;
    }
};

// File download handling
const downloadFile = async (magnetURI, fileName) => {
    if (!magnetURI || !fileName) {
        throw new Error('Missing magnetURI or fileName');
    }

    try {
        const response = await fetch('/api/files/download', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ magnetURI, fileName })
        });

        if (!response.ok) {
            const errorData = await response.json();
            throw new Error(errorData.error || 'Error starting download');
        }

        const result = await response.json();
        console.log('Download started:', result);
        return result;
    } catch (error) {
        console.error('Error starting download:', error);
        alert(`Error starting download: ${error.message}`);
        throw error;
    }
};

// Update downloads list
const updateDownloadsList = async () => {
    try {
        const response = await fetch('/api/files/downloads');
        const downloads = await response.json();
        downloadsList.innerHTML = downloads.map(download => `
            <div class="ares-file-item">
                <div class="ares-col-name">
                    <i class="fas fa-file-download"></i> ${download.name}
                </div>
                <div class="ares-col-size">${formatSize(download.size)}</div>
                <div class="ares-col-type">
                    <div class="ares-progress">
                        <div class="ares-progress-bar" style="width: ${(download.progress * 100)}%"></div>
                        <div class="ares-progress-text">${Math.round(download.progress * 100)}%</div>
                    </div>
                </div>
                <div class="ares-col-action">
                    <button class="ares-button" onclick="playFile('${download.name}')">
                        <i class="fas fa-play"></i>
                    </button>
                </div>
            </div>
        `).join('');
    } catch (error) {
        console.error('Error updating downloads list:', error);
    }
};

// Update shared files list
const updateSharedFilesList = async () => {
    try {
        const response = await fetch('/api/files/shared');
        const files = await response.json();
        
        // Actualizar contador de archivos compartidos
        const filesCountEl = document.getElementById('files-count');
        if (filesCountEl) {
            filesCountEl.textContent = files.length;
        }
        
        sharedFilesList.innerHTML = files.map(file => {
            // Determinar el icono según el tipo de archivo
            let fileIcon = 'fas fa-file';
            let fileType = file.name.split('.').pop().toLowerCase();
            
            if (['mp3', 'wav', 'ogg'].includes(fileType)) {
                fileIcon = 'fas fa-music';
            } else if (['mp4', 'avi', 'mkv'].includes(fileType)) {
                fileIcon = 'fas fa-video';
            } else if (['jpg', 'png', 'gif'].includes(fileType)) {
                fileIcon = 'fas fa-image';
            } else if (['pdf', 'doc', 'txt'].includes(fileType)) {
                fileIcon = 'fas fa-file-alt';
            } else if (['zip', 'rar'].includes(fileType)) {
                fileIcon = 'fas fa-file-archive';
            }
            
            return `
            <div class="ares-file-item">
                <i class="${fileIcon}"></i> ${file.name}
                <span class="ares-file-size">${formatSize(file.size)}</span>
            </div>
            `;
        }).join('');
    } catch (error) {
        console.error('Error updating shared files list:', error);
    }
};

// DOM Elements
const nodeInfoEl = document.getElementById('node-info');
const chatInput = document.getElementById('chat-input');
const sendMsgBtn = document.getElementById('send-msg-btn');
const chatMessages = document.getElementById('chat-messages');
const searchInput = document.getElementById('search-input');
const searchBtn = document.getElementById('search-btn');
const searchResults = document.getElementById('search-results');
const downloadsList = document.getElementById('downloads-list');
const sharedFilesList = document.getElementById('shared-files-list');

// Handle node events
socket.on('connect', () => {
    console.log('Connected to server with socket ID:', socket.id);
    // Get node information
    fetch(`/api/node-info?socketId=${socket.id}`)
        .then(res => res.json())
        .then(info => {
            currentNodeId = info.id;
            nodeInfoEl.textContent = `Node: ${info.name} | Connections: ${info.activeConnections}`;
        });
});

socket.on('node-list', (nodes) => {
    nodes.forEach(node => {
        connectedNodes.set(node.id, node);
    });
    updateNodeList();
});

socket.on('node-joined', (node) => {
    connectedNodes.set(node.id, node);
    updateNodeList();
});

socket.on('node-left', (node) => {
    connectedNodes.delete(node.id);
    updateNodeList();
});

// Update the node list in the UI
const updateNodeList = () => {
    // Actualizar contador de nodos conectados
    const nodesCountEl = document.getElementById('nodes-count');
    if (nodesCountEl) {
        nodesCountEl.textContent = connectedNodes.size;
    }
    
    // Si existe un elemento para la lista de nodos, actualizarlo
    const nodesList = document.getElementById('nodes-list');
    if (nodesList) {
        nodesList.innerHTML = Array.from(connectedNodes.values())
            .map(node => `
                <div class="ares-node-item ${node.id === currentNodeId ? 'current-node' : ''}">
                    <i class="fas fa-user"></i> ${node.name}
                </div>
            `).join('');
    }
};

// Ya no necesitamos crear la lista de nodos, está en el HTML
const createNodesList = () => {
    return document.getElementById('nodes-list') || document.createElement('div');
};

// Chat functionality
sendMsgBtn.addEventListener('click', () => {
    const message = chatInput.value.trim();
    if (message) {
        socket.emit('chat-message', message);
        chatInput.value = '';
    }
});

chatInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') {
        sendMsgBtn.click();
    }
});

socket.on('chat-message', (data) => {
    const msgEl = document.createElement('div');
    msgEl.className = 'ares-chat-message';
    
    // Determinar si el mensaje es propio o de otro nodo
    const isOwnMessage = data.nodeId === currentNodeId;
    
    msgEl.innerHTML = `
        <span class="ares-chat-time">[${new Date(data.timestamp).toLocaleTimeString()}]</span>
        <span class="ares-chat-name ${isOwnMessage ? 'ares-own-message' : ''}">${data.nodeName}:</span>
        <span class="ares-chat-text">${data.message}</span>
    `;
    chatMessages.appendChild(msgEl);
    chatMessages.scrollTop = chatMessages.scrollHeight;
});

// Search functionality
searchBtn.addEventListener('click', () => {
    const query = searchInput.value.trim();
    if (query) {
        searchResults.innerHTML = '<div class="ares-file-item"><i class="fas fa-spinner fa-spin"></i> Searching...</div>';
        socket.emit('search-files', query);
    }
});

// Manejar clics en las pestañas
document.querySelectorAll('.ares-tab').forEach(tab => {
    tab.addEventListener('click', () => {
        // Remover clase active de todas las pestañas
        document.querySelectorAll('.ares-tab').forEach(t => t.classList.remove('active'));
        // Añadir clase active a la pestaña clickeada
        tab.classList.add('active');
        
        // Aquí se podría implementar la lógica para mostrar el contenido correspondiente
        // Por ahora es solo visual
    });
});

// Manejar clics en los botones de la ventana (minimizar, maximizar, cerrar)
document.querySelector('.ares-close').addEventListener('click', () => {
    alert('Esta función no está disponible en la versión web. La aplicación no se cerrará.');
});

// Handle file selection for sharing
document.getElementById('select-folder').addEventListener('click', () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = true;
    input.accept = '.mp3,.mp4,.wav,.ogg,.m4a,.jpg,.png,.pdf,.doc,.txt'; // Accept various file types

    input.addEventListener('change', async (e) => {
        const files = e.target.files;
        if (files.length === 0) {
            console.log('No files selected');
            return;
        }

        console.log('Selected files:', Array.from(files).map(f => ({
            name: f.name,
            type: f.type,
            size: f.size
        })));

        const uploadButton = document.getElementById('select-folder');
        uploadButton.disabled = true;
        uploadButton.textContent = 'Uploading...';

        try {
            for (const file of files) {
                try {
                    await uploadFile(file);
                    console.log(`Successfully shared file: ${file.name}`);
                } catch (error) {
                    console.error(`Failed to share file ${file.name}:`, error);
                }
            }
            await updateSharedFilesList();
        } catch (error) {
            console.error('Error in file sharing process:', error);
        } finally {
            uploadButton.disabled = false;
            uploadButton.textContent = 'Share Files';
        }
    });

    input.click();
});

// Initialize media player
const initMediaPlayer = () => {
    // Ya no necesitamos crear el contenedor, ya existe en el HTML
    const audioPlayer = document.createElement('audio');
    audioPlayer.id = 'audio-player';
    audioPlayer.controls = true;
    audioPlayer.style.display = 'none'; // Oculto pero funcional
    
    // Añadir al DOM
    document.body.appendChild(audioPlayer);
    
    // Usar el elemento now-playing que ya existe en el HTML
    const nowPlaying = document.getElementById('now-playing');
    
    // Crear un contenedor para la playlist si no existe
    let playlistContainer = document.getElementById('playlist-items');
    if (!playlistContainer) {
        playlistContainer = document.createElement('div');
        playlistContainer.id = 'playlist-items';
        // Intentar añadirlo al reproductor si existe
        const mediaPlayer = document.getElementById('media-player');
        if (mediaPlayer) {
            mediaPlayer.appendChild(playlistContainer);
        } else {
            // Si no existe, añadirlo al body como fallback
            document.body.appendChild(playlistContainer);
        }
    }
    
    return {
        player: audioPlayer,
        nowPlaying: nowPlaying,
        playlist: playlistContainer
    };
};

const player = initMediaPlayer();
const playlist = new Set();

// Add a file to playlist
const addToPlaylist = (file) => {
    playlist.add(file);
    updatePlaylist();
};

// Update playlist UI
const updatePlaylist = () => {
    if (!player.playlist) return;
    
    player.playlist.innerHTML = Array.from(playlist)
        .map(file => `
            <div class="ares-playlist-item" data-filename="${file.name}">
                <i class="fas fa-music"></i> ${file.name}
                <button class="ares-player-button play-playlist-item">
                    <i class="fas fa-play"></i>
                </button>
            </div>
        `).join('');

    // Add click handlers
    document.querySelectorAll('.play-playlist-item').forEach(btn => {
        btn.addEventListener('click', (e) => {
            const item = e.target.closest('.ares-playlist-item');
            if (item && item.dataset.filename) {
                playFile(item.dataset.filename);
            }
        });
    });
};

// Play a file
const playFile = async (filename) => {
    // Try multiple possible locations for the file
    const possibleUrls = [
        `/downloads/${filename}`,
        `/downloads/${encodeURIComponent(filename)}`,
        `/shared/${filename}`,
        `/shared/${encodeURIComponent(filename)}`
    ];
    
    let fileExists = false;
    let fileUrl;
    
    try {
        // Actualizar la interfaz para mostrar que estamos intentando reproducir
        if (player.nowPlaying) {
            player.nowPlaying.innerHTML = `<i class="fas fa-spinner fa-spin"></i> Buscando: ${filename}`;
        }
        
        // Check all possible locations
        for (const url of possibleUrls) {
            try {
                console.log('Checking if file exists at:', url);
                const response = await fetch(url, { method: 'HEAD' });
                if (response.ok) {
                    fileExists = true;
                    fileUrl = url;
                    console.log('File found at:', url);
                    break;
                }
            } catch (e) {
                console.log('File not found at:', url);
            }
        }
        
        if (!fileExists) {
            // If file not found, check if it's still downloading
            const downloadsResponse = await fetch('/api/files/downloads');
            const downloads = await downloadsResponse.json();
            
            const matchingDownload = downloads.find(d => d.name === filename);
            if (matchingDownload) {
                const progress = Math.round(matchingDownload.progress * 100);
                throw new Error(`El archivo aún se está descargando (${progress}% completado)`);
            } else {
                throw new Error('Archivo no encontrado');
            }
        }

        // Actualizar la interfaz para mostrar el archivo que se está reproduciendo
        if (player.nowPlaying) {
            player.nowPlaying.innerHTML = `<i class="fas fa-music"></i> Reproduciendo: ${filename}`;
            
            // Actualizar los botones del reproductor para que parezcan activos
            const playButtons = document.querySelectorAll('.ares-player-button');
            playButtons.forEach(btn => {
                if (btn.querySelector('.fa-play')) {
                    btn.classList.add('active');
                }
            });
        }

        player.player.src = fileUrl;
        const playPromise = player.player.play();
        
        if (playPromise !== undefined) {
            playPromise
                .then(() => {
                    console.log('Audio playback started');
                    player.nowPlaying.textContent = `Now playing: ${filename}`;
                })
                .catch(error => {
                    console.error('Error playing audio:', error);
                    player.nowPlaying.textContent = `Error playing: ${filename}`;
                });
        }
    } catch (error) {
        console.error('Error playing file:', error);
        player.nowPlaying.textContent = `Error: ${error.message}`;
        alert(`Error playing file: ${error.message}`);
    }
};

socket.on('search-results', (results) => {
    searchResults.innerHTML = results.length ? 
        results.map(file => {
            // Determinar el icono según el tipo de archivo
            let fileIcon = 'fas fa-file';
            if (file.type === 'mp3' || file.type === 'wav' || file.type === 'ogg') {
                fileIcon = 'fas fa-music';
            } else if (file.type === 'mp4' || file.type === 'avi' || file.type === 'mkv') {
                fileIcon = 'fas fa-video';
            } else if (file.type === 'jpg' || file.type === 'png' || file.type === 'gif') {
                fileIcon = 'fas fa-image';
            } else if (file.type === 'pdf' || file.type === 'doc' || file.type === 'txt') {
                fileIcon = 'fas fa-file-alt';
            } else if (file.type === 'zip' || file.type === 'rar') {
                fileIcon = 'fas fa-file-archive';
            }
            
            return `
            <div class="ares-file-item">
                <div class="ares-col-name">
                    <i class="${fileIcon}"></i> ${file.name}
                </div>
                <div class="ares-col-size">${formatSize(file.size)}</div>
                <div class="ares-col-type">${file.type.toUpperCase()}</div>
                <div class="ares-col-action">
                    ${file.type === 'mp3' || file.type === 'wav' || file.type === 'ogg' ? 
                        `<button class="ares-button play-btn" 
                            data-magnet="${file.magnetURI}" 
                            data-filename="${file.name}">
                            <i class="fas fa-play"></i>
                        </button>` : ''
                    }
                    <button class="ares-button download-btn" data-magnet="${file.magnetURI}" data-filename="${file.name}">
                        <i class="fas fa-download"></i>
                    </button>
                </div>
            </div>
            `;
        }).join('') :
        '<div class="ares-file-item">No results found</div>';

    // Add click handlers for download buttons
    document.querySelectorAll('.download-btn').forEach(btn => {
        btn.addEventListener('click', async () => {
            const magnetURI = btn.dataset.magnet;
            const fileName = btn.dataset.filename;
            try {
                await downloadFile(magnetURI, fileName);
                updateDownloadsList();
            } catch (error) {
                console.error('Error starting download:', error);
            }
        });
    });

    // Add click handlers for play buttons
    document.querySelectorAll('.play-btn').forEach(btn => {
        btn.addEventListener('click', async () => {
            const magnetURI = btn.dataset.magnet;
            const fileName = btn.dataset.filename;
            
            if (!magnetURI || !fileName) {
                console.error('Missing magnet or filename:', { magnetURI, fileName });
                alert('Invalid file information');
                return;
            }

            try {
                btn.disabled = true;
                btn.textContent = 'Downloading...';

                // First download the file if it's not already downloaded
                const downloadInfo = await downloadFile(magnetURI, fileName);
                console.log('Download info:', downloadInfo);

                // Add to playlist
                addToPlaylist({
                    name: fileName,
                    magnetURI: magnetURI
                });
                
                // Start playing
                await playFile(fileName);
                
                btn.textContent = 'Play';
                btn.disabled = false;
            } catch (error) {
                console.error('Error playing file:', error);
                alert(`Error playing file: ${error.message}`);
                btn.textContent = 'Play';
                btn.disabled = false;
            }
        });
    });
});

// Handle download progress updates
socket.on('download-progress-update', (progress) => {
    updateDownloadsList();
});

// Initial load of shared files and downloads
updateSharedFilesList();
updateDownloadsList();

// Periodic updates
setInterval(updateDownloadsList, 1000);
setInterval(updateSharedFilesList, 5000);

// Utility functions
function formatSize(bytes) {
    const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB'];
    if (bytes === 0) return '0 Byte';
    const i = parseInt(Math.floor(Math.log(bytes) / Math.log(1024)));
    return Math.round(bytes / Math.pow(1024, i), 2) + ' ' + sizes[i];
}

// Handle connection status
socket.on('connect', () => {
    console.log('Connected to server');
});

socket.on('disconnect', () => {
    console.log('Disconnected from server');
});
