# ARES-NG (Next Generation P2P)

A modern web-based P2P file sharing application inspired by Ares Galaxy.

## Features

- P2P file sharing
- Real-time chat
- File search across the network
- Integrated media player
- Direct node-to-node file transfers
- User-friendly interface

## Tech Stack

- Backend:
  - Node.js
  - Express
  - Socket.IO
  - NeDB
- Frontend:
  - HTML5 + CSS3
  - Bootstrap 4.6
  - jQuery
  - Native HTML5 media player

## Getting Started

1. Install dependencies:
   ```bash
   npm install
   ```

2. Start the server:
   ```bash
   npm start
   ```

3. For development with auto-reload:
   ```bash
   npm run dev
   ```

4. Open your browser and navigate to `http://localhost:3000`

## Project Structure

```
ares-ng/
├── client/             # Frontend files
│   ├── index.html     # Main HTML file
│   ├── js/           # JavaScript files
│   └── css/          # CSS files
├── server/            # Backend Node.js files
│   ├── app.js        # Main server file
│   ├── routes/       # Express routes
│   ├── sockets/      # WebSocket handlers
│   └── p2p/          # P2P networking logic
├── shared/           # Shared files directory
├── downloads/        # Downloads directory
├── config/          # Configuration files
└── README.md
```

## Security Considerations

- Limited access to shared directories
- No execution of binary files
- Sandboxed file exploration
- Optional chat encryption

## Contributing

1. Fork the repository
2. Create your feature branch
3. Commit your changes
4. Push to the branch
5. Create a new Pull Request
