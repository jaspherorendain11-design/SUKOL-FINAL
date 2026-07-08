# SUKOL - UAV-Based Land Survey Application

**Spatial UAV-based Kontrol for Observation and Land measurement**

A production-ready web application for managing UAV-based land surveys with photogrammetry processing via WebODM, boundary drawing, orthomosaic viewing, GCP management, and Philippine cadastral survey report generation.

---

## Prerequisites

- **Node.js** v18 or higher (v20 LTS recommended)
  - Download from: https://nodejs.org
- **npm** v9 or higher (included with Node.js)
- A **Supabase** project (free tier works fine)
  - Sign up at: https://supabase.com
- A running **WebODM** instance for image processing (optional for non-processing features)
  - Instructions below

---

## Setup

### 1. Extract or clone the project

```bash
# If cloning from a repository:
git clone <your-repo-url>
cd sukol-drone-survey

# If extracting from a zip archive:
unzip sukol-drone-survey.zip
cd sukol-drone-survey
```

### 2. Install dependencies

```bash
npm install
```

### 3. Create your environment file

```bash
cp .env.example .env
```

Open `.env` and fill in your Supabase credentials:

```env
VITE_SUPABASE_URL=https://xxxxxxxxxxxxxxxxxxxx.supabase.co
VITE_SUPABASE_ANON_KEY=your_anon_key_here
```

Find these values in your Supabase dashboard under **Settings > API**.

### 4. Run the development server

```bash
npm run dev
```

The app will be available at `http://localhost:5173`.

---

## Supabase Database Setup

All migrations are in `supabase/migrations/`. Apply them using the Supabase CLI:

```bash
# Install Supabase CLI if you haven't already
npm install -g supabase

# Link to your project (find your project ref in the Supabase dashboard URL)
supabase link --project-ref your_project_ref

# Apply all migrations
supabase db push
```

Alternatively, copy each migration file's SQL content and run it in order through the **SQL Editor** in your Supabase dashboard.

---

## Deploy Supabase Edge Functions

The app uses two Edge Functions for secure WebODM communication:

| Function | Purpose |
|---|---|
| `start-processing` | Starts WebODM processing jobs |
| `webodm-proxy` | Proxies WebODM API requests securely |

Deploy with the Supabase CLI:

```bash
supabase functions deploy start-processing
supabase functions deploy webodm-proxy
```

Or deploy via the Supabase dashboard under **Edge Functions > Deploy a new function**.

---

## Configure WebODM

WebODM is the photogrammetry engine that processes uploaded drone images into orthomosaics.

### Run WebODM locally with Docker

```bash
git clone https://github.com/OpenDroneMap/WebODM
cd WebODM
./webodm.sh start
```

WebODM will be available at `http://localhost:8000`.

### Connect WebODM in the app

1. Log in to the app and go to **Settings** in the sidebar.
2. Enter your WebODM URL (e.g., `http://localhost:8000`).
3. Enter your WebODM username and password.
4. Click **Save** - the app will verify and store the connection.

---

## Available Scripts

| Command | Description |
|---|---|
| `npm run dev` | Start the local development server at localhost:5173 |
| `npm run build` | Build the production bundle to `dist/` |
| `npm run preview` | Preview the production build locally |
| `npm run lint` | Run ESLint |
| `npm run typecheck` | Run TypeScript type checking |

---

## Project Structure

```
.
├── src/
│   ├── components/           # Reusable UI components
│   │   └── map/              # Map-specific components
│   ├── contexts/             # React context providers (Auth)
│   ├── lib/                  # Supabase client singleton
│   ├── pages/                # Page-level route components
│   ├── services/             # API and service layer
│   ├── stores/               # Zustand state stores
│   ├── types/                # TypeScript type definitions
│   └── utils/                # Utility functions (PDF, coordinate conversion, etc.)
├── supabase/
│   ├── functions/            # Supabase Edge Functions
│   │   ├── start-processing/ # Initiates WebODM jobs
│   │   └── webodm-proxy/     # Proxies WebODM API calls
│   └── migrations/           # Ordered database migration files
├── backend/                  # Optional Node.js backend (legacy, not required)
├── .env.example              # Environment variable template
├── vite.config.ts            # Vite build configuration
├── tailwind.config.js        # Tailwind CSS configuration
├── tsconfig.json             # TypeScript project references
├── tsconfig.app.json         # TypeScript config for src/
└── tsconfig.node.json        # TypeScript config for vite.config.ts
```

---

## Tech Stack

- **React 18** + TypeScript
- **Vite 5** for development and bundling
- **Tailwind CSS** for styling
- **Supabase** for database (PostgreSQL + PostGIS), auth, storage, and edge functions
- **Leaflet / React-Leaflet** for interactive maps
- **GeoRaster / GeoRaster-Layer-for-Leaflet** for orthomosaic tile rendering
- **WebODM / OpenDroneMap** for photogrammetry processing
- **jsPDF + jspdf-autotable** for cadastral survey report generation
- **Zustand** for client-side state management

---

## Security

- All tables have Row Level Security (RLS) enabled
- JWT-based authentication via Supabase Auth
- WebODM credentials are stored securely in Supabase (not in the browser)
- Edge Functions proxy all WebODM API calls to keep credentials server-side
