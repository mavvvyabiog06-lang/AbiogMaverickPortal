# BluePortal — Student Portal (static)

This is a simple client-side student portal built as a static website. It provides a left-side blue-themed navigation, register/login (client-side only), and basic dashboard tabs: Dashboard, Profile, Courses, Assignments, Grades, Settings.

How it works
- Client-only mode: If no backend is available, all data is stored locally in your browser's localStorage. Passwords are hashed using the browser Web Crypto API (PBKDF2) with a per-user salt before being stored.
- Backend mode: A simple Node/Express backend is included. It uses bcrypt to hash passwords and issues JWT tokens for sessions. When the frontend can reach the backend at `http://localhost:3000`, it will prefer remote register/login and store the token locally.
- There's a demo user created locally on first load: email `demo@school.edu` (no password). To use fully, register a new account.

Files
- `index.html` — main UI
- `styles.css` — styles (blue left-side layout)
- `app.js` — client-side logic (register/login/navigation/storage)

Run
1. Open `index.html` in your browser (double-click or right-click → Open with...).
2. Register a new account, or login with the demo user (email `demo@school.edu`).

To run the backend (optional, recommended for persistent storage):
1. Install Node.js (v16+ recommended).
2. Open a terminal in this project folder and run:

```powershell
npm install
npm start
```

3. The server will start on port 3000 by default. The frontend expects the backend at `http://localhost:3000`.

Security notes
- This backend uses bcrypt and JWT for demo purposes only. The JWT secret is set via `BLUEPORTAL_JWT` environment variable; change it before deploying.
- `users.json` is a simple file-backed store (lowdb) and not suitable for production; switch to a real database for production.

Notes and next steps
- This project is intentionally client-side only. For production, implement a backend for secure auth and persistent storage.
- Possible improvements: password reset flow, file uploads, richer assignments UI, server-side API.
