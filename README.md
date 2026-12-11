# VaakLipi — Speech to Text Web Application

VaakLipi is a clean Speech-to-Text web application built as a college minor project. It uses the browser's built-in **Web Speech API** for live dictation without any paid external APIs, paired with a local **Node.js + Express + SQLite** backend to save, search, edit, and export transcripts.

## Features

- **Start, Pause, Resume, and Stop Recording:** Control dictation using the microphone button, Pause/Resume and Stop controls, or the `Ctrl + Space` keyboard shortcut.
- **Audio & Video File Transcription:** Upload `.mp3`, `.wav`, `.m4a`, `.ogg`, `.mp4`, `.webm`, or `.mov` files, preview them in the browser, extract the audio track with Web Audio API, and transcribe locally with `[MM:SS - MM:SS]` timestamps using `@huggingface/transformers` (`Xenova/whisper-base.en` for English, `Xenova/whisper-base` for other languages) with no paid API. Includes a **Synced Playback** view that highlights the active spoken line during audio/video playback and lets you click any line to jump to that timestamp.
- **Timestamps:** Toggle `[MM:SS]` timestamps on or off for both live microphone dictation and uploaded audio/video files.
- **Live Speech Recognition:** Words appear on screen in real time as you speak, with an animated microphone and waveform indicator.
- **Multiple Languages:** Supports English (India), English (US), English (UK), Hindi, Marathi, Tamil, Telugu, Bengali, Spanish, and French.
- **Voice Punctuation Commands:** Say `"full stop"`, `"comma"`, `"question mark"`, `"exclamation mark"`, or `"new line"` to insert punctuation symbols automatically.
- **Editable Transcript, Smart Tools & Live Stats:** Fix mistakes directly in the text box, use **Smart Clean** (removes filler words like `"um"`/`"uh"` and repeated words), **Smart Summary** (key takeaways, action items, keywords, and reading time), **Find & Replace**, **Undo**, automatic local draft recovery, and live word count, character count, and recording time.
- **Export & Copy:** Copy text to clipboard, clear the editor, or download transcripts as `.txt`, `.pdf`, and `.srt` subtitle files.
- **History, Recents, Starred & Recycle Bin:** Sign up and sign in with salted `scrypt` password hashing and SQLite-backed sessions. Save transcripts with a title and date to your private SQLite history, filter by **All**, **Recents**, **Starred**, or **Recycle Bin**, star important notes, move deleted items to Recycle Bin, restore them, or delete permanently.
- **Role-Based Authorization & Rate Limiting:** Protected endpoints enforce ownership checks (`403 Forbidden` when accessing another user's transcript), an Admin role (`/admin.html`, `/api/admin/*`), and rate limiting (`429 Too Many Requests` with `Retry-After`) on login and signup routes.
- **Light & Dark Mode:** Switch between light and dark themes; the preference is saved in the browser.
- **Friendly Error Handling:** Shows clear messages if the browser does not support Web Speech API (works best in Google Chrome or Microsoft Edge) or if microphone permission is denied.

## How to Install and Run

### Prerequisites

- **Node.js** (v18 or higher recommended) and **npm**
- **Google Chrome** or **Microsoft Edge** (for Web Speech API support)

### Steps

1. Open a terminal in the project folder:
   ```bash
   cd minorproject
   ```

2. Install dependencies:
   ```bash
   npm install
   ```

3. Start the application:
   ```bash
   npm start
   ```

4. Open your browser and visit:
   ```text
   http://localhost:3000
   ```
   All app pages (`/`, `/index.html`, `/recorder.html`, `/history.html`, `/about.html`, `/admin.html`) require authentication first and redirect unauthenticated visitors to `/login.html`. Once signed in, you enter the Home page (`/index.html`).

## Dummy Demo Accounts

The database automatically seeds three demo accounts on startup (also available via one-click **Fill** buttons on `/login.html`):

| Role | Name | Email | Password |
| :--- | :--- | :--- | :--- |
| `admin` | Admin User | `admin@vaaklipi.edu` | `admin123` |
| `user` | Aarav Sharma | `aarav@vaaklipi.edu` | `student123` |
| `user` | Priya Verma | `priya@vaaklipi.edu` | `student123` |

## Folder Structure

```text
minorproject/
├── package.json
├── README.md
├── public/
│   ├── index.html          # Home page
│   ├── recorder.html       # Main Speech-to-Text page
│   ├── history.html        # Saved transcripts page
│   ├── about.html          # Project details, team & tech stack
│   ├── login.html          # Sign In page (with demo account filler)
│   ├── signup.html         # Sign Up page
│   ├── admin.html          # Role-protected Admin dashboard
│   ├── css/
│   │   └── styles.css      # Shared responsive styles & dark/light theme
│   └── js/
│       ├── theme.js        # Theme toggle, auth navbar, mobile menu & helpers
│       ├── home.js         # Recent & starred quick access on Home page
│       ├── auth.js         # Sign In, Sign Up, and demo filler handlers
│       ├── admin.js        # Admin dashboard & role management
│       ├── export.js       # .txt and .pdf download generators
│       ├── recorder.js     # Web Speech API, audio/video upload & save logic
│       └── history.js      # History search, edit modal, export & delete
└── server/
    ├── server.js           # Express app & static file server
    ├── db.js               # SQLite connection, schema & dummy account seeding
    ├── middleware/
    │   └── rateLimit.js    # In-memory rate limiter for auth endpoints
    └── routes/
        ├── auth.js         # Auth routes & requireAuth/requireRole middleware
        ├── admin.js        # Admin overview, role change & moderation routes
        ├── transcripts.js  # REST API routes with ownership authorization
        └── transcribe.js   # Local Whisper transcription route (auth-protected)
```

## Technologies Used

- **Frontend:** HTML5, CSS3, Vanilla JavaScript, Web Audio API
- **Speech Recognition:** Browser Web Speech API (`SpeechRecognition` / `webkitSpeechRecognition`) and local Whisper (`@huggingface/transformers`)
- **Backend:** Node.js, Express
- **Database:** SQLite (`better-sqlite3`)
